import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { logAudit } from '@/lib/audit';
import { jobs, runCrawl, type CrawlJob } from '@/lib/connectors/crawl-runner';
import { ListingChecker } from '@/lib/connectors/listing-check';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import { closeDropDigest, openDropDigest } from '@/lib/price-drop-digest';
import { fillMissingDetails } from '@/lib/connectors/fill-details';
import { getAllowedDomains, hostMatches } from '@/lib/connectors/web-crawler';
import { syncInheritances } from '@/lib/inheritance/gazzetta';
import { enrichCuratorContacts } from '@/lib/inheritance/curator-contacts';
import { matchHiddenAuctions, type AuctionMatchResult } from '@/lib/auction-match';
import { syncNplAssets } from '@/lib/npl/nplimmobiliare';

/**
 * Aggiornamento periodico degli immobili:
 *  1. ri-scansione delle fonti verificate (nuovi annunci, variazioni di prezzo → score e abbinamenti)
 *  2. verifica puntuale degli annunci non incontrati nel giro: ritirati/venduti → REMOVED
 *  3. aggiornamento dei giorni online
 */

// Fonti verificate (robots.txt e condizioni d'uso controllati): sovrascrivibili con REFRESH_SEEDS
// Giro dedicato ai terreni (crawler in modalità "terreni"): sitemap e schede di terreni, lotti, aree edificabili
export const DEFAULT_LAND_SEEDS = [
  'https://www.tecnocasa.it/',
  'https://www.remax.it/vendita-terreni/roma',
  'https://www.fallcoaste.it/',
  'https://www.asteannunci.it/aste-immobiliari/terreni/lazio',
  'https://www.linkimmobiliare.it/',
  'https://caseromaimmobili.com/',
];

export const DEFAULT_REFRESH_SEEDS = [
  'https://www.astegiudiziarie.it/',
  'https://www.fallcoaste.it/',
  'https://www.asteannunci.it/',
  // aste e vendite da procedure (Abilio): incluso su decisione dell'amministratore, con avviso sui termini d'uso
  'https://www.quimmo.it/',
  'https://www.casearomare.it/properties',
  'https://www.casediromaimmobiliare.it/',
  'https://www.romagruppoimmobiliare.it/',
  'https://roma-immobiliare.it/',
  'https://caseromaimmobili.com/',
  'https://imparatocase.it/case-in-vendita-roma/',
  'https://www.linkimmobiliare.it/',
  // immobili fuori Roma città (provincia): pagina di ricerca indicata dall'utente
  'https://www.linkimmobiliare.it/properties-search/?search_mode=macroaree&status=&macrotipo=fuori-roma&mq-min=&mq-max1=&price-min=&price-max=',
  'https://www.immobiliareangiolini.com/',
  'https://www.italcasaroma.com/',
  'https://www.residenze.com/nuove-costruzioni/',
  'https://www.tecnocasa.it/',
  'https://www.remax.it/vendita-appartamenti/roma',
  'https://www.engelvoelkers.com/it/it/proprieta/res/vendita/immobili/lazio/roma',
  // provincia di Roma: comuni principali su RE/MAX (pagine verificate) e pagina regionale Engel & Völkers (fuori provincia scartati dal filtro area)
  ...[
    'fiumicino', 'guidonia-montecelio', 'tivoli', 'pomezia', 'anzio', 'nettuno', 'velletri', 'civitavecchia', 'ladispoli', 'cerveteri',
    'ardea', 'marino', 'albano-laziale', 'frascati', 'ciampino', 'monterotondo', 'fonte-nuova', 'genzano-di-roma', 'bracciano', 'anguillara-sabazia',
    'colleferro', 'mentana', 'santa-marinella', 'grottaferrata', 'palestrina', 'zagarolo', 'valmontone', 'fiano-romano', 'formello', 'campagnano-di-roma',
  ].map((c) => `https://www.remax.it/vendita-appartamenti/${c}`),
  'https://www.engelvoelkers.com/it/it/proprieta/res/vendita/immobili/lazio',
  // fonti aggiunte il 04/12/2026 (verificate: robots.txt, anti-bot, estrazione)
  'https://www.reteaste.it/',
  'https://www.abilio.com/',
  'https://www.astebook.it/',
  'https://www.proprieta.intesasanpaolo.com/immobili',
  // immobili da crediti deteriorati (NPL/UTP) in provincia di Roma: segnati come preasta
  'https://blinksre.prelios.com/re/tipologia-living/luogo-provincia-rm/contratto-vendita/',
  'https://blinksre.prelios.com/re/luogo-provincia-rm/contratto-vendita/',
  // Roma città (richiesta del 07/12/2026) e resto del Lazio
  'https://blinksre.prelios.com/re/luogo-roma/',
  ...['fr', 'lt', 'ri', 'vt'].map((p) => `https://blinksre.prelios.com/re/luogo-provincia-${p}/contratto-vendita/`),
  // resto del Lazio: capoluoghi e comuni principali su RE/MAX
  ...['latina', 'frosinone', 'viterbo', 'rieti', 'aprilia', 'cisterna-di-latina', 'terracina', 'fondi', 'formia', 'sabaudia', 'gaeta', 'cassino', 'sora', 'alatri', 'anagni', 'ceccano', 'civita-castellana', 'tarquinia', 'montefiascone'].map(
    (c) => `https://www.remax.it/vendita-appartamenti/${c}`
  ),
  'https://www.case24.it/',
  'https://www.tecnorete.it/',
  'https://www.casadaprivato.it/',
  'https://www.toscano.it/',
  'https://www.gabetti.it/',
  'https://www.homepanda.it/',
  'https://www.dove.it/',
  'https://casavo.com/it/',
  'https://www.rexer.it/',
  'https://www.caasa.it/',
  'https://www.italy-sothebysrealty.com/it/',
  'https://www.stimacasa.it/',
  'https://qualityimmobiliare.it/',
  'https://www.dominvestonline.it/',
  'https://www.homeplacegroup.it/',
  'https://www.mondore.it/',
  // regioni aperte: Toscana, Umbria, Abruzzo, Campania (capoluoghi RE/MAX e pagine regionali Engel & Völkers)
  ...['firenze', 'pisa', 'siena', 'lucca', 'arezzo', 'livorno', 'perugia', 'terni', 'pescara', 'l-aquila', 'chieti', 'teramo', 'napoli', 'salerno', 'caserta'].map(
    (c) => `https://www.remax.it/vendita-appartamenti/${c}`
  ),
  ...['toscana', 'umbria', 'abruzzo', 'campania'].map((r) => `https://www.engelvoelkers.com/it/it/proprieta/res/vendita/immobili/${r}`),
];

const envInt = (key: string, def: number, min: number, max: number) => {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.max(Math.round(n), min), max) : def;
};

export function getRefreshConfig() {
  const seedsEnv = (process.env.REFRESH_SEEDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = getAllowedDomains();
  const isAllowed = (s: string) => {
    try {
      const host = new URL(s).hostname;
      return allowed.some((d) => hostMatches(host, d));
    } catch {
      return false;
    }
  };
  const seeds = (seedsEnv.length ? seedsEnv : DEFAULT_REFRESH_SEEDS).filter(isAllowed);
  const landEnv = (process.env.REFRESH_LAND_SEEDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const landSeeds = process.env.REFRESH_LAND === 'false' ? [] : (landEnv.length ? landEnv : DEFAULT_LAND_SEEDS).filter(isAllowed);
  const time = /^\d{1,2}:\d{2}$/.test(process.env.REFRESH_TIME || '') ? process.env.REFRESH_TIME! : '03:00';
  const days = (process.env.REFRESH_DAYS || 'daily').toLowerCase();
  return {
    // attivo di default solo in produzione (in sviluppo: REFRESH_ENABLED=true)
    enabled: process.env.REFRESH_ENABLED ? process.env.REFRESH_ENABLED === 'true' : process.env.NODE_ENV === 'production',
    time, // ora di Roma
    days, // 'daily' oppure es. 'mon,thu'
    maxPages: envInt('REFRESH_MAX_PAGES', 100, 1, 100),
    checkLimit: envInt('REFRESH_CHECK_LIMIT', 200, 1, 2000),
    seeds,
    landSeeds,
  };
}

export interface RefreshSummary {
  sites: { url: string; created: number; updated: number; merged: number; pages: number; message?: string; error?: string }[];
  created: number;
  updated: number;
  merged: number;
  checked: number;
  stillOnline: number;
  removed: number;
  unknown: number;
  daysUpdated: number;
  inheritances?: { issues: number; created: number; remaining: number; stopped?: string; curatorPhones?: number; curatorEmails?: number };
  npl?: { checked: number; created: number; inArea: number; remaining: number; stopped?: string };
  hiddenAuctions?: AuctionMatchResult;
}

/** Punto da cui riprendere un aggiornamento interrotto da un riavvio del server. */
export interface RefreshResume {
  /** esecuzione interrotta */
  fromRunId: string;
  trigger: 'SCHEDULED' | 'MANUAL';
  /** inizio del giro originale (serve per la verifica degli annunci non incontrati) */
  startedAt: string;
  /** riepilogo parziale: le fonti già scansionate vengono saltate */
  summary: RefreshSummary;
  /** riprese già fatte dello stesso giro */
  resumes: number;
}

/** Riprese massime dello stesso giro (evita un giro che non finisce mai se il server si riavvia sempre lì). */
const MAX_RESUMES = 6;

export function isRefreshRunning() {
  return jobs.current?.kind === 'refresh';
}

/** Avvia l'aggiornamento in background. Restituisce l'id dell'esecuzione o il motivo per cui non è partito. */
export async function startPropertyRefresh(
  trigger: 'SCHEDULED' | 'MANUAL',
  userId?: string,
  resume?: RefreshResume
): Promise<{ started: true; runId: string } | { started: false; reason: string }> {
  if (jobs.current) {
    return {
      started: false,
      reason: jobs.current.kind === 'refresh' ? 'Aggiornamento già in corso' : `Crawling manuale in corso su ${jobs.current.url}`,
    };
  }
  const config = getRefreshConfig();
  if (config.seeds.length === 0) {
    return { started: false, reason: 'Nessuna fonte consentita: controllare SCRAPER_ALLOWED_DOMAINS / REFRESH_SEEDS' };
  }

  const job: CrawlJob = { url: 'aggiornamento periodico', kind: 'refresh', status: 'RUNNING', startedAt: new Date().toISOString() };
  jobs.current = job; // blocca i crawl manuali finché l'aggiornamento è in corso
  const run = await prisma.refreshRun.create({ data: { trigger, status: 'RUNNING', progress: resume ? 'ripresa dopo il riavvio' : 'avvio' } });
  if (resume) {
    await prisma.refreshRun
      .update({ where: { id: resume.fromRunId }, data: { error: `Server riavviato durante l’esecuzione: ripreso dal punto in cui era` } })
      .catch(() => undefined);
  }

  void executeRefresh(run.id, job, config, userId, resume)
    .then(async (summary) => {
      job.status = 'DONE';
      job.message = `Aggiornamento: ${summary.created} nuovi, ${summary.updated} aggiornati, ${summary.removed} ritirati`;
      await prisma.refreshRun.update({
        where: { id: run.id },
        data: { status: 'DONE', progress: null, finishedAt: new Date(), summary: summary as unknown as Prisma.InputJsonValue },
      });
      await logAudit({
        userId: userId ?? null,
        action: 'PROPERTY_REFRESH',
        entityType: 'PROPERTY',
        details: { trigger, ...summary, sites: summary.sites.length },
      });
    })
    .catch(async (err) => {
      console.error('[PropertyRefresh] errore:', err);
      job.status = 'FAILED';
      job.message = err instanceof Error ? err.message : String(err);
      await prisma.refreshRun
        .update({ where: { id: run.id }, data: { status: 'FAILED', error: job.message.slice(0, 500), finishedAt: new Date() } })
        .catch(() => undefined);
    })
    .finally(() => {
      job.finishedAt = new Date().toISOString();
      jobs.history.unshift(job);
      jobs.history.length = Math.min(jobs.history.length, 50);
      jobs.current = null;
    });

  return { started: true, runId: run.id };
}

async function executeRefresh(
  runId: string,
  job: CrawlJob,
  config: ReturnType<typeof getRefreshConfig>,
  userId?: string,
  resume?: RefreshResume
): Promise<RefreshSummary> {
  const startedAt = resume ? new Date(resume.startedAt) : new Date();
  const summary: RefreshSummary = resume ? { ...resume.summary, sites: [...(resume.summary.sites || [])] } : {
    sites: [],
    created: 0,
    updated: 0,
    merged: 0,
    checked: 0,
    stillOnline: 0,
    removed: 0,
    unknown: 0,
    daysUpdated: 0,
  };
  const progress = (text: string) =>
    prisma.refreshRun.update({ where: { id: runId }, data: { progress: text } }).catch(() => undefined);
  // dopo ogni fonte si salva il riepilogo parziale: se il server si riavvia, il giro riprende da lì
  const checkpoint = () =>
    prisma.refreshRun
      .update({
        where: { id: runId },
        data: { summary: { ...summary, resume: { startedAt: startedAt.toISOString(), resumes: resume?.resumes ?? 0 } } as unknown as Prisma.InputJsonValue },
      })
      .catch(() => undefined);

  // destinatario delle notifiche di ribasso: chi l'ha avviato, altrimenti il primo amministratore
  const notifyUserId =
    userId ?? (await prisma.user.findFirst({ where: { role: 'ADMIN', isActive: true }, select: { id: true } }))?.id;
  // i ribassi di tutto l'aggiornamento partono in un'unica notifica alla fine
  if (notifyUserId) openDropDigest(notifyUserId);
  try {
    return await executeRefreshSteps(runId, job, config, summary, progress, startedAt, notifyUserId, checkpoint);
  } finally {
    if (notifyUserId) await closeDropDigest(notifyUserId).catch((e) => console.error('[refresh] riepilogo ribassi', e));
  }
}

async function executeRefreshSteps(
  runId: string,
  job: CrawlJob,
  config: ReturnType<typeof getRefreshConfig>,
  summary: RefreshSummary,
  progress: (text: string) => Promise<unknown>,
  startedAt: Date,
  notifyUserId: string | undefined,
  checkpoint: () => Promise<unknown>
): Promise<RefreshSummary> {
  // fonti già scansionate prima di un riavvio
  const done = new Set(summary.sites.map((x) => x.url));

  // 1. Ri-scansione delle fonti
  for (const [i, seed] of config.seeds.entries()) {
    if (done.has(seed)) continue;
    job.url = seed;
    await progress(`fonte ${i + 1}/${config.seeds.length}: ${new URL(seed).hostname}`);
    try {
      const r = await runCrawl(seed, config.maxPages, false, notifyUserId);
      const s = 'summary' in r ? r.summary : undefined;
      summary.sites.push({
        url: seed,
        created: s?.created ?? 0,
        updated: s?.updated ?? 0,
        merged: s?.merged ?? 0,
        pages: r.pagesVisited,
        ...(s ? {} : { message: r.message.slice(0, 200) }),
      });
      summary.created += s?.created ?? 0;
      summary.updated += s?.updated ?? 0;
      summary.merged += s?.merged ?? 0;
    } catch (err) {
      summary.sites.push({ url: seed, created: 0, updated: 0, merged: 0, pages: 0, error: String(err).slice(0, 200) });
    }
    await checkpoint();
  }

  // 1b. Giro dedicato ai terreni
  for (const [i, seed] of config.landSeeds.entries()) {
    if (done.has(`${seed} (terreni)`)) continue;
    job.url = seed;
    await progress(`terreni ${i + 1}/${config.landSeeds.length}: ${new URL(seed).hostname}`);
    try {
      const r = await runCrawl(seed, Math.min(config.maxPages, 60), false, notifyUserId, 'terreni');
      const s = 'summary' in r ? r.summary : undefined;
      summary.sites.push({ url: `${seed} (terreni)`, created: s?.created ?? 0, updated: s?.updated ?? 0, merged: s?.merged ?? 0, pages: r.pagesVisited, ...(s ? {} : { message: r.message.slice(0, 200) }) });
      summary.created += s?.created ?? 0;
      summary.updated += s?.updated ?? 0;
      summary.merged += s?.merged ?? 0;
    } catch (err) {
      summary.sites.push({ url: `${seed} (terreni)`, created: 0, updated: 0, merged: 0, pages: 0, error: String(err).slice(0, 200) });
    }
    await checkpoint();
  }

  // 1c. Eredità giacenti dalla Gazzetta Ufficiale (numeri nuovi, poi lo storico a blocchi)
  job.url = 'gazzetta ufficiale';
  await progress('Gazzetta Ufficiale: eredità giacenti');
  try {
    const g = await syncInheritances({ maxIssues: 40, onProgress: (t) => void progress(t) });
    summary.inheritances = { issues: g.issues, created: g.created, remaining: g.remaining, ...(g.stopped ? { stopped: g.stopped } : {}) };
    // telefono ed email dei curatori (atto, altri atti dello stesso curatore, annunci d'asta)
    const c = await enrichCuratorContacts();
    summary.inheritances.curatorPhones = c.withPhone;
    summary.inheritances.curatorEmails = c.withEmail;
  } catch (err) {
    summary.inheritances = { issues: 0, created: 0, remaining: 0, stopped: String(err).slice(0, 200) };
  }

  // 1d. Immobili da crediti deteriorati (NPL Immobiliare): schede nuove, poi ricontrollo di quelle della nostra area
  job.url = 'npl immobiliare';
  await progress('NPL Immobiliare');
  try {
    const n = await syncNplAssets({ maxPages: 300, onProgress: (t) => void progress(t) });
    summary.npl = { checked: n.checked, created: n.created, inArea: n.inArea, remaining: n.remaining, ...(n.stopped ? { stopped: n.stopped } : {}) };
  } catch (err) {
    summary.npl = { checked: 0, created: 0, inArea: 0, remaining: 0, stopped: String(err).slice(0, 200) };
  }

  // 2. Verifica degli annunci non incontrati in questo giro (prima i meno controllati di recente)
  job.url = 'verifica annunci';
  const recheckBefore = new Date(Date.now() - 3 * 86400000);
  const stale = await prisma.propertyListing.findMany({
    where: {
      isActive: true,
      originalUrl: { not: null },
      lastSeenAt: { lt: startedAt },
      source: { code: 'web-crawler' },
      property: { isDemoData: false },
      OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: recheckBefore } }],
    },
    orderBy: [{ lastCheckedAt: { sort: 'asc', nulls: 'first' } }, { lastSeenAt: 'asc' }],
    take: config.checkLimit,
    select: { id: true, propertyId: true, externalId: true, originalUrl: true },
  });

  const checker = new ListingChecker();
  const removedTitles: string[] = [];
  for (const [i, l] of stale.entries()) {
    if (i % 10 === 0) await progress(`verifica annunci ${i + 1}/${stale.length}`);
    const r = await checker.check(l.originalUrl!);
    summary.checked++;
    const now = new Date();

    if (r.status === 'ACTIVE') {
      summary.stillOnline++;
      const same = (r.items || []).filter((it) => it.externalId === l.externalId && it.areaDetected !== false);
      if (same.length) {
        // reimporto: aggiorna prezzo, storico, score
        await ingestPropertiesForSource('web-crawler', same, notifyUserId).catch(() => undefined);
      } else {
        if (r.images?.length) await prisma.property.update({ where: { id: l.propertyId }, data: { images: r.images } }).catch(() => undefined);
        if (r.items?.[0]) await fillMissingDetails(l.propertyId, r.items[0]).catch(() => undefined);
        await prisma.propertyListing.update({
          where: { id: l.id },
          data: {
            lastSeenAt: now,
            lastCheckedAt: now,
            ...(r.contacts?.length ? { contacts: r.contacts as unknown as Prisma.InputJsonValue } : {}),
            ...(r.documents?.length ? { documents: r.documents as unknown as Prisma.InputJsonValue } : {}),
          },
        });
      }
      continue;
    }

    await prisma.propertyListing.update({
      where: { id: l.id },
      data: { lastCheckedAt: now, ...(r.status === 'GONE' || r.status === 'SOLD' ? { isActive: false } : {}) },
    });
    if (r.status === 'UNKNOWN') {
      summary.unknown++;
      continue;
    }

    // ritirato/venduto: l'immobile esce dalle viste se non resta online su altre fonti
    const otherActive = await prisma.propertyListing.count({ where: { propertyId: l.propertyId, isActive: true } });
    if (otherActive > 0) continue;
    const p = await prisma.property.updateMany({
      where: { id: l.propertyId, status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] } },
      data: { status: 'REMOVED', lastVerifiedAt: now, removedAt: now },
    });
    if (p.count) {
      summary.removed++;
      const prop = await prisma.property.findUnique({ where: { id: l.propertyId }, select: { title: true } });
      if (prop) removedTitles.push(prop.title);
    }
  }

  // 2b. Aste nascoste negli annunci normali: collegamento con le aste caricate
  await progress('aste dentro gli annunci normali');
  try {
    summary.hiddenAuctions = await matchHiddenAuctions();
  } catch (err) {
    console.error('[refresh] abbinamento aste:', err);
  }

  // 3. Giorni online
  await progress('aggiornamento giorni online');
  const updated = await prisma.$executeRaw`
    UPDATE properties
    SET days_on_market = GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - published_at)) / 86400))::int
    WHERE status NOT IN ('ARCHIVED', 'REMOVED')`;
  summary.daysUpdated = Number(updated);

  // 3a. Registro attività: si tengono 12 mesi
  try {
    await prisma.auditLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 365 * 86400000) } } });
  } catch (err) {
    console.error('[refresh] pulizia registro attività:', err);
  }

  // 3a-bis. Posizione dalla via/civico dell'annuncio (anche per gli annunci aggiornati con un testo nuovo), poi zone OMI
  await progress('posizione dalla via');
  try {
    const { geocodeProperties } = await import('@/lib/geocode-run');
    const g = await geocodeProperties();
    if (g.moved) {
      const { assignOmiZones } = await import('@/lib/omi-zones');
      await assignOmiZones();
    }
  } catch (err) {
    console.error('[refresh] posizione dalla via:', err);
  }

  // 3b. Esito dei ritirati (venduto / non venduto): cambia con nuovi atti, ribassi e liquidità delle zone
  await progress('esito dei ritirati');
  try {
    const { classifyExits } = await import('@/lib/exit-outcome');
    await classifyExits();
  } catch (err) {
    console.error('[refresh] esito ritirati:', err);
  }

  // Riepilogo agli amministratori/agenti (una sola notifica per persona)
  if (summary.created || summary.removed) {
    const users = await prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'AGENT'] } }, select: { id: true } });
    const parts = [
      `${summary.created} nuovi immobili`,
      `${summary.updated} aggiornati`,
      `${summary.removed} annunci ritirati`,
    ];
    const removedText = removedTitles.length
      ? ` Ritirati: ${removedTitles.slice(0, 5).join('; ')}${removedTitles.length > 5 ? '…' : ''}`
      : '';
    await prisma.notification.createMany({
      data: users.map((u) => ({
        userId: u.id,
        type: summary.removed && !summary.created ? ('ANNUNCIO_RIMOSSO' as const) : ('NUOVO_ANNUNCIO' as const),
        title: 'Aggiornamento immobili completato',
        message: `${parts.join(', ')}.${removedText}`.slice(0, 1000),
        linkUrl: '/ricerca',
      })),
    });
  }

  return summary;
}

/**
 * Al riavvio del server le esecuzioni rimaste "RUNNING" sono state interrotte.
 * Restituisce il punto da cui riprendere l'ultima (se iniziata da meno di 24 ore e con almeno una fonte completata).
 */
export async function markInterruptedRuns(): Promise<RefreshResume | null> {
  const last = await prisma.refreshRun.findFirst({ where: { status: 'RUNNING' }, orderBy: { startedAt: 'desc' } });
  let resume: RefreshResume | null = null;
  const saved = last?.summary as (RefreshSummary & { resume?: { startedAt: string; resumes?: number } }) | null | undefined;
  if (last && saved?.resume && Array.isArray(saved.sites)) {
    const resumes = (saved.resume.resumes ?? 0) + 1;
    const age = Date.now() - new Date(saved.resume.startedAt).getTime();
    if (resumes <= MAX_RESUMES && age < 24 * 3600 * 1000) {
      const { resume: _r, ...summary } = saved;
      void _r;
      resume = { fromRunId: last.id, trigger: last.trigger === 'SCHEDULED' ? 'SCHEDULED' : 'MANUAL', startedAt: saved.resume.startedAt, summary, resumes };
    }
  }
  await prisma.refreshRun.updateMany({
    where: { status: 'RUNNING' },
    data: { status: 'INTERRUPTED', finishedAt: new Date(), progress: null, error: 'Server riavviato durante l’esecuzione' },
  });
  return resume;
}
