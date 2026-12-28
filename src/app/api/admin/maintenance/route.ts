import { createPrivateOwners } from '@/lib/owner-contacts';
import { splitOvermerged } from '@/lib/split-merged';
import { keepUploadedPhotos } from '@/lib/property-photos';
import { assignZonesFromStreets } from '@/lib/street-zones';
import { assignDeedOmiZones, assignOmiZones } from '@/lib/omi-zones';
import { importListingAlerts, inboxReport } from '@/lib/email/listing-alerts';
import { areaOf } from '@/lib/geo/regioni';
import { nextRecall } from '@/lib/contact-rating';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { analyzePropertyOpportunity } from '@/lib/ai/opportunity';
import { matchNewProperties } from '@/lib/matching';
import { Prisma } from '@prisma/client';
import { ListingChecker } from '@/lib/connectors/listing-check';
import { fillMissingDetails } from '@/lib/connectors/fill-details';
import { cleanText, detectPropertyType, markAuctionTitle, ROMA_PROVINCE_COMUNI } from '@/lib/connectors/listing-extract';

/**
 * Scollega gli annunci degli elenchi importati uniti per errore a un altro immobile: contratto diverso
 * (affitto unito a una vendita) o privato con un telefono diverso. Gli annunci scollegati vengono rimossi
 * e ricreati come immobili a sé al successivo import dello stesso file (stesso externalId).
 */
async function runUnmergeImports(job: MaintenanceJob, dryRun: boolean) {
  const result: Record<string, number> = { checked: 0, contract: 0, phone: 0, removed: 0 };
  const key = (p: unknown) => {
    const d = String(p || '').replace(/\D/g, '');
    return d.length >= 6 ? d.slice(-9) : null;
  };
  const listings = await prisma.propertyListing.findMany({
    where: { source: { code: 'import-elenchi' } },
    select: {
      id: true,
      rawPrice: true,
      contacts: true,
      createdAt: true,
      property: { select: { contractType: true, advertiserPhone: true, listings: { select: { id: true }, orderBy: { createdAt: 'asc' }, take: 1 } } },
    },
  });
  const toRemove: string[] = [];
  for (const l of listings) {
    // l'annuncio che ha creato l'immobile non è un'unione
    if (l.property.listings[0]?.id === l.id) continue;
    result.checked++;
    const contract = (l.rawPrice ?? 0) > 0 && (l.rawPrice ?? 0) <= 15000 ? 'AFFITTO' : 'VENDITA';
    if (contract !== l.property.contractType) {
      result.contract++;
      toRemove.push(l.id);
      continue;
    }
    const contacts = Array.isArray(l.contacts) ? (l.contacts as { mobile?: string; phone?: string }[]) : [];
    const first = contacts.find((c) => c?.mobile || c?.phone);
    const lp = key(first?.mobile || first?.phone);
    const pp = key(l.property.advertiserPhone);
    if (lp && pp && lp !== pp) {
      result.phone++;
      toRemove.push(l.id);
    }
  }
  job.progress = `da scollegare: ${toRemove.length}`;
  if (!dryRun && toRemove.length) {
    for (let i = 0; i < toRemove.length; i += 500) {
      const r = await prisma.propertyListing.deleteMany({ where: { id: { in: toRemove.slice(i, i + 500) } } });
      result.removed += r.count;
    }
  }
  return result;
}

/**
 * Nuove frequenze dei richiami (B ogni mese, C ogni 2 mesi): sposta in avanti il prossimo richiamo dei contatti
 * B e C calcolato con le vecchie frequenze. Non anticipa mai una data già fissata.
 */
async function runRecalcRecalls(job: MaintenanceJob) {
  const result: Record<string, number> = { checked: 0, moved: 0 };
  const contacts = await prisma.contact.findMany({
    where: { rating: { in: ['B', 'C'] } },
    select: { id: true, rating: true, lastContactedAt: true, createdAt: true, nextActivityAt: true },
  });
  for (const c of contacts) {
    result.checked++;
    const next = nextRecall(c.rating, c.lastContactedAt ?? c.createdAt);
    if (next && (!c.nextActivityAt || next > c.nextActivityAt)) {
      await prisma.contact.update({ where: { id: c.id }, data: { nextActivityAt: next } });
      result.moved++;
    }
  }
  job.progress = `richiami spostati: ${result.moved}`;
  return result;
}

/** Converte le entità HTML rimaste in titoli e descrizioni già salvati. */
async function runCleanText(job: MaintenanceJob) {
  const result: Record<string, number> = { checked: 0, cleaned: 0 };
  const rows = await prisma.property.findMany({
    where: { OR: [{ title: { contains: '&' } }, { description: { contains: '&' } }] },
    select: { id: true, title: true, description: true },
  });
  for (const p of rows) {
    result.checked++;
    const title = cleanText(p.title);
    const description = cleanText(p.description);
    if (title !== p.title || description !== p.description) {
      await prisma.property.update({ where: { id: p.id }, data: { title, description } });
      result.cleaned++;
    }
  }
  job.progress = `testi puliti: ${result.cleaned}`;
  return result;
}

/** Ricalcola la tipologia degli immobili importati segnati come terreno (vecchia regola: bastava la parola nel titolo). */
async function runRetypeLand(job: MaintenanceJob) {
  const result: Record<string, number> = { checked: 0, retyped: 0 };
  const lands = await prisma.property.findMany({
    where: { propertyType: 'TERRENO', isDemoData: false },
    select: { id: true, title: true, listings: { select: { originalUrl: true }, take: 1 } },
  });
  for (const p of lands) {
    result.checked++;
    const url = p.listings[0]?.originalUrl || '';
    if (/\/terren[oi]\//i.test(url)) continue;
    const type = detectPropertyType(p.title.replace(/^\[(PRE)?ASTA\]\s*/, ''));
    if (type !== 'TERRENO') {
      await prisma.property.update({ where: { id: p.id }, data: { propertyType: type } });
      result.retyped++;
    }
  }
  job.progress = `tipologie corrette: ${result.retyped}`;
  return result;
}

/**
 * Recupera i contatti reali (agente, agenzia, delegato...) degli annunci importati prima
 * dell'estrazione contatti, rileggendo le schede originali. Le richieste alternano i siti
 * così l'intervallo di cortesia per sito non rallenta il totale.
 */
async function runContactsBackfill(job: MaintenanceJob, all: boolean, auctionsOnly = false, imagesOnly = false) {
  const result: Record<string, number> = { listings: 0, withContacts: 0, noContacts: 0, withDocuments: 0, documents: 0, withImages: 0, images: 0, detailsFilled: 0, failed: 0 };
  const listings = await prisma.propertyListing.findMany({
    where: {
      originalUrl: { not: null },
      property: imagesOnly ? { isDemoData: false, images: { isEmpty: true } } : { isDemoData: false },
      ...(imagesOnly
        ? {}
        : auctionsOnly
        ? { OR: ['astegiudiziarie', 'fallcoaste', 'asteannunci'].map((h) => ({ originalUrl: { contains: h } })) }
        : all
          ? {}
          : { contacts: { equals: Prisma.DbNull } }),
    },
    select: { id: true, originalUrl: true, propertyId: true },
  });
  type Row = { id: string; originalUrl: string | null; propertyId: string };
  const byOrigin = new Map<string, Row[]>();
  for (const l of listings) {
    try {
      const o = new URL(l.originalUrl!).origin;
      byOrigin.set(o, [...(byOrigin.get(o) || []), l]);
    } catch {
      result.failed++;
    }
  }
  const queue: Row[] = [];
  const lists = [...byOrigin.values()];
  for (let i = 0; lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i]) queue.push(l[i]);

  const checker = new ListingChecker();
  for (const [i, l] of queue.entries()) {
    result.listings++;
    try {
      const r = await checker.check(l.originalUrl!);
      if (r.contacts?.length || r.documents?.length) {
        await prisma.propertyListing.update({
          where: { id: l.id },
          data: {
            ...(r.contacts?.length ? { contacts: r.contacts as unknown as Prisma.InputJsonValue } : {}),
            ...(r.documents?.length ? { documents: r.documents as unknown as Prisma.InputJsonValue } : {}),
            lastCheckedAt: new Date(),
          },
        });
      }
      if (r.items?.[0] && (await fillMissingDetails(l.propertyId, r.items[0]))) result.detailsFilled++;
      if (r.images?.length) {
        // le foto caricate a mano nella scheda restano
        const cur = await prisma.property.findUnique({ where: { id: l.propertyId }, select: { images: true } });
        await prisma.property.update({ where: { id: l.propertyId }, data: { images: keepUploadedPhotos(r.images, cur?.images) } });
        result.withImages++;
        result.images += r.images.length;
      }
      if (r.contacts?.length) result.withContacts++;
      else result.noContacts++;
      if (r.documents?.length) {
        result.withDocuments++;
        result.documents += r.documents.length;
      }
    } catch {
      result.failed++;
    }
    if (i % 10 === 0) job.progress = `schede rilette: ${i + 1}/${queue.length} (contatti ${result.withContacts}, foto ${result.withImages})`;
  }
  return result;
}

export const maxDuration = 600;

/**
 * Manutenzione dati (solo ADMIN), eseguita in background:
 * - collega zona/comune (Location) e municipio agli immobili che ne sono privi
 * - aggiorna i giorni online
 * - ricalcola l'Opportunity Score (e latestScore)
 * - opzionale: abbinamento a profili acquirente e ricerche salvate
 */
interface MaintenanceJob {
  status: 'RUNNING' | 'DONE' | 'FAILED';
  startedAt: string;
  finishedAt?: string;
  progress: string;
  result?: Record<string, number>;
  error?: string;
}
const state = globalThis as unknown as { __maintenanceJob?: MaintenanceJob | null };

async function runMaintenance(match: boolean, job: MaintenanceJob) {
  const result: Record<string, number> = { linked: 0, reanalyzed: 0, failed: 0 };

  // 1. Location e municipio
  const locations = await prisma.location.findMany({ select: { id: true, name: true, type: true, municipio: true } });
  const byName = new Map(locations.map((l) => [l.name.toLowerCase(), l]));
  const unlinked = await prisma.property.findMany({
    where: { locationId: null },
    select: { id: true, quartiere: true, comune: true, municipio: true },
  });
  for (const p of unlinked) {
    const loc =
      (p.quartiere && byName.get(p.quartiere.toLowerCase())) ||
      (p.comune && [...locations].find((l) => l.type === 'COMUNE' && l.name.toLowerCase() === p.comune.toLowerCase()));
    if (!loc) continue;
    await prisma.property.update({
      where: { id: p.id },
      data: { locationId: loc.id, ...(p.municipio ? {} : { municipio: loc.municipio }) },
    });
    result.linked++;
  }
  job.progress = `zone collegate: ${result.linked}`;

  // 2. Giorni online
  const updated = await prisma.$executeRaw`
    UPDATE properties
    SET days_on_market = GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (COALESCE(CASE WHEN status = 'REMOVED' THEN removed_at END, NOW()) - published_at)) / 86400))::int
    WHERE status <> 'ARCHIVED'`;
  result.daysUpdated = Number(updated);

  // 3. Score
  const all = await prisma.property.findMany({
    where: { status: { not: 'ARCHIVED' } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const [i, p] of all.entries()) {
    try {
      await analyzePropertyOpportunity(p.id);
      result.reanalyzed++;
    } catch {
      result.failed++;
    }
    if (i % 25 === 0) job.progress = `score ricalcolati: ${i + 1}/${all.length}`;
  }

  // 4. Abbinamenti
  if (match) {
    job.progress = 'abbinamenti in corso';
    const ids = (await prisma.property.findMany({ where: { status: { not: 'ARCHIVED' }, isDemoData: false }, select: { id: true } })).map(
      (p) => p.id
    );
    const m = await matchNewProperties(ids);
    Object.assign(result, m);
  }
  return result;
}

/** Provincia e regione degli immobili ricavate dal comune (Roma e provincia → RM/Lazio; regioni aperte dall'elenco ISTAT). */
async function runRegions(job: MaintenanceJob) {
  const result: Record<string, number> = { roma: 0, altre: 0, sconosciuti: 0 };
  job.progress = 'Roma e provincia';
  result.roma = (await prisma.property.updateMany({ where: { comune: { in: [...ROMA_PROVINCE_COMUNI] }, regione: null }, data: { provincia: 'RM', regione: 'Lazio' } })).count;
  const rest = await prisma.property.groupBy({ by: ['comune'], where: { regione: null }, _count: true });
  for (const r of rest) {
    const a = areaOf(r.comune, ROMA_PROVINCE_COMUNI);
    if (!a) {
      result.sconosciuti += r._count;
      continue;
    }
    result.altre += (await prisma.property.updateMany({ where: { comune: r.comune, regione: null }, data: a })).count;
  }
  return result;
}

/** Aste e preaste riconosciute dal testo negli annunci già importati; descrizioni degli avvisi email senza i resti di HTML. */
async function runAuctionText(job: MaintenanceJob) {
  const result: Record<string, number> = { controllati: 0, aste: 0, preaste: 0, descrizioniPulite: 0 };
  job.progress = 'descrizioni degli avvisi email';
  const junk = /^\s*"?\s*(align|style|class|width|bgcolor|cellpadding|valign)\s*=[^>]*>\s*/i;
  const dirty = await prisma.property.findMany({
    where: { OR: [{ description: { contains: 'mso-table' } }, { description: { startsWith: '" align=' } }] },
    select: { id: true, description: true },
  });
  for (const p of dirty) {
    const d = (p.description || '').replace(junk, '');
    if (d !== p.description) {
      await prisma.property.update({ where: { id: p.id }, data: { description: d } });
      result.descrizioniPulite++;
    }
  }
  job.progress = 'aste e preaste nel testo';
  const words = ['asta', 'stralcio', 'esperimento di vendita', 'procedura esecutiva', 'procedura fallimentare', 'custode giudiziario', 'delegato alla vendita'];
  const props = await prisma.property.findMany({
    where: {
      NOT: [{ title: { startsWith: '[ASTA]' } }, { title: { startsWith: '[PREASTA]' } }],
      OR: words.flatMap((w) => [{ title: { contains: w, mode: 'insensitive' as const } }, { description: { contains: w, mode: 'insensitive' as const } }]),
    },
    select: { id: true, title: true, description: true },
  });
  result.controllati = props.length;
  for (const p of props) {
    const t = markAuctionTitle(p.title, p.description);
    if (t === p.title) continue;
    await prisma.property.update({ where: { id: p.id }, data: { title: t } });
    if (t.startsWith('[PREASTA]')) result.preaste++;
    else result.aste++;
  }
  return result;
}

/** Annunci di "privati" con un telefono fisso: diventano di agenzia (Vito li verifica a mano lavorando i contatti). */
async function runLandlineAgencies(job: MaintenanceJob): Promise<Record<string, number>> {
  const { hasLandline } = await import('@/lib/phone-type');
  job.progress = 'privati con telefono fisso';
  const rows = await prisma.property.findMany({
    where: { advertiserType: 'PRIVATO', OR: [{ advertiserPhone: { not: null } }, { otherPhones: { not: null } }] },
    select: { id: true, advertiserPhone: true, otherPhones: true },
  });
  const ids = rows.filter((r) => hasLandline(r.advertiserPhone, r.otherPhones)).map((r) => r.id);
  for (let i = 0; i < ids.length; i += 500) await prisma.property.updateMany({ where: { id: { in: ids.slice(i, i + 500) } }, data: { advertiserType: 'AGENZIA' } });
  return { privati_controllati: rows.length, diventati_agenzia: ids.length };
}

/**
 * Quotazione OMI dei quartieri dal semestre corrente: mediana delle zone OMI il cui quartiere prevalente è quello.
 * Toglie le quotazioni 2018 (Open Data) rimaste dove il quartiere non ha zone: lì vale la zona dell'immobile o gli annunci.
 */
async function runOmiQuartieri(job: MaintenanceJob): Promise<Record<string, number>> {
  const { omiZonesOfQuartiere } = await import('@/lib/omi-zones');
  const { currentOmiSemester } = await import('@/lib/omi');
  job.progress = 'quotazioni OMI dei quartieri';
  const semester = currentOmiSemester();
  const med = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor((s.length - 1) / 2)];
  };
  const locations = await prisma.location.findMany({
    where: { type: { in: ['QUARTIERE', 'ZONA_URBANISTICA'] } },
    select: { id: true, name: true, omiSemester: true },
  });
  let aggiornati = 0;
  let tolti_2018 = 0;
  for (const l of locations) {
    const zs = omiZonesOfQuartiere(l.name).filter((z) => z.civili);
    if (zs.length) {
      await prisma.location.update({
        where: { id: l.id },
        data: { omiMinSqm: med(zs.map((z) => z.civili![0])), omiMaxSqm: med(zs.map((z) => z.civili![1])), omiSemester: semester },
      });
      aggiornati++;
    } else if (l.omiSemester?.startsWith('2018')) {
      await prisma.location.update({ where: { id: l.id }, data: { omiMinSqm: null, omiMaxSqm: null, omiSemester: null } });
      tolti_2018++;
    }
  }
  return { quartieri: locations.length, aggiornati, tolti_2018 };
}

export async function GET() {
  try {
    await requireAuth(['ADMIN']);
    return NextResponse.json({ job: state.__maintenanceJob ?? null });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN']);
    const { match, contacts, all, auctionDocuments, images, retypeLand, cleanTexts, details, unmergeImports, dryRun, recalcRecalls, privateOwners, streetZones, omiZones, geocode, emailAlerts, days, regions, includeNoPhone, auctionText, emailInbox, mailbox, landlineAgencies, omiQuartieri, splitMerged } = await req.json().catch(() => ({ match: false }));
    // elenco delle email in casella (solo intestazioni e allegati): risposta immediata
    if (emailInbox) return NextResponse.json({ inbox: await inboxReport(Math.min(Math.max(Number(days) || 14, 1), 90), typeof mailbox === 'string' ? mailbox : 'INBOX') });
    if (state.__maintenanceJob?.status === 'RUNNING') {
      return NextResponse.json({ error: 'Manutenzione già in corso', job: state.__maintenanceJob }, { status: 409 });
    }
    const job: MaintenanceJob = { status: 'RUNNING', startedAt: new Date().toISOString(), progress: 'avvio' };
    state.__maintenanceJob = job;
    void (splitMerged
      ? splitOvermerged(Boolean(dryRun), (s) => (job.progress = s))
      : omiQuartieri
      ? runOmiQuartieri(job)
      : landlineAgencies
      ? runLandlineAgencies(job)
      : auctionText
      ? runAuctionText(job)
      : regions
      ? runRegions(job)
      : emailAlerts
      ? importListingAlerts(Math.min(Math.max(Number(days) || 3, 1), 60)).then((r) => {
          const out: Record<string, number> = { email: r.emails, annunci: r.listings };
          for (const [k, v] of Object.entries(r.import || {})) if (typeof v === 'number') out[k] = v;
          for (const [k, v] of Object.entries(r.skipped)) out['saltati_' + k.replace(/\s+/g, '_')] = v;
          return out;
        })
      : privateOwners
      ? createPrivateOwners((done, total) => (job.progress = `venditori privati: ${done}/${total}`), Boolean(includeNoPhone)).then((r) => ({ ...r }))
      : streetZones
      ? assignZonesFromStreets().then((r) => ({ ...r }))
      : geocode
      ? (async () => {
          // posizione dalla via/civico dell'annuncio per tutti gli immobili di Roma, poi zone OMI (il civico le rende esatte)
          job.progress = 'posizione dalla via e dal civico';
          const { geocodeProperties } = await import('@/lib/geocode-run');
          const g = await geocodeProperties();
          job.progress = 'zone OMI degli immobili';
          const o = await assignOmiZones();
          const r: Record<string, number> = {};
          for (const [k, v] of Object.entries(g)) r['posizione_' + k] = v;
          for (const [k, v] of Object.entries(o)) r['omi_' + k] = v;
          return r;
        })()
      : omiZones
      ? (async () => {
          job.progress = 'zone OMI degli immobili';
          const properties = await assignOmiZones();
          job.progress = 'zone OMI degli atti';
          const deeds = await assignDeedOmiZones();
          const r: Record<string, number> = {};
          for (const [k, v] of Object.entries(properties)) r['immobili_' + k] = v;
          for (const [k, v] of Object.entries(deeds)) r['atti_' + k] = v;
          return r;
        })()
      : recalcRecalls
      ? runRecalcRecalls(job)
      : unmergeImports
      ? runUnmergeImports(job, Boolean(dryRun))
      : cleanTexts
      ? runCleanText(job)
      : retypeLand
      ? runRetypeLand(job)
      : contacts || auctionDocuments || images || details
      ? runContactsBackfill(job, Boolean(all || details), Boolean(auctionDocuments), Boolean(images))
      : runMaintenance(Boolean(match), job))
      .then(async (result) => {
        job.status = 'DONE';
        job.result = result;
        await logAudit({ userId: session.userId, action: 'DATA_MAINTENANCE', entityType: 'PROPERTY', details: result });
      })
      .catch((err) => {
        console.error('[maintenance] error:', err);
        job.status = 'FAILED';
        job.error = err instanceof Error ? err.message : String(err);
      })
      .finally(() => {
        job.finishedAt = new Date().toISOString();
      });
    return NextResponse.json({ started: true, job }, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Solo ADMIN' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
