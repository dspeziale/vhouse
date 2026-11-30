import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import type { Prisma } from '@prisma/client';

export async function GET(req: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const quartiere = searchParams.get('quartiere')?.trim();
    const propertyType = searchParams.get('propertyType')?.trim();
    const condition = searchParams.get('condition')?.trim();

    const where: Prisma.PropertyWhereInput = {
      status: { notIn: ['ARCHIVED', 'REMOVED'] },
      ...(quartiere ? { quartiere: { equals: quartiere, mode: 'insensitive' as const } } : {}),
      ...(propertyType ? { propertyType: propertyType as Prisma.EnumPropertyTypeFilter } : {}),
      ...(condition ? { condition: condition as Prisma.EnumPropertyConditionFilter } : {}),
    };

    const [properties, locations, marketStats] = await Promise.all([
      prisma.property.findMany({
        where,
        select: {
          id: true,
          price: true,
          pricePerSqm: true,
          surfaceSqm: true,
          propertyType: true,
          quartiere: true,
          municipio: true,
          status: true,
          isDemoData: true,
        },
      }),
      prisma.location.findMany({
        orderBy: { name: 'asc' },
      }),
      prisma.marketStatistic.findMany({
        include: { location: { select: { name: true, slug: true } } },
        orderBy: { period: 'asc' },
      }),
    ]);

    // By type distribution
    const typeCounts = new Map<string, number>();
    const priceBands = [
      { label: '< 200k', count: 0 },
      { label: '200k - 350k', count: 0 },
      { label: '350k - 500k', count: 0 },
      { label: '500k - 800k', count: 0 },
      { label: '> 800k', count: 0 },
    ];

    for (const p of properties) {
      typeCounts.set(p.propertyType, (typeCounts.get(p.propertyType) ?? 0) + 1);
      if (p.price < 200000) priceBands[0].count++;
      else if (p.price < 350000) priceBands[1].count++;
      else if (p.price < 500000) priceBands[2].count++;
      else if (p.price < 800000) priceBands[3].count++;
      else priceBands[4].count++;
    }

    const typeDistribution = Array.from(typeCounts.entries()).map(([name, value]) => ({
      name,
      value,
    }));

    // Zone comparison with OMI reference
    const lc = (s: string | null | undefined) => (s || '').toLowerCase();
    const omiZones = locations
      .filter((l) => l.omiMinSqm && l.omiMaxSqm)
      .map((l) => {
        const zoneProps = properties.filter((p) => lc(p.quartiere) === lc(l.name));
        const avgAskingSqm =
          zoneProps.length > 0
            ? Math.round(zoneProps.reduce((a, b) => a + b.pricePerSqm, 0) / zoneProps.length)
            : null;
        return {
          id: l.id,
          name: l.name,
          municipio: l.municipio,
          activeCount: zoneProps.length,
          avgAskingSqm,
          omiMinSqm: l.omiMinSqm,
          omiMaxSqm: l.omiMaxSqm,
          omiSemester: l.omiSemester,
        };
      });

    // Zone presenti negli immobili (es. importati) ma senza riferimento OMI in anagrafica
    const known = new Set(omiZones.map((z) => lc(z.name)));
    const extra = new Map<string, { name: string; municipio: string | null; sum: number; count: number }>();
    for (const p of properties) {
      if (!p.quartiere || known.has(lc(p.quartiere))) continue;
      const cur = extra.get(lc(p.quartiere)) ?? { name: p.quartiere, municipio: p.municipio ?? null, sum: 0, count: 0 };
      cur.sum += p.pricePerSqm;
      cur.count++;
      extra.set(lc(p.quartiere), cur);
    }
    const zoneSummary = [
      ...omiZones,
      ...Array.from(extra.values())
        .sort((a, b) => b.count - a.count)
        .map((z) => ({
          id: `zona-${lc(z.name)}`,
          name: z.name,
          municipio: z.municipio,
          activeCount: z.count,
          avgAskingSqm: Math.round(z.sum / z.count),
          omiMinSqm: null,
          omiMaxSqm: null,
          omiSemester: null,
        })),
    ];

    return NextResponse.json({
      totalFiltered: properties.length,
      avgAskingSqm:
        properties.length > 0
          ? Math.round(properties.reduce((a, b) => a + b.pricePerSqm, 0) / properties.length)
          : 0,
      priceReductionsCount: properties.filter((p) => p.status === 'PRICE_REDUCED').length,
      typeDistribution,
      priceBands,
      zoneSummary,
      marketStats,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
