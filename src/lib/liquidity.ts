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
import type { LiquidityLevel, RotationLevel, ZoneLiquidity, ZoneRotation } from './liquidity-labels';
import { HOUSE_DEED } from '@/lib/deeds/kind';
export type { LiquidityLevel, ZoneLiquidity } from './liquidity-labels';
export { LIQUIDITY_LABEL, ROTATION_LABEL } from './liquidity-labels';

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

/**
 * Rotazione (richiesta del 07/12/2026: "le zone dove si vendono di più gli immobili"):
 * metà del punteggio dalla posizione della zona per numero di compravendite dell'ultimo anno,
 * metà dalla velocità con cui gli annunci escono dal mercato (quota annua dello stock). Senza dati sugli annunci conta solo il volume.
 */
function rankRotation(zones: Map<string, ZoneLiquidity>) {
  const list = [...zones.values()];
  const bySales = list.filter((z) => z.sold12m >= MIN_SOLD).sort((a, b) => b.sold12m - a.sold12m);
  bySales.forEach((z, i) => {
    z.rotation.salesRank = i + 1;
    z.rotation.zonesRanked = bySales.length;
  });
  const pctl = (sorted: number[], v: number) => (sorted.length <= 1 ? 50 : (sorted.filter((x) => x < v).length / (sorted.length - 1)) * 100);
  const sales = bySales.map((z) => z.sold12m).sort((a, b) => a - b);
  const turn = list.map((z) => z.rotation.turnoverPct).filter((x): x is number => x !== null).sort((a, b) => a - b);
  for (const z of list) {
    if (z.sold12m < MIN_SOLD) continue;
    const s = pctl(sales, z.sold12m);
    const t = z.rotation.turnoverPct !== null && turn.length >= 5 ? pctl(turn, z.rotation.turnoverPct) : null;
    const score = Math.round(t === null ? s : (s + t) / 2);
    const level: RotationLevel = score >= 66 ? 'ALTA' : score >= 33 ? 'MEDIA' : 'BASSA';
    z.rotation.score = score;
    z.rotation.level = level;
  }
}

let cache: { at: number; data: Map<string, ZoneLiquidity> } | null = null;

/** Liquidità di tutte le zone OMI (immobili residenziali in vendita), ricalcolata al massimo ogni 15 minuti. */
export async function zoneLiquidity(): Promise<Map<string, ZoneLiquidity>> {
  if (cache && Date.now() - cache.at < 15 * 60 * 1000) return cache.data;
  const since = new Date(Date.now() - 365 * 86400000);
  const exitSince = new Date(Date.now() - 180 * 86400000);
  const residential = { contractType: 'VENDITA' as const, isDemoData: false, propertyType: { in: [...RESIDENTIAL] }, omiZone: { not: null }, NOT: { title: { startsWith: '[ASTA]' } } };
  const [listings, deeds, exitedRows, first] = await Promise.all([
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
    // solo atti con un'abitazione (categoria A): box e cantine venduti da soli non sono compravendite di case
    prisma.saleDeed.findMany({ where: { AND: [HOUSE_DEED, { deedDate: { gte: since }, omiZone: { not: null } }] }, select: { omiZone: true, pricePerSqm: true, notes: true } }),
    // annunci usciti dal mercato (venduti o ritirati) negli ultimi 180 giorni
    prisma.property.findMany({ where: { ...residential, status: 'REMOVED', removedAt: { gte: exitSince } }, select: { omiZone: true, createdAt: true, publishedAt: true, removedAt: true } }),
    prisma.property.findFirst({ where: { isDemoData: false }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
  ]);
  // finestra osservata: 180 giorni, o meno se vHouse raccoglie annunci da meno tempo
  const windowDays = Math.max(30, Math.min(180, first ? (Date.now() - first.createdAt.getTime()) / 86400000 : 180));
  const exitedByZone = new Map<string, number[]>();
  for (const e of exitedRows) {
    // inizio: la prima data nota tra pubblicazione e arrivo in vHouse (i ritirati importati arrivano dopo il ritiro)
    const start = Math.min(e.createdAt.getTime(), e.publishedAt.getTime());
    const days = Math.max(0, Math.round((e.removedAt!.getTime() - start) / 86400000));
    (exitedByZone.get(e.omiZone!) || exitedByZone.set(e.omiZone!, []).get(e.omiZone!)!).push(days);
  }
  const ppsByZone = new Map<string, number[]>();
  for (const l of listings) ppsByZone.set(l.omiZone!, [...(ppsByZone.get(l.omiZone!) || []), l.pricePerSqm]);
  const deedPps = new Map<string, number[]>();
  // €/m² venduto: dagli atti di sola casa (se c'è anche il box il prezzo lo comprende); con meno di 5 atti così, da tutti
  const deedPpsAll = new Map<string, number[]>();
  const sold = new Map<string, number>();
  for (const d of deeds) {
    sold.set(d.omiZone!, (sold.get(d.omiZone!) || 0) + 1);
    if (!d.pricePerSqm || d.pricePerSqm <= 200 || d.pricePerSqm >= 30000) continue;
    (deedPpsAll.get(d.omiZone!) || deedPpsAll.set(d.omiZone!, []).get(d.omiZone!)!).push(d.pricePerSqm);
    if (!d.notes?.includes('PER C')) (deedPps.get(d.omiZone!) || deedPps.set(d.omiZone!, []).get(d.omiZone!)!).push(d.pricePerSqm);
  }
  for (const [z, all] of deedPpsAll) if ((deedPps.get(z)?.length || 0) < 5) deedPps.set(z, all);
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
    const ex = exitedByZone.get(zone) || [];
    // stock medio nella finestra ≈ in vendita oggi + metà degli usciti
    const stock = forSale + ex.length / 2;
    const turnoverPct = stock >= MIN_FOR_SALE && ex.length >= 3 ? Math.round((ex.length / stock) * (365 / windowDays) * 100) : null;
    const rotation: ZoneRotation = { score: null, level: 'DATI_INSUFFICIENTI', salesRank: null, zonesRanked: 0, exited: ex.length, turnoverPct, medianDaysToExit: median(ex) };
    out.set(zone, { zone, forSale, sold12m, indexPct, medianDeedSqm, realisticPct, level, note: noteOf(level, realisticPct), rotation });
  }
  rankRotation(out);
  cache = { at: Date.now(), data: out };
  return out;
}
