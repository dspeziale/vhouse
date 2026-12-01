import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { parsePaging, paginateInMemory } from '@/lib/paging';
import { currentOmiSemester, normZoneName } from '@/lib/omi';

const SORTS = ['name', 'municipio', 'omiMinSqm', 'omiMaxSqm', 'omiSemester', 'avgAskingSqm', 'activeCount'] as const;

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
  console.error('/api/omi error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/**
 * Zone di Roma con la quotazione OMI di compravendita (€/mq min–max) e il semestre di riferimento,
 * accanto al prezzo medio richiesto degli immobili in vendita. Filtri: q, missing=1 (senza OMI), stale=1 (non del semestre corrente).
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const params = new URL(req.url).searchParams;
    const paging = parsePaging(params, SORTS, 'name', 'asc');
    const q = normZoneName(params.get('q') || '');
    const semester = currentOmiSemester();

    const [locations, asking] = await Promise.all([
      prisma.location.findMany({
        where: { type: { in: ['QUARTIERE', 'ZONA_URBANISTICA'] } },
        select: { id: true, name: true, municipio: true, toponymCode: true, postalCodes: true, omiMinSqm: true, omiMaxSqm: true, omiSemester: true },
      }),
      prisma.property.groupBy({
        by: ['locationId'],
        where: { contractType: 'VENDITA', status: { notIn: ['ARCHIVED', 'REMOVED'] }, isDemoData: false, pricePerSqm: { gt: 0 }, locationId: { not: null } },
        _avg: { pricePerSqm: true },
        _count: { id: true },
      }),
    ]);
    const byLoc = new Map(asking.map((a) => [a.locationId, a]));
    let rows = locations.map((l) => {
      const a = byLoc.get(l.id);
      return { ...l, avgAskingSqm: a?._avg.pricePerSqm ? Math.round(a._avg.pricePerSqm) : null, activeCount: a?._count.id || 0 };
    });
    const counts = {
      total: rows.length,
      withOmi: rows.filter((r) => r.omiMinSqm && r.omiMaxSqm).length,
      current: rows.filter((r) => r.omiSemester === semester).length,
    };
    if (q) rows = rows.filter((r) => normZoneName(`${r.name} ${r.municipio || ''} ${r.toponymCode || ''} ${r.postalCodes.join(' ')}`).includes(q));
    if (params.get('missing') === '1') rows = rows.filter((r) => !r.omiMinSqm || !r.omiMaxSqm);
    if (params.get('stale') === '1') rows = rows.filter((r) => r.omiSemester !== semester);

    const page = paginateInMemory(rows, paging, (r, k) => r[k] as string | number | null);
    return NextResponse.json({ ...page, counts, semester });
  } catch (err) {
    return fail(err);
  }
}

const SEMESTER = z.string().regex(/^20\d\d-S[12]$/, 'Semestre nel formato 2026-S1');
const num = z.coerce.number().positive().max(100000);
const saveSchema = z.object({
  semester: SEMESTER,
  rows: z
    .array(
      z
        .object({
          locationId: z.string().optional(),
          /** in alternativa all'id: nome della zona, codice toponomastico (es. Q.XII) o CAP */
          zone: z.string().max(120).optional(),
          min: num.nullable(),
          max: num.nullable(),
        })
        .refine((r) => r.locationId || r.zone, 'Indica la zona')
    )
    .min(1)
    .max(1000),
});

/**
 * Salva le quotazioni OMI di un semestre: aggiorna la zona (usata dall'Opportunity Score) e tiene lo storico
 * per semestre in market_statistics. Una riga con min e max vuoti cancella la quotazione della zona.
 */
export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const parsed = saveSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi', details: parsed.error.flatten() }, { status: 400 });
    const { semester, rows } = parsed.data;

    const locations = await prisma.location.findMany({
      where: { type: { in: ['QUARTIERE', 'ZONA_URBANISTICA'] } },
      select: { id: true, name: true, toponymCode: true, cap: true },
    });
    const byId = new Map(locations.map((l) => [l.id, l]));
    const byName = new Map(locations.map((l) => [normZoneName(l.name), l]));
    const byCode = new Map(locations.filter((l) => l.toponymCode).map((l) => [normZoneName(l.toponymCode!), l]));
    const byCap = new Map<string, (typeof locations)[number]>();
    for (const l of locations) if (l.cap && !byCap.has(l.cap)) byCap.set(l.cap, l);

    const result = { saved: 0, cleared: 0, notFound: [] as string[], invalid: [] as string[] };
    for (const r of rows) {
      const key = normZoneName(r.zone || '');
      const loc = (r.locationId && byId.get(r.locationId)) || byName.get(key) || byCode.get(key) || byCap.get((r.zone || '').trim());
      if (!loc) {
        result.notFound.push(r.zone || r.locationId || '?');
        continue;
      }
      if (r.min == null && r.max == null) {
        await prisma.location.update({ where: { id: loc.id }, data: { omiMinSqm: null, omiMaxSqm: null, omiSemester: null } });
        result.cleared++;
        continue;
      }
      if (r.min == null || r.max == null || r.min > r.max) {
        result.invalid.push(loc.name);
        continue;
      }
      const stats = await prisma.property.aggregate({
        where: { locationId: loc.id, contractType: 'VENDITA', status: { notIn: ['ARCHIVED', 'REMOVED'] }, isDemoData: false, pricePerSqm: { gt: 0 } },
        _avg: { pricePerSqm: true },
        _count: { id: true },
      });
      const history: Prisma.MarketStatisticUncheckedCreateInput = {
        locationId: loc.id,
        period: semester,
        avgAskingPriceSqm: Math.round(stats._avg.pricePerSqm || 0),
        activeListings: stats._count.id,
        omiReferenceMin: r.min,
        omiReferenceMax: r.max,
        dataSourceLabel: 'OMI_AGENZIA_ENTRATE',
      };
      await prisma.$transaction([
        // la quotazione "attuale" della zona è quella del semestre più recente
        prisma.location.updateMany({
          where: { id: loc.id, OR: [{ omiSemester: null }, { omiSemester: { lte: semester } }] },
          data: { omiMinSqm: r.min, omiMaxSqm: r.max, omiSemester: semester },
        }),
        prisma.marketStatistic.deleteMany({ where: { locationId: loc.id, period: semester, propertyType: null } }),
        prisma.marketStatistic.create({ data: history }),
      ]);
      result.saved++;
    }

    await logAudit({
      userId: session.userId,
      action: 'UPDATE_OMI',
      entityType: 'LOCATION',
      details: { semester, saved: result.saved, cleared: result.cleared, notFound: result.notFound.length },
    });
    return NextResponse.json(result);
  } catch (err) {
    return fail(err);
  }
}
