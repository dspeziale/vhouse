import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export async function GET() {
  try {
    const session = await requireAuth();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [
      totalProperties,
      newToday,
      priceReducedCount,
      favoritesCount,
      opportunitiesCount,
      sellerContactsCount,
      buyerContactsCount,
      upcomingAppointments,
      acquiredMandatesCount,
      pendingTasksCount,
      recentProperties,
      topOpportunities,
      marketStats,
      dealsByPipeline,
    ] = await Promise.all([
      prisma.property.count({ where: { status: { notIn: ['ARCHIVED', 'REMOVED'] } } }),
      // nuovi in vendita/affitto: non i ritirati degli elenchi, che entrano oggi ma sono usciti dal mercato mesi fa
      prisma.property.count({ where: { createdAt: { gte: todayStart }, status: { notIn: ['ARCHIVED', 'REMOVED'] } } }),
      prisma.property.count({ where: { status: 'PRICE_REDUCED' } }),
      prisma.favorite.count({ where: { userId: session.userId } }),
      prisma.property.count({ where: { status: { notIn: ['ARCHIVED', 'REMOVED'] }, latestScore: { gte: 75 } } }),
      prisma.contact.count({ where: { category: { in: ['PROPRIETARIO', 'POTENZIALE_VENDITORE'] } } }),
      prisma.contact.count({ where: { category: { in: ['ACQUIRENTE', 'INVESTITORE'] } } }),
      prisma.appointment.count({
        where: { startsAt: { gte: new Date() }, status: 'PROGRAMMATO' },
      }),
      prisma.deal.count({
        where: {
          pipelineType: 'VENDITORI',
          stage: { code: 'VEND_8_INCARICO' },
        },
      }),
      prisma.task.count({ where: { isCompleted: false } }),
      prisma.property.findMany({
        orderBy: { publishedAt: 'desc' },
        take: 5,
        include: {
          aiAnalyses: { orderBy: { analyzedAt: 'desc' }, take: 1 },
        },
      }),
      prisma.property.findMany({
        // migliori opportunità per score attuale (ordinate nel database)
        where: { status: { notIn: ['ARCHIVED', 'REMOVED'] }, latestScore: { gte: 60 } },
        orderBy: [{ latestScore: 'desc' }, { publishedAt: 'desc' }],
        take: 5,
        include: {
          aiAnalyses: { orderBy: { analyzedAt: 'desc' }, take: 1 },
        },
      }),
      prisma.marketStatistic.findMany({
        include: { location: { select: { name: true } } },
        orderBy: { period: 'asc' },
      }),
      prisma.deal.groupBy({
        by: ['pipelineType'],
        _count: { id: true },
        _sum: { estimatedFee: true, dealValue: true },
      }),
    ]);

    // Indicatori aggiuntivi per la nuova dashboard
    const ACTIVE = { status: { notIn: ['ARCHIVED', 'REMOVED'] as ('ARCHIVED' | 'REMOVED')[] } };
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const [auctionsCount, removedCount, unsoldCount, scored, lastRefresh, recallsDue, splitRows, privatePhones] = await Promise.all([
      prisma.property.count({ where: { ...ACTIVE, title: { startsWith: '[ASTA]' } } }),
      prisma.property.count({ where: { status: 'REMOVED' } }),
      prisma.property.count({ where: { status: 'REMOVED', exitOutcome: 'PROBABILE_INVENDUTO' } }),
      prisma.property.findMany({ where: { ...ACTIVE, latestScore: { not: null } }, select: { latestScore: true } }),
      prisma.refreshRun.findFirst({ where: { status: { in: ['DONE', 'RUNNING'] } }, orderBy: { startedAt: 'desc' } }),
      prisma.contact.count({ where: { nextActivityAt: { lte: endOfToday } } }),
      // vendite/affitti × agenzie/privati
      // (le aste giudiziarie a parte: hanno il loro riquadro)
      prisma.property.groupBy({ by: ['contractType', 'advertiserType'], where: { ...ACTIVE, NOT: { title: { startsWith: '[ASTA]' } } }, _count: { id: true } }),
      prisma.property.count({ where: { ...ACTIVE, advertiserType: 'PRIVATO', advertiserPhone: { not: null } } }),
    ]);
    const split = Object.fromEntries(splitRows.map((r) => [`${r.contractType}_${r.advertiserType}`, r._count.id]));
    // distribuzione degli Opportunity Score in fasce di 10 punti
    const scoreBuckets = Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: i * 10 + 9, count: 0 }));
    for (const p of scored) scoreBuckets[Math.min(9, Math.floor((p.latestScore ?? 0) / 10))].count++;

    // Aggregate average asking price/sqm by zone
    const zonePrices = await prisma.property.groupBy({
      by: ['quartiere'],
      where: { quartiere: { not: null }, status: { notIn: ['ARCHIVED', 'REMOVED'] }, contractType: 'VENDITA' },
      _avg: { pricePerSqm: true },
      _count: { id: true },
    });

    const periodMap = new Map<string, { sum: number; count: number }>();
    for (const st of marketStats) {
      const cur = periodMap.get(st.period) ?? { sum: 0, count: 0 };
      cur.sum += st.avgAskingPriceSqm;
      cur.count += 1;
      periodMap.set(st.period, cur);
    }

    const priceTrend = Array.from(periodMap.entries()).map(([period, v]) => ({
      period,
      avgAskingSqm: Math.round(v.sum / v.count),
    }));

    return NextResponse.json({
      kpis: {
        totalProperties,
        newToday,
        priceReducedCount,
        favoritesCount,
        opportunitiesCount,
        sellerContactsCount,
        buyerContactsCount,
        upcomingAppointments,
        acquiredMandatesCount,
        pendingTasksCount,
        auctionsCount,
        removedCount,
        unsoldCount,
        recallsDue,
        privatePhones,
      },
      split,
      scoreBuckets,
      lastRefresh,
      zoneChart: zonePrices
        .map((z) => ({
          quartiere: z.quartiere || 'Altro',
          avgPriceSqm: Math.round(z._avg.pricePerSqm ?? 0),
          count: z._count.id,
        }))
        .sort((a, b) => b.avgPriceSqm - a.avgPriceSqm),
      priceTrend,
      dealsByPipeline,
      recentProperties,
      topOpportunities,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('Dashboard error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
