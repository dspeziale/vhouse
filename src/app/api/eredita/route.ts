import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

/** via senza tipo e numero civico, per cercare annunci sulla stessa strada */
function streetCore(address: string | null): string | null {
  if (!address) return null;
  const s = address
    .replace(/^(via|viale|v\s?le|piazza|p\s?zza|p\s?za|piazzale|largo|corso|vicolo|lungotevere|circonvallazione|strada|borgo|salita|località|loc)\s+/i, '')
    .replace(/,?\s*(n|nr|civico)?\s*\d+.*$/i, '')
    .trim();
  return s.length >= 4 ? s : null;
}

/** Eredità giacenti (Gazzetta Ufficiale) con gli annunci in vendita sulla stessa via. */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const url = new URL(req.url);
    const kind = url.searchParams.get('kind') || 'attive';
    const status = url.searchParams.get('status') || '';
    const tribunale = url.searchParams.get('tribunale') || '';
    const q = (url.searchParams.get('q') || '').trim();

    const where: Prisma.InheritanceNoticeWhereInput = {};
    if (kind === 'attive') where.kind = { not: 'CHIUSURA' };
    else if (kind !== 'tutte') where.kind = kind;
    if (status) where.status = status;
    if (tribunale) where.tribunale = { equals: tribunale, mode: 'insensitive' };
    if (q) {
      where.OR = [
        { deceasedName: { contains: q, mode: 'insensitive' } },
        { lastAddress: { contains: q, mode: 'insensitive' } },
        { comune: { contains: q, mode: 'insensitive' } },
        { curatorName: { contains: q, mode: 'insensitive' } },
        { rg: { contains: q } },
      ];
    }

    const [rows, total, byKind, byTribunale, issues] = await Promise.all([
      prisma.inheritanceNotice.findMany({ where, orderBy: { publishedAt: 'desc' }, take: 200 }),
      prisma.inheritanceNotice.count({ where }),
      prisma.inheritanceNotice.groupBy({ by: ['kind'], _count: true }),
      prisma.inheritanceNotice.groupBy({ by: ['tribunale'], _count: true }),
      prisma.gazzettaIssue.aggregate({ _count: true, _min: { id: true }, _max: { processedAt: true } }),
    ]);

    const items = await Promise.all(
      rows.map(async (r) => {
        const street = streetCore(r.lastAddress);
        const forSale = street
          ? await prisma.property.findMany({
              where: { status: { in: ['ACTIVE', 'PRICE_REDUCED'] }, contractType: 'VENDITA', address: { contains: street, mode: 'insensitive' } },
              select: { id: true, title: true, price: true, surfaceSqm: true, address: true },
              orderBy: { createdAt: 'desc' },
              take: 4,
            })
          : [];
        return { ...r, street, forSale };
      })
    );

    return NextResponse.json({
      items,
      total,
      kinds: Object.fromEntries(byKind.map((k) => [k.kind, k._count])),
      tribunali: Object.fromEntries(byTribunale.map((t) => [t.tribunale, t._count])),
      issuesRead: issues._count,
      oldestIssue: issues._min.id,
      lastRead: issues._max.processedAt,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
