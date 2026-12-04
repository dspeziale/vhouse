import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { DEED_FIELDS, normalizeDeedRow, normText, type DeedRow } from '@/lib/deeds/normalize';
import { matchDeeds } from '@/lib/deeds/match';
import { omiZoneFromNotes } from '@/lib/omi-zones';

export const maxDuration = 300;

const cell = z.union([z.string(), z.number()]).optional();
const rowSchema = z.object({ ...(Object.fromEntries(DEED_FIELDS.map((f) => [f.key, cell])) as Record<string, typeof cell>), sourceId: cell });
const bodySchema = z.union([
  z.object({ batch: z.string().min(4).max(60), fileName: z.string().max(200).optional(), rows: z.array(rowSchema).min(1).max(500) }),
  z.object({ finalize: z.literal(true), batch: z.string().min(4).max(60), fileName: z.string().max(200).optional(), totals: z.record(z.string(), z.number()).optional() }),
]);

/**
 * Caricamento degli atti a blocchi (il file è letto nel browser). Ogni atto nuovo viene salvato
 * e abbinato subito agli annunci; gli atti già presenti (stessa impronta) vengono saltati.
 */
export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi', details: parsed.error.flatten() }, { status: 400 });

    if ('finalize' in parsed.data) {
      const { batch, fileName, totals } = parsed.data;
      const [count, auto, review] = await Promise.all([
        prisma.saleDeed.count({ where: { importBatch: batch } }),
        prisma.saleDeed.count({ where: { importBatch: batch, matchStatus: 'AUTO' } }),
        prisma.saleDeed.count({ where: { importBatch: batch, matchStatus: 'REVIEW' } }),
      ]);
      await logAudit({ userId: session.userId, action: 'IMPORT_DEEDS', entityType: 'SALE_DEED', details: { batch, fileName, count, auto, review, ...(totals || {}) } });
      if (auto + review > 0) {
        await prisma.notification.create({
          data: {
            userId: session.userId,
            type: 'PROMEMORIA',
            title: 'Atti di vendita abbinati',
            message: `${fileName || 'Caricamento'}: ${count} atti, ${auto} abbinati a un annuncio${review ? `, ${review} da verificare` : ''}.`,
            linkUrl: review ? '/atti?status=REVIEW' : '/atti?status=AUTO',
          },
        });
      }
      return NextResponse.json({ ok: true, count, auto, review });
    }

    const { batch, fileName, rows } = parsed.data;
    const skipped: Record<string, number> = {};
    const normalized = [];
    for (const r of rows) {
      const res = normalizeDeedRow(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === undefined ? undefined : String(v)])) as DeedRow);
      if (res.deed) normalized.push(res.deed);
      else skipped[res.skip!] = (skipped[res.skip!] || 0) + 1;
    }

    // zona dell'atto: per nome della zona o per CAP
    const locations = await prisma.location.findMany({
      where: { type: { in: ['QUARTIERE', 'ZONA_URBANISTICA'] } },
      select: { id: true, name: true, cap: true, postalCodes: true },
    });
    const byName = new Map(locations.map((l) => [normText(l.name), l.id]));
    const byCap = new Map<string, string>();
    for (const l of locations) if (l.cap && !byCap.has(l.cap)) byCap.set(l.cap, l.id);
    for (const l of locations) for (const c of l.postalCodes) if (!byCap.has(c)) byCap.set(c, l.id);

    const existing = new Set(
      (await prisma.saleDeed.findMany({ where: { fingerprint: { in: normalized.map((d) => d.fingerprint) } }, select: { fingerprint: true } })).map((d) => d.fingerprint)
    );
    const seen = new Set<string>();
    const fresh = normalized.filter((d) => {
      if (existing.has(d.fingerprint) || seen.has(d.fingerprint)) return false;
      seen.add(d.fingerprint);
      return true;
    });
    const duplicates = normalized.length - fresh.length;

    const createdIds: string[] = [];
    // atti senza indirizzo e senza CAP (es. valori dichiarati AdE): restano prezzi di zona, non si abbinano agli annunci
    // (solo zona, superficie e prezzo darebbero abbinamenti a caso)
    const toMatch: string[] = [];
    for (const d of fresh) {
      const created = await prisma.saleDeed.create({
        data: {
          ...d,
          locationId: (d.zone && byName.get(normText(d.zone))) || (d.cap && byCap.get(d.cap)) || null,
          omiZone: omiZoneFromNotes(d.notes),
          importBatch: batch,
          fileName,
          createdById: session.userId,
        },
        select: { id: true },
      });
      createdIds.push(created.id);
      if (d.street || d.cap) toMatch.push(created.id);
    }
    const match = toMatch.length ? await matchDeeds(toMatch) : { auto: 0, review: 0, none: 0 };
    match.none += createdIds.length - toMatch.length;
    return NextResponse.json({ created: createdIds.length, duplicates, skipped, ...match });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/deeds/import error:', err);
    return NextResponse.json({ error: 'Errore durante il caricamento' }, { status: 500 });
  }
}
