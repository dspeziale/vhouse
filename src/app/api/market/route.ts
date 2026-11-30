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
      status: { not: 'ARCHIVED' },
      ...(quartiere ? { quartiere } : {}),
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
    const zoneSummary = locations
      .filter((l) => l.omiMinSqm && l.omiMaxSqm)
      .map((l) => {
        const zoneProps = properties.filter((p) => p.quartiere === l.name);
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
