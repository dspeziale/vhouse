import { prisma } from '@/lib/prisma';

/**
 * Indice di liquidità di una zona OMI (idea di Vito):
 *   compravendite dell'ultimo anno ÷ immobili in vendita oggi.
 * 50 in vendita e 5 venduti in un anno = 10%: zona poco liquida.
 * Si usa l'anno intero per non farsi ingannare da stagioni e momenti particolari.
 *
 * Accanto, la quota di annunci con un prezzo "realistico": €/m² non oltre il 10% sopra
 * il prezzo reale degli atti della zona. Se almeno metà degli annunci è realistica la zona si può lavorare;
 * se si vende poco e i prezzi sono fuori mercato, la zona non è illiquida: è lavorata male
 * (agenzie che assecondano richieste irrealizzabili dei proprietari).
 */
import type { LiquidityLevel, ZoneLiquidity } from './liquidity-labels';
export type { LiquidityLevel, ZoneLiquidity } from './liquidity-labels';
export { LIQUIDITY_LABEL } from './liquidity-labels';

const RESIDENTIAL = ['APPARTAMENTO', 'ATTICO', 'VILLA', 'VILLINO', 'LOFT'] as const;
const MIN_SOLD = 3;
const MIN_FOR_SALE = 5;
const REALISTIC_MARGIN = 1.1;

const median = (a: number[]) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
};

export function levelOf(indexPct: number | null, forSale: number, sold: number): LiquidityLevel {
  if (indexPct === null || forSale < MIN_FOR_SALE || sold < MIN_SOLD) return 'DATI_INSUFFICIENTI';
  if (indexPct >= 50) return 'LIQUIDA';
  if (indexPct >= 20) return 'MEDIA';
  return 'POCO_LIQUIDA';
}

function noteOf(level: LiquidityLevel, realisticPct: number | null): string {
  const realistic = realisticPct !== null && realisticPct >= 50;
  switch (level) {
    case 'LIQUIDA':
      return realistic ? 'Zona liquida con prezzi realistici: si vende, ci si può lavorare.' : 'Si vende molto, ma molti annunci sono sopra il prezzo reale: i prezzi giusti si vendono in fretta.';
    case 'MEDIA':
      return realistic ? 'Liquidità media con prezzi in linea: lavorabile.' : 'Liquidità media e molti prezzi alti: conta la trattativa sul prezzo.';
    case 'POCO_LIQUIDA':
      return realistic
        ? 'Si vende poco anche a prezzi in linea: zona davvero poco richiesta.'
        : 'Si vende poco e i prezzi sono fuori mercato: più che illiquida, è una zona lavorata male (richieste dei proprietari troppo alte).';
    default:
      return 'Pochi atti o pochi annunci in questa zona: indice non affidabile.';
  }
}

let cache: { at: number; data: Map<string, ZoneLiquidity> } | null = null;

/** Liquidità di tutte le zone OMI (immobili residenziali in vendita), ricalcolata al massimo ogni 15 minuti. */
export async function zoneLiquidity(): Promise<Map<string, ZoneLiquidity>> {
  if (cache && Date.now() - cache.at < 15 * 60 * 1000) return cache.data;
  const since = new Date(Date.now() - 365 * 86400000);
  const [listings, deeds] = await Promise.all([
    prisma.property.findMany({
      where: {
        contractType: 'VENDITA',
        isDemoData: false,
        status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] },
        propertyType: { in: [...RESIDENTIAL] },
        omiZone: { not: null },
        NOT: { title: { startsWith: '[ASTA]' } },
      },
      select: { omiZone: true, pricePerSqm: true },
    }),
    prisma.saleDeed.findMany({ where: { deedDate: { gte: since }, omiZone: { not: null } }, select: { omiZone: true, pricePerSqm: true } }),
  ]);
  const ppsByZone = new Map<string, number[]>();
  for (const l of listings) ppsByZone.set(l.omiZone!, [...(ppsByZone.get(l.omiZone!) || []), l.pricePerSqm]);
  const deedPps = new Map<string, number[]>();
  const sold = new Map<string, number>();
  for (const d of deeds) {
    sold.set(d.omiZone!, (sold.get(d.omiZone!) || 0) + 1);
    if (d.pricePerSqm && d.pricePerSqm > 200 && d.pricePerSqm < 30000) deedPps.set(d.omiZone!, [...(deedPps.get(d.omiZone!) || []), d.pricePerSqm]);
  }
  const zones = new Set([...ppsByZone.keys(), ...sold.keys()]);
  const out = new Map<string, ZoneLiquidity>();
  for (const zone of zones) {
    const pps = ppsByZone.get(zone) || [];
    const forSale = pps.length;
    const sold12m = sold.get(zone) || 0;
    const indexPct = forSale > 0 ? Math.round((sold12m / forSale) * 1000) / 10 : null;
    const medianDeedSqm = median(deedPps.get(zone) || []);
    const realisticPct = medianDeedSqm && forSale ? Math.round((pps.filter((v) => v <= medianDeedSqm * REALISTIC_MARGIN).length / forSale) * 100) : null;
    const level = levelOf(indexPct, forSale, sold12m);
    out.set(zone, { zone, forSale, sold12m, indexPct, medianDeedSqm, realisticPct, level, note: noteOf(level, realisticPct) });
  }
  cache = { at: Date.now(), data: out };
  return out;
}
