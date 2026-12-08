import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

/** Immobili da crediti deteriorati (NPL Immobiliare) nella nostra area, con l'eventuale annuncio già in vHouse. */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const url = new URL(req.url);
    const provincia = url.searchParams.get('provincia') || '';
    const tipo = url.searchParams.get('tipo') || '';
    const status = url.searchParams.get('status') || '';
    const q = (url.searchParams.get('q') || '').trim();
    const maxPrice = Number(url.searchParams.get('maxPrice')) || 0;
    const all = url.searchParams.get('all') === 'true';
    const onlyMatched = url.searchParams.get('matched') === '1';

    const where: Prisma.NplAssetWhereInput = { inArea: true, ...(all ? {} : { available: true }) };
    if (provincia) where.provincia = provincia;
    if (tipo) where.propertyType = tipo;
    if (status) where.status = status;
    if (maxPrice) where.price = { lte: maxPrice };
    // solo i crediti di cui abbiamo riconosciuto l'immobile tra gli annunci di vHouse
    if (onlyMatched) where.matchedPropertyId = { not: null };
    if (q) where.OR = [{ comune: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }];

    const [rows, total, byProv, byType, totalAll, lastSeen, matchedCount] = await Promise.all([
      prisma.nplAsset.findMany({ where, orderBy: [{ provincia: 'asc' }, { price: 'asc' }], take: 300 }),
      prisma.nplAsset.count({ where }),
      prisma.nplAsset.groupBy({ by: ['provincia'], where: { inArea: true, available: true }, _count: true }),
      prisma.nplAsset.groupBy({ by: ['propertyType'], where: { inArea: true, available: true }, _count: true }),
      prisma.nplAsset.count(),
      prisma.nplAsset.aggregate({ _max: { lastSeenAt: true } }),
      prisma.nplAsset.count({ where: { inArea: true, available: true, matchedPropertyId: { not: null } } }),
    ]);
    // provincia di Roma prima
    rows.sort((a, b) => Number(b.provincia === 'RM') - Number(a.provincia === 'RM'));
    const matchedIds = rows.map((r) => r.matchedPropertyId).filter((x): x is string => Boolean(x));
    const matched = matchedIds.length
      ? await prisma.property.findMany({ where: { id: { in: matchedIds } }, select: { id: true, title: true, surfaceSqm: true, address: true, quartiere: true } })
      : [];
    const byId = new Map(matched.map((m) => [m.id, m]));

    return NextResponse.json({
      items: rows.map((r) => ({ ...r, matched: r.matchedPropertyId ? byId.get(r.matchedPropertyId) ?? null : null })),
      total,
      provinces: Object.fromEntries(byProv.map((p) => [p.provincia || '?', p._count])),
      types: Object.fromEntries(byType.map((t) => [t.propertyType || 'Altro', t._count])),
      scanned: totalAll,
      matchedCount,
      lastSeen: lastSeen._max.lastSeenAt,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
