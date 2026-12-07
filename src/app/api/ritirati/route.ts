import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

const SELECT = {
  id: true,
  title: true,
  price: true,
  surfaceSqm: true,
  comune: true,
  quartiere: true,
  omiZone: true,
  rooms: true,
  pricePerSqm: true,
  propertyType: true,
  contractType: true,
  advertiserType: true,
  advertiserName: true,
  advertiserPhone: true,
  daysOnMarket: true,
  removedAt: true,
  relistCount: true,
  lastRelistedAt: true,
  status: true,
  images: true,
  ownerContactId: true,
  priceHistory: { select: { price: true, recordedAt: true }, orderBy: { recordedAt: 'asc' as const } },
} satisfies Prisma.PropertySelect;

/**
 * Immobili ritirati dal mercato (contatti interessanti: proprietari delusi che non hanno venduto)
 * e immobili ripubblicati dopo un ritiro (i "furbetti" che risalgono nelle liste).
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    // data di ritiro per gli immobili ritirati prima che venisse registrata
    await prisma.$executeRaw`UPDATE properties SET removed_at = COALESCE(last_verified_at, updated_at) WHERE status = 'REMOVED' AND removed_at IS NULL`;

    const url = new URL(req.url);
    const days = Math.min(Math.max(Number(url.searchParams.get('days')) || 90, 1), 730);
    const onlyPrivate = url.searchParams.get('privati') === 'true';
    const contract = url.searchParams.get('contratto') === 'AFFITTO' ? 'AFFITTO' : url.searchParams.get('contratto') === 'VENDITA' ? 'VENDITA' : undefined;
    const q = (url.searchParams.get('q') || '').trim();
    const since = new Date(Date.now() - days * 86400000);

    const common: Prisma.PropertyWhereInput = {
      isDemoData: false,
      ...(onlyPrivate ? { advertiserType: 'PRIVATO' } : {}),
      ...(contract ? { contractType: contract } : {}),
      ...(q ? { OR: [{ comune: { contains: q, mode: 'insensitive' } }, { quartiere: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }] } : {}),
    };
    const [removed, relisted, removedCount] = await Promise.all([
      prisma.property.findMany({ where: { ...common, status: 'REMOVED', removedAt: { gte: since } }, select: SELECT, orderBy: { removedAt: 'desc' }, take: 300 }),
      prisma.property.findMany({ where: { ...common, relistCount: { gt: 0 }, lastRelistedAt: { gte: since } }, select: SELECT, orderBy: { lastRelistedAt: 'desc' }, take: 200 }),
      prisma.property.count({ where: { ...common, status: 'REMOVED', removedAt: { gte: since } } }),
    ]);
    const shape = (p: (typeof removed)[number]) => {
      const first = p.priceHistory[0]?.price ?? p.price;
      return {
        ...p,
        images: p.images.slice(0, 1),
        priceHistory: undefined,
        firstPrice: first,
        dropPct: first > p.price ? Math.round(((first - p.price) / first) * 1000) / 10 : 0,
      };
    };
    return NextResponse.json({ removed: removed.map(shape), relisted: relisted.map(shape), removedCount, days });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('[ritirati]', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
