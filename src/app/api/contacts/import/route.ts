import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { ContactCategory, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { notifyTeam } from '@/lib/team-notify';
import { isRating, nextRecall, phoneKey } from '@/lib/contact-rating';
import { linkPropertiesByPhone } from '@/lib/owner-contacts';

export const maxDuration = 300;

const rowSchema = z.object({
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  fullName: z.string().optional(),
  phone: z.string().optional(),
  phone2: z.string().optional(),
  contract: z.string().optional(),
  motivation: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  zone: z.string().optional(),
  budget: z.union([z.string(), z.number()]).optional(),
  rating: z.string().optional(),
  notes: z.string().optional(),
  /** ruolo per riga, es. "Interazione valida" del CRM: CR = cliente acquirente, CP = cliente proprietario */
  role: z.string().optional(),
  /** data di creazione del contatto nel CRM di provenienza */
  createdAt: z.string().optional(),
  team: z.string().optional(),
  relations: z.string().optional(),
  /** origine del contatto (portale, passaparola…) */
  origin: z.string().optional(),
});

const bodySchema = z.object({
  category: z.enum(['PROPRIETARIO', 'POTENZIALE_VENDITORE', 'ACQUIRENTE', 'INVESTITORE', 'COLLABORATORE', 'AGENZIA', 'SEGNALATORE']),
  defaultRating: z.string().optional(),
  /** vendita o locazione per tutto il file (una colonna "contract" per riga ha la precedenza) */
  contractIntent: z.enum(['VENDITA', 'LOCAZIONE']).optional(),
  source: z.string().max(120).optional(),
  rows: z.array(rowSchema).min(1).max(5000),
});

/** "affitto", "locazione", "L", "vendita", "V"… → VENDITA | LOCAZIONE */
function intentOf(v: string): 'VENDITA' | 'LOCAZIONE' | null {
  const t = v.trim().toLowerCase();
  if (!t) return null;
  // R / S: codici del CRM di Vito (R = rent, locazioni; S = sale, vendite)
  if (/affitt|locaz|^[lra]$|rent/.test(t)) return 'LOCAZIONE';
  if (/vend|acquist|compr|^[vs]$|sale/.test(t)) return 'VENDITA';
  return null;
}

/** "forte", "alta", "media", "bassa", "debole", "nessuna" → FORTE | MEDIA | DEBOLE | NESSUNA */
function motivationOf(v: string): string | null {
  const t = v.trim().toLowerCase();
  if (!t) return null;
  if (/forte|alta|urgent|molto/.test(t)) return 'FORTE';
  if (/media|discreta|normale/.test(t)) return 'MEDIA';
  if (/nessun|zero|no$/.test(t)) return 'NESSUNA';
  if (/debole|bassa|poca|scarsa/.test(t)) return 'DEBOLE';
  return null;
}

/** "CR …" → acquirente, "CP …" → proprietario; anche le parole intere. */
function roleOf(v: string): ContactCategory | null {
  const t = v.trim().toUpperCase();
  if (!t) return null;
  if (/\bCR\b|ACQUIRENT|COMPRATOR|CERCA/.test(t)) return 'ACQUIRENTE';
  if (/\bCP\b|PROPRIETARI|VENDITOR|LOCATOR/.test(t)) return 'PROPRIETARIO';
  return null;
}

/** "12/03/2024", "2024-03-12", "12-03-24", numero di serie Excel → Date (null se non è una data plausibile) */
function dateOf(v: string): Date | null {
  const t = v.trim();
  if (!t) return null;
  let d: Date | null = null;
  const it = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t);
  if (it) {
    const y = Number(it[3].length === 2 ? `20${it[3]}` : it[3]);
    d = new Date(Date.UTC(y, Number(it[2]) - 1, Number(it[1]), 12));
  } else if (/^\d{4}-\d{2}-\d{2}/.test(t)) d = new Date(t.slice(0, 10) + 'T12:00:00Z');
  else if (/^\d{5}(\.\d+)?$/.test(t)) d = new Date(Date.UTC(1899, 11, 30) + Number(t) * 86400000);
  if (!d || Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1990 || d.getTime() > Date.now() + 86400000) return null;
  return d;
}

const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v == null ? '' : String(v).trim());

/** Nome e cognome da una colonna unica ("Mario Rossi", "ROSSI MARIO" resta com'è: nome = prima parola). */
function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.split(' ').filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] || '', lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

/** Campi aggiuntivi: quelli del file sostituiscono le voci con la stessa etichetta, le altre restano. */
function mergeFields(current: unknown, extra: { label: string; value: string }[]): Prisma.InputJsonValue {
  const list = Array.isArray(current) ? (current as { label?: unknown; value?: unknown }[]).filter((f) => f && typeof f.label === 'string') : [];
  const labels = new Set(extra.map((e) => e.label));
  return [...list.filter((f) => !labels.has(String(f.label))), ...extra] as unknown as Prisma.InputJsonValue;
}

/**
 * Importa un elenco di contatti (da Excel/CSV/Google Sheets, già associato ai campi dal browser).
 * I doppioni (stesso telefono o email) completano il contatto esistente senza sovrascriverlo.
 */
export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi', details: parsed.error.flatten() }, { status: 400 });
    const { category, rows, source } = parsed.data;
    const defaultRating = isRating(parsed.data.defaultRating) ? parsed.data.defaultRating.toUpperCase() : null;
    const batch = `import-${new Date().toISOString().slice(0, 19)}`;
    const buyerCat = (c: string) => c === 'ACQUIRENTE' || c === 'INVESTITORE';
    const sellerCat = (c: string) => c === 'PROPRIETARIO' || c === 'POTENZIALE_VENDITORE';

    // contatti esistenti per riconoscere i doppioni
    const existing = await prisma.contact.findMany({ select: { id: true, phone: true, phone2: true, email: true, address: true, zoneOfInterest: true, rating: true, notes: true, contractIntent: true, motivation: true, customFields: true, leadSource: true } });
    const byPhone = new Map<string, (typeof existing)[number]>();
    const byEmail = new Map<string, (typeof existing)[number]>();
    for (const c of existing) {
      const k = phoneKey(c.phone);
      if (k) byPhone.set(k, c);
      const k2 = phoneKey(c.phone2);
      if (k2 && !byPhone.has(k2)) byPhone.set(k2, c);
      if (c.email) byEmail.set(c.email.toLowerCase(), c);
    }

    const result = { created: 0, updated: 0, skipped: 0, linkedProperties: 0, errors: [] as string[] };
    const touched: string[] = [];
    const touchedSellers: string[] = [];
    const seenInFile = new Set<string>();

    for (const [i, raw] of rows.entries()) {
      let firstName = clean(raw.firstName) as string;
      let lastName = clean(raw.lastName) as string;
      if (!firstName && !lastName && raw.fullName) ({ firstName, lastName } = splitName(clean(raw.fullName) as string));
      const phone = clean(raw.phone) as string;
      const phone2 = clean(raw.phone2) as string;
      const intent = intentOf(clean(raw.contract) as string) || parsed.data.contractIntent || null;
      const motivation = motivationOf(clean(raw.motivation) as string);
      const email = (clean(raw.email) as string).toLowerCase();
      const address = clean(raw.address) as string;
      const zone = clean(raw.zone) as string;
      const notes = clean(raw.notes) as string;
      const rating = isRating(raw.rating) ? raw.rating!.toUpperCase() : defaultRating;
      const budget = Number(String(raw.budget ?? '').replace(/[^\d]/g, '')) || null;
      // ruolo della riga (CR/CP) prima della categoria scelta per tutto il file
      const rowCategory: ContactCategory = roleOf(clean(raw.role) as string) || (category as ContactCategory);
      const isBuyer = buyerCat(rowCategory);
      const isSeller = sellerCat(rowCategory);
      const createdAt = dateOf(clean(raw.createdAt) as string);
      const origin = clean(raw.origin) as string;
      // colonne senza un campo proprio: campi aggiuntivi del contatto
      const extra = (
        [
          ['Ultima interazione', clean(raw.role) as string],
          ['Team', clean(raw.team) as string],
          ['Relazioni', clean(raw.relations) as string],
        ] as [string, string][]
      )
        .filter(([, v]) => v)
        .map(([label, value]) => ({ label, value: value.slice(0, 500) }));

      if (!firstName && !lastName && !phone && !email) {
        result.skipped++;
        continue;
      }
      const pk = phoneKey(phone);
      const fileKey = pk || email || `${firstName}|${lastName}|${address}`.toLowerCase();
      if (seenInFile.has(fileKey)) {
        result.skipped++;
        continue;
      }
      seenInFile.add(fileKey);
      const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : '';

      try {
        const pk2 = phoneKey(phone2);
        const dup = (pk && byPhone.get(pk)) || (pk2 && byPhone.get(pk2)) || (validEmail && byEmail.get(validEmail));
        if (dup) {
          // completa solo i campi vuoti
          await prisma.contact.update({
            where: { id: dup.id },
            data: {
              ...(!dup.address && address ? { address } : {}),
              ...(!dup.zoneOfInterest && zone ? { zoneOfInterest: zone } : {}),
              ...(!dup.rating && rating ? { rating, nextActivityAt: nextRecall(rating) } : {}),
              ...(!dup.email && validEmail ? { email: validEmail } : {}),
              ...(!dup.phone2 && phone2 && phoneKey(phone2) !== phoneKey(dup.phone) ? { phone2 } : {}),
              ...(!dup.contractIntent && intent ? { contractIntent: intent } : {}),
              ...(!dup.motivation && motivation ? { motivation } : {}),
              ...(notes && !(dup.notes || '').includes(notes) ? { notes: [dup.notes, notes].filter(Boolean).join('\n') } : {}),
              ...(origin && (!dup.leadSource || dup.leadSource.startsWith('Import')) ? { leadSource: origin.slice(0, 120) } : {}),
              ...(extra.length ? { customFields: mergeFields(dup.customFields, extra) } : {}),
            },
          });
          touched.push(dup.id);
          if (isSeller) touchedSellers.push(dup.id);
          result.updated++;
          continue;
        }
        const created = await prisma.contact.create({
          data: {
            firstName: firstName || '—',
            lastName: lastName || '—',
            phone: phone || phone2 || null,
            phone2: phone && phone2 ? phone2 : null,
            contractIntent: intent,
            motivation,
            email: validEmail || null,
            address: address || null,
            zoneOfInterest: zone || null,
            budgetOrPrice: budget,
            category: rowCategory,
            rating,
            nextActivityAt: nextRecall(rating),
            notes: notes || null,
            leadSource: (origin || source || 'Import elenco').slice(0, 120),
            ...(extra.length ? { customFields: extra as unknown as Prisma.InputJsonValue } : {}),
            ...(createdAt ? { createdAt } : {}),
            importBatch: batch,
            legalBasis: 'Elenco fornito dall’agenzia / Legittimo interesse',
            ...(isBuyer ? { buyerProfile: { create: { maxBudget: budget, preferredZones: zone ? zone.split(',').map((z) => z.trim()).filter(Boolean) : [], isInvestor: rowCategory === 'INVESTITORE' } } } : {}),
            ...(isSeller ? { sellerProfile: { create: { propertyAddress: address || null, propertyZone: zone || null, estimatedValue: budget } } } : {}),
          },
          select: { id: true, phone: true, phone2: true, email: true, address: true, zoneOfInterest: true, rating: true, notes: true, contractIntent: true, motivation: true, customFields: true, leadSource: true },
        });
        if (pk) byPhone.set(pk, created);
        if (validEmail) byEmail.set(validEmail, created);
        touched.push(created.id);
        if (isSeller) touchedSellers.push(created.id);
        result.created++;
      } catch (err) {
        result.errors.push(`Riga ${i + 2}: ${err instanceof Error ? err.message.slice(0, 120) : 'errore'}`);
      }
    }

    // venditori: collegati agli immobili in vendita o in affitto con lo stesso telefono
    if (touchedSellers.length) result.linkedProperties = await linkPropertiesByPhone(touchedSellers).catch(() => 0);

    await logAudit({
      userId: session.userId,
      action: 'IMPORT_CONTACTS',
      entityType: 'CONTACT',
      details: { category, batch, created: result.created, updated: result.updated, skipped: result.skipped, linkedProperties: result.linkedProperties, errors: result.errors.length },
    });
    if (result.created > 0) {
      await notifyTeam({
        type: 'NUOVO_CONTATTO',
        title: 'Contatti importati',
        message: `${session.name || 'Un collega'} ha importato ${result.created} ${result.created === 1 ? 'nuovo contatto' : 'nuovi contatti'}.`,
        linkUrl: '/contatti',
        exceptUserId: session.userId,
      });
    }
    return NextResponse.json({ ...result, errors: result.errors.slice(0, 20), batch });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/contacts/import error:', err);
    return NextResponse.json({ error: 'Errore durante l’importazione' }, { status: 500 });
  }
}
