import { prisma } from '@/lib/prisma';
import { HOUSE_ONLY_DEED } from '@/lib/deeds/kind';

/**
 * "Quotazioni da annunci": l'equivalente di una quotazione OMI calcolato dai prezzi richiesti negli annunci che vHouse conosce.
 * Serve soprattutto dove l'OMI manca (zone senza quotazione, comuni senza dati) e come terzo riferimento accanto a OMI e atti.
 *
 * Per ogni zona OMI di Roma (e per ogni comune fuori Roma): annunci residenziali in vendita, non aste.
 *   - richiesta mediana €/m² e forchetta 25°–75° percentile;
 *   - "realistico": la richiesta corretta per lo sconto medio tra richiesta e prezzo degli atti, misurato
 *     nelle zone di Roma dove ci sono sia molti annunci sia molti atti (di solito i prezzi richiesti sono più alti del 10-15%).
 * Servono almeno 5 annunci; sotto i 10 la quotazione è segnata come poco affidabile.
 */
export interface AskingQuote {
  key: string;
  count: number;
  medianSqm: number;
  p25Sqm: number;
  p75Sqm: number;
  /** richiesta × sconto medio richiesta→atti: quanto ci si può aspettare di pagare davvero */
  realSqm: number;
  minSqm: number;
  maxSqm: number;
  reliable: boolean;
}

export interface AskingQuotes {
  byZone: Map<string, AskingQuote>;
  byComune: Map<string, AskingQuote>;
  /** prezzo atti ÷ prezzo richiesto (es. 0.88 = si paga il 12% in meno di quanto si chiede) */
  ratio: number;
  ratioZones: number;
}

const RESIDENTIAL = ['APPARTAMENTO', 'ATTICO', 'VILLA', 'VILLINO', 'LOFT'] as const;
const MIN_COUNT = 5;
const DEFAULT_RATIO = 0.88;

const quantile = (sorted: number[], q: number) => {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};

let cache: { at: number; data: AskingQuotes } | null = null;

export async function askingQuotes(): Promise<AskingQuotes> {
  if (cache && Date.now() - cache.at < 30 * 60 * 1000) return cache.data;
  const since = new Date(Date.now() - 24 * 31 * 86400000);
  const [listings, deeds] = await Promise.all([
    prisma.property.findMany({
      where: {
        contractType: 'VENDITA',
        isDemoData: false,
        status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] },
        propertyType: { in: [...RESIDENTIAL] },
        pricePerSqm: { gt: 300, lt: 30000 },
        NOT: { title: { startsWith: '[ASTA]' } },
      },
      select: { omiZone: true, comune: true, pricePerSqm: true },
    }),
    prisma.saleDeed.findMany({ where: { AND: [HOUSE_ONLY_DEED, { deedDate: { gte: since }, omiZone: { not: null }, pricePerSqm: { gt: 200, lt: 30000 } }] }, select: { omiZone: true, pricePerSqm: true } }),
  ]);

  const zoneVals = new Map<string, number[]>();
  const comuneVals = new Map<string, number[]>();
  for (const l of listings) {
    if (l.comune === 'Roma' && l.omiZone) (zoneVals.get(l.omiZone) || zoneVals.set(l.omiZone, []).get(l.omiZone)!).push(l.pricePerSqm);
    if (l.comune) (comuneVals.get(l.comune) || comuneVals.set(l.comune, []).get(l.comune)!).push(l.pricePerSqm);
  }
  const deedVals = new Map<string, number[]>();
  for (const d of deeds) (deedVals.get(d.omiZone!) || deedVals.set(d.omiZone!, []).get(d.omiZone!)!).push(d.pricePerSqm!);

  // sconto medio richiesta → atti, dalle zone con dati abbondanti da entrambe le parti
  const ratios: number[] = [];
  for (const [zone, vals] of zoneVals) {
    const dv = deedVals.get(zone);
    if (vals.length < 10 || !dv || dv.length < 10) continue;
    const a = quantile([...vals].sort((x, y) => x - y), 0.5);
    const s = quantile([...dv].sort((x, y) => x - y), 0.5);
    if (a > 0) ratios.push(s / a);
  }
  const ratio = ratios.length >= 3 ? Math.min(1, Math.max(0.7, quantile(ratios.sort((x, y) => x - y), 0.5))) : DEFAULT_RATIO;

  const build = (key: string, vals: number[]): AskingQuote | null => {
    if (vals.length < MIN_COUNT) return null;
    const s = [...vals].sort((x, y) => x - y);
    const med = quantile(s, 0.5);
    const p25 = quantile(s, 0.25);
    const p75 = quantile(s, 0.75);
    return {
      key,
      count: s.length,
      medianSqm: Math.round(med),
      p25Sqm: Math.round(p25),
      p75Sqm: Math.round(p75),
      realSqm: Math.round(med * ratio),
      minSqm: Math.round(p25 * ratio),
      maxSqm: Math.round(p75 * ratio),
      reliable: s.length >= 10,
    };
  };
  const byZone = new Map<string, AskingQuote>();
  for (const [k, v] of zoneVals) {
    const q = build(k, v);
    if (q) byZone.set(k, q);
  }
  const byComune = new Map<string, AskingQuote>();
  for (const [k, v] of comuneVals) {
    const q = build(k, v);
    if (q) byComune.set(k, q);
  }
  const data = { byZone, byComune, ratio: Math.round(ratio * 1000) / 1000, ratioZones: ratios.length };
  cache = { at: Date.now(), data };
  return data;
}

/** Quotazione da annunci per un immobile: zona OMI (Roma) o comune (fuori Roma). */
export async function askingQuoteFor(p: { omiZone?: string | null; comune?: string | null }): Promise<{ quote: AskingQuote; scope: string; ratio: number } | null> {
  const q = await askingQuotes();
  if ((p.comune ?? 'Roma') === 'Roma') {
    const z = p.omiZone ? q.byZone.get(p.omiZone) : undefined;
    return z ? { quote: z, scope: `zona OMI ${p.omiZone}`, ratio: q.ratio } : null;
  }
  const c = p.comune ? q.byComune.get(p.comune) : undefined;
  return c ? { quote: c, scope: `comune di ${p.comune}`, ratio: q.ratio } : null;
}
