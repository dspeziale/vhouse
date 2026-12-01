import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export interface ZoneSummaryRow {
  id: string;
  name: string;
  municipio: string | null;
  activeCount: number;
  avgAskingSqm: number | null;
  omiMinSqm: number | null;
  omiMaxSqm: number | null;
  omiSemester: string | null;
}

/** Filtro immobili dell'analisi di mercato (zona, tipologia, stato). */
export function marketWhere(params: URLSearchParams): Prisma.PropertyWhereInput {
  const quartiere = params.get('quartiere')?.trim();
  const propertyType = params.get('propertyType')?.trim();
  const condition = params.get('condition')?.trim();
  const contract = (params.get('contract') || 'VENDITA').toUpperCase() === 'AFFITTO' ? 'AFFITTO' : 'VENDITA';
  return {
    status: { notIn: ['ARCHIVED', 'REMOVED'] },
    contractType: contract,
    ...(quartiere ? { quartiere: { equals: quartiere, mode: 'insensitive' as const } } : {}),
    ...(propertyType ? { propertyType: propertyType as Prisma.EnumPropertyTypeFilter } : {}),
    ...(condition ? { condition: condition as Prisma.EnumPropertyConditionFilter } : {}),
  };
}

/**
 * Riepilogo per zona: le zone con quotazione OMI in anagrafica, più le zone presenti negli immobili
 * (es. importati) senza riferimento OMI. Prezzo medio richiesto al mq per zona.
 */
export function buildZoneSummary(
  properties: { quartiere: string | null; municipio: string | null; pricePerSqm: number }[],
  locations: { id: string; name: string; municipio: string | null; omiMinSqm: number | null; omiMaxSqm: number | null; omiSemester: string | null }[]
): ZoneSummaryRow[] {
  const lc = (s: string | null | undefined) => (s || '').toLowerCase();
  const byZone = new Map<string, { sum: number; count: number; name: string; municipio: string | null }>();
  for (const p of properties) {
    if (!p.quartiere) continue;
    const cur = byZone.get(lc(p.quartiere)) ?? { sum: 0, count: 0, name: p.quartiere, municipio: p.municipio };
    cur.sum += p.pricePerSqm;
    cur.count++;
    byZone.set(lc(p.quartiere), cur);
  }
  const omiZones: ZoneSummaryRow[] = locations
    .filter((l) => l.omiMinSqm && l.omiMaxSqm)
    .map((l) => {
      const z = byZone.get(lc(l.name));
      return {
        id: l.id,
        name: l.name,
        municipio: l.municipio,
        activeCount: z?.count ?? 0,
        avgAskingSqm: z ? Math.round(z.sum / z.count) : null,
        omiMinSqm: l.omiMinSqm,
        omiMaxSqm: l.omiMaxSqm,
        omiSemester: l.omiSemester,
      };
    });
  const known = new Set(omiZones.map((z) => lc(z.name)));
  const extra: ZoneSummaryRow[] = [...byZone.entries()]
    .filter(([k]) => !known.has(k))
    .map(([k, z]) => ({
      id: `zona-${k}`,
      name: z.name,
      municipio: z.municipio,
      activeCount: z.count,
      avgAskingSqm: Math.round(z.sum / z.count),
      omiMinSqm: null,
      omiMaxSqm: null,
      omiSemester: null,
    }))
    .sort((a, b) => b.activeCount - a.activeCount);
  return [...omiZones, ...extra];
}

export async function loadZoneSummary(params: URLSearchParams): Promise<ZoneSummaryRow[]> {
  const [properties, locations] = await Promise.all([
    prisma.property.findMany({ where: marketWhere(params), select: { quartiere: true, municipio: true, pricePerSqm: true } }),
    prisma.location.findMany({ select: { id: true, name: true, municipio: true, omiMinSqm: true, omiMaxSqm: true, omiSemester: true } }),
  ]);
  return buildZoneSummary(properties, locations);
}
