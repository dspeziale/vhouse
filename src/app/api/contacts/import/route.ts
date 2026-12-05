import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { ContactCategory } from '@prisma/client';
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
  if (/affitt|locaz|^l$|rent|^a$/.test(t)) return 'LOCAZIONE';
  if (/vend|acquist|compr|^v$|sale/.test(t)) return 'VENDITA';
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

const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v == null ? '' : String(v).trim());

/** Nome e cognome da una colonna unica ("Mario Rossi", "ROSSI MARIO" resta com'è: nome = prima parola). */
function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.split(' ').filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] || '', lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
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
    const isBuyer = category === 'ACQUIRENTE' || category === 'INVESTITORE';
    const isSeller = category === 'PROPRIETARIO' || category === 'POTENZIALE_VENDITORE';

    // contatti esistenti per riconoscere i doppioni
    const existing = await prisma.contact.findMany({ select: { id: true, phone: true, phone2: true, email: true, address: true, zoneOfInterest: true, rating: true, notes: true, contractIntent: true, motivation: true } });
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
            },
          });
          touched.push(dup.id);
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
            category: category as ContactCategory,
            rating,
            nextActivityAt: nextRecall(rating),
            notes: notes || null,
            leadSource: source || 'Import elenco',
            importBatch: batch,
            legalBasis: 'Elenco fornito dall’agenzia / Legittimo interesse',
            ...(isBuyer ? { buyerProfile: { create: { maxBudget: budget, preferredZones: zone ? zone.split(',').map((z) => z.trim()).filter(Boolean) : [], isInvestor: category === 'INVESTITORE' } } } : {}),
            ...(isSeller ? { sellerProfile: { create: { propertyAddress: address || null, propertyZone: zone || null, estimatedValue: budget } } } : {}),
          },
          select: { id: true, phone: true, phone2: true, email: true, address: true, zoneOfInterest: true, rating: true, notes: true, contractIntent: true, motivation: true },
        });
        if (pk) byPhone.set(pk, created);
        if (validEmail) byEmail.set(validEmail, created);
        touched.push(created.id);
        result.created++;
      } catch (err) {
        result.errors.push(`Riga ${i + 2}: ${err instanceof Error ? err.message.slice(0, 120) : 'errore'}`);
      }
    }

    // venditori: collegati agli immobili in vendita o in affitto con lo stesso telefono
    if (isSeller && touched.length) result.linkedProperties = await linkPropertiesByPhone(touched).catch(() => 0);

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
