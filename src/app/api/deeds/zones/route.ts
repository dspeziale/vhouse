import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { parsePaging, paginateInMemory } from '@/lib/paging';
import { HOUSE_ONLY_DEED } from '@/lib/deeds/kind';

const SORTS = ['name', 'deeds', 'soldSqm', 'askingSqm', 'gapPct'] as const;

/**
 * Per zona: numero di atti, €/mq medio venduto (dagli atti) e €/mq medio richiesto
 * (annunci in vendita attivi), con lo scarto percentuale tra i due. Filtro facoltativo: months (ultimi N mesi).
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const params = new URL(req.url).searchParams;
    const paging = parsePaging(params, SORTS, 'deeds');
    const months = Math.min(60, Math.max(1, Number(params.get('months')) || 12));
    const since = new Date(Date.now() - months * 31 * 86400000);

    const [sold, asking, locations] = await Promise.all([
      prisma.saleDeed.groupBy({
        by: ['locationId'],
        where: { AND: [HOUSE_ONLY_DEED, { deedDate: { gte: since }, pricePerSqm: { gt: 0 }, locationId: { not: null } }] },
        _avg: { pricePerSqm: true },
        _count: { _all: true },
      }),
      prisma.property.groupBy({
        by: ['locationId'],
        where: { contractType: 'VENDITA', status: { notIn: ['ARCHIVED', 'REMOVED'] }, isDemoData: false, pricePerSqm: { gt: 0 }, locationId: { not: null } },
        _avg: { pricePerSqm: true },
      }),
      prisma.location.findMany({ select: { id: true, name: true, municipio: true, toponymCode: true } }),
    ]);
    const askBy = new Map(asking.map((a) => [a.locationId, a._avg.pricePerSqm]));
    const locBy = new Map(locations.map((l) => [l.id, l]));
    const rows = sold.map((s) => {
      const loc = locBy.get(s.locationId!);
      const soldSqm = s._avg.pricePerSqm ? Math.round(s._avg.pricePerSqm) : null;
      const ask = askBy.get(s.locationId);
      const askingSqm = ask ? Math.round(ask) : null;
      return {
        id: s.locationId!,
        name: loc?.name || '—',
        municipio: loc?.municipio || null,
        toponymCode: loc?.toponymCode || null,
        deeds: s._count._all,
        soldSqm,
        askingSqm,
        gapPct: soldSqm && askingSqm ? Math.round(((soldSqm - askingSqm) / askingSqm) * 1000) / 10 : null,
      };
    });
    return NextResponse.json({ ...paginateInMemory(rows, paging, (r, k) => r[k]), months });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('/api/deeds/zones error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
