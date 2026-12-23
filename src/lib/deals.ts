import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { valueProperty, type Valuation } from './valuation';
import { isBareOwnership } from './bare-ownership';
import { advertiserKey, assessBait, buildBaitContext, type BaitContext, type BaitRisk } from './bait';
import { HOUSE_DEED } from '@/lib/deeds/kind';

/**
 * Pagina Affari: immobili in vendita con un prezzo sotto il loro valore, con uno score spiegato.
 *
 * Valore (due riferimenti):
 *  1. quotazione OMI della zona con la scaletta: dal minimo si sale verso il massimo per stato, box, esterni, esposizione, piano;
 *  2. prezzi chiesti dagli annunci simili della zona (€/mq medio).
 * Rotazione delle vendite: per zona e taglio (metri quadri) quante case sono in vendita, quante se ne compravendono
 * in un anno (numero di atti, non i prezzi) e in quanti mesi si assorbe l'offerta.
 * Score 0–100 = prezzo vs OMI (40) + prezzo vs annunci (20) + rotazione (20) + trattativa (20).
 */

export type DealVerdict = 'AFFARE' | 'BUON_PREZZO' | 'DA_VERIFICARE';
export type DealKind = 'MERCATO' | 'ASTA' | 'PREASTA';

export interface DealPart {
  key: 'omi' | 'annunci' | 'rotazione' | 'trattativa';
  label: string;
  points: number;
  max: number;
  /** spiegazione in una o più frasi */
  lines: string[];
}

export interface DealLadderStep {
  label: string;
  points: number;
}

export interface Deal {
  id: string;
  title: string;
  kind: DealKind;
  propertyType: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number;
  rooms: number | null;
  comune: string;
  quartiere: string | null;
  omiZone: string | null;
  image: string | null;
  url: string | null;
  phone: string | null;
  isPrivate: boolean;
  createdAt: string;
  daysOnMarket: number;
  /** sconto stimato sul valore (negativo = sotto il valore) */
  discountPct: number;
  value: number | null;
  saving: number | null;
  omiPct: number | null;
  listingsPct: number | null;
  /** scaletta OMI: gradini dal minimo verso il massimo */
  ladder: { zone: string; minSqm: number; maxSqm: number; position: number; estimateSqm: number; steps: DealLadderStep[] } | null;
  rotation: { segment: string; forSale: number; soldYear: number; monthsOfSupply: number | null; avgDays: number | null; avgDaysSample: number } | null;
  priceDropPct: number | null;
  /** rischio che sia uno specchietto per le allodole (annuncio fasullo o prezzo non reale) */
  bait: BaitRisk | null;
  /** chiave dell'inserzionista (pagina Inserzionisti), null per i privati */
  advertiser: { key: string; name: string | null } | null;
  verdict: DealVerdict;
  score: number;
  parts: DealPart[];
  summary: string;
  watch: string[];
}

const SELECT = {
  id: true,
  title: true,
  description: true,
  price: true,
  surfaceSqm: true,
  pricePerSqm: true,
  rooms: true,
  condition: true,
  floor: true,
  energyClass: true,
  propertyType: true,
  contractType: true,
  locationId: true,
  omiZone: true,
  omiZoneSource: true,
  comune: true,
  quartiere: true,
  latitude: true,
  longitude: true,
  isAddressVerified: true,
  images: true,
  advertiserType: true,
  advertiserPhone: true,
  otherPhones: true,
  daysOnMarket: true,
  createdAt: true,
  publishedAt: true,
  status: true,
  zoneDeviationPct: true,
  zoneAvgSqm: true,
  auctionBasePrice: true,
  auctionMinOffer: true,
  auctionRounds: true,
  auctionReductionPct: true,
  auctionDate: true,
  occupancy: true,
  features: true,
  location: { select: { omiMinSqm: true, omiMaxSqm: true, omiSemester: true, name: true } },
  priceHistory: { select: { price: true, recordedAt: true }, orderBy: { recordedAt: 'asc' as const } },
  listings: { select: { originalUrl: true, lastSeenAt: true, source: { select: { code: true } } }, take: 1, orderBy: { lastSeenAt: 'desc' as const } },
  address: true,
  advertiserName: true,
} satisfies Prisma.PropertySelect;

type Row = Prisma.PropertyGetPayload<{ select: typeof SELECT }>;

const eur = (n: number) =>
  n >= 1_000_000 ? `€${(n / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 2 })} mln` : `€${Math.round(n / 1000).toLocaleString('it-IT')}k`;
const sqm = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}/mq`;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n))}%`;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** quote parziali e diritti diversi dalla piena proprietà: il prezzo non è confrontabile */
const PARTIAL = /\bquota\s+(?:pari\s+)?(?:al|del|di)\s+(?:[1-9]\d?(?:[.,]\d+)?\s*%|\d+\s*\/\s*\d+)|\bdiritto\s+di\s+superficie\b|\bpropriet[aà]\s+superficiaria\b/i;
const OCCUPIED: Record<string, string> = { OCCUPATO_DEBITORE: 'dal debitore', OCCUPATO_TERZI: 'da terzi (contratto da verificare)', OCCUPATO: '' };

/* ------------------------------------------------------------------ */
/* Rotazione delle vendite: zona × taglio                              */
/* ------------------------------------------------------------------ */

const SIZE_BANDS: [number, number, string][] = [
  [0, 45, 'fino a 45 mq'],
  [45, 65, '45–65 mq'],
  [65, 90, '65–90 mq'],
  [90, 120, '90–120 mq'],
  [120, 160, '120–160 mq'],
  [160, Infinity, 'oltre 160 mq'],
];
const sizeBand = (mq: number | null | undefined) => {
  if (!mq || mq < 15) return -1;
  return SIZE_BANDS.findIndex(([lo, hi]) => mq >= lo && mq < hi);
};

interface Rotation {
  forSale: Map<string, number>;
  sold: Map<string, number>;
  days: Map<string, number[]>;
  zonesWithDeeds: Set<string>;
}

async function buildRotation(rows: Row[]): Promise<Rotation> {
  const forSale = new Map<string, number>();
  for (const p of rows) {
    const b = sizeBand(p.surfaceSqm);
    if (!p.omiZone || b < 0) continue;
    const k = `${p.omiZone}|${b}`;
    forSale.set(k, (forSale.get(k) || 0) + 1);
  }
  // compravendite degli ultimi 12 mesi per zona OMI e taglio (si contano gli atti, i prezzi non si usano)
  const since = new Date(Date.now() - 365 * 86400000);
  const deeds = await prisma.saleDeed.findMany({ where: { AND: [HOUSE_DEED, { deedDate: { gte: since }, omiZone: { not: null } }] }, select: { omiZone: true, surfaceSqm: true } });
  const sold = new Map<string, number>();
  const zonesWithDeeds = new Set<string>();
  for (const d of deeds) {
    zonesWithDeeds.add(d.omiZone!);
    const b = sizeBand(d.surfaceSqm);
    if (b < 0) continue;
    const k = `${d.omiZone}|${b}`;
    sold.set(k, (sold.get(k) || 0) + 1);
  }
  // tempo medio di vendita: annunci abbinati a un atto (dalla pubblicazione all'atto) e annunci usciti dal mercato
  const exited = await prisma.property.findMany({
    where: {
      contractType: 'VENDITA',
      omiZone: { not: null },
      OR: [{ soldAt: { not: null } }, { status: 'REMOVED', updatedAt: { gte: since } }],
    },
    select: { omiZone: true, surfaceSqm: true, publishedAt: true, soldAt: true, daysOnMarket: true },
  });
  const days = new Map<string, number[]>();
  for (const e of exited) {
    const b = sizeBand(e.surfaceSqm);
    if (b < 0) continue;
    const d = e.soldAt ? Math.round((+new Date(e.soldAt) - +new Date(e.publishedAt)) / 86400000) : e.daysOnMarket;
    if (!d || d < 1 || d > 1500) continue;
    const k = `${e.omiZone}|${b}`;
    days.set(k, [...(days.get(k) || []), d]);
  }
  return { forSale, sold, days, zonesWithDeeds };
}

/* ------------------------------------------------------------------ */
/* Valutazione di un immobile                                          */
/* ------------------------------------------------------------------ */

function evaluate(p: Row, v: Valuation | null, rot: Rotation, baitCtx: BaitContext): Deal | null {
  const title = p.title.replace(/^\[(PRE)?ASTA\]\s*/, '');
  const kind: DealKind = p.title.startsWith('[ASTA]') ? 'ASTA' : p.title.startsWith('[PREASTA]') ? 'PREASTA' : 'MERCATO';
  if (isBareOwnership(p.title, p.description) || PARTIAL.test(`${p.title}\n${p.description || ''}`)) return null;

  const omiPct = v?.omi ? v.omi.dealPct : null;
  const listingsPct = p.zoneDeviationPct != null && p.zoneAvgSqm ? Math.round(p.zoneDeviationPct * 10) / 10 : null;
  if (omiPct === null && listingsPct === null) return null;

  // sconto: OMI pesa di più (è la quotazione ufficiale con la scaletta), gli annunci confermano
  const refs = [omiPct !== null ? { pct: omiPct, w: v?.omi?.zone?.code ? 0.6 : 0.4 } : null, listingsPct !== null ? { pct: listingsPct, w: 0.4 } : null].filter(Boolean) as { pct: number; w: number }[];
  const discount = Math.round((refs.reduce((s, r) => s + r.pct * r.w, 0) / refs.reduce((s, r) => s + r.w, 0)) * 10) / 10;
  if (discount > (kind === 'MERCATO' ? -8 : -12)) return null;
  if (discount < (kind === 'MERCATO' ? -60 : -75)) return null;
  const suspicious = kind === 'MERCATO' ? discount < -40 : discount < -65;
  const disagree = omiPct !== null && listingsPct !== null && ((omiPct <= -10 && listingsPct >= 5) || (listingsPct <= -10 && omiPct >= 5));

  const valueOmi = v?.omi?.estimate ?? null;
  const valueListings = listingsPct !== null && p.zoneAvgSqm ? Math.round((p.zoneAvgSqm * p.surfaceSqm) / 1000) * 1000 : null;
  const value = valueOmi ?? valueListings;
  const saving = value ? Math.max(0, value - p.price) : null;
  const watch: string[] = [];
  const parts: DealPart[] = [];

  // 1. prezzo vs OMI con la scaletta (40)
  let ladder: Deal['ladder'] = null;
  if (v?.omi) {
    const o = v.omi;
    const zone = o.zone?.code ? `zona ${o.zone.code}${o.zone.name ? ` (${o.zone.name.toLowerCase().replace(/(^|[\s(])\S/g, (c) => c.toUpperCase())})` : ''}` : o.zone?.name || 'zona';
    ladder = { zone, minSqm: o.minSqm, maxSqm: o.maxSqm, position: o.position, estimateSqm: o.estimateSqm, steps: o.factors.map((f) => ({ label: f.label, points: f.delta })) };
    const pts = Math.round(clamp((-o.dealPct - 5) / 20, 0, 1) * 40);
    parts.push({
      key: 'omi',
      label: 'Prezzo rispetto all’OMI',
      points: pts,
      max: 40,
      lines: [
        `Quotazione OMI ${zone}: da ${sqm(o.minSqm)} a ${sqm(o.maxSqm)}. Con le sue caratteristiche sta a ${o.position}/100 della scaletta, cioè ${sqm(o.estimateSqm)}: ${eur(o.estimate)} per ${p.surfaceSqm} mq.`,
        `Il prezzo (${eur(p.price)}) è ${signed(o.dealPct)} rispetto a questo valore.`,
      ],
    });
    if (!o.zone?.code) watch.push('Quotazione OMI media del comune (posizione esatta non nota): stima indicativa.');
  }

  // 2. prezzo vs annunci simili (20)
  if (listingsPct !== null && p.zoneAvgSqm) {
    const pts = Math.round(clamp((-listingsPct - 5) / 20, 0, 1) * 20);
    parts.push({
      key: 'annunci',
      label: 'Prezzo rispetto agli annunci simili',
      points: pts,
      max: 20,
      lines: [`Gli annunci simili della zona chiedono in media ${sqm(p.zoneAvgSqm)}, questo ${sqm(p.pricePerSqm)} (${signed(listingsPct)}).`],
    });
  }

  // 3. rotazione delle vendite (20)
  let rotation: Deal['rotation'] = null;
  const band = sizeBand(p.surfaceSqm);
  if (p.omiZone && band >= 0) {
    const key = `${p.omiZone}|${band}`;
    const forSale = rot.forSale.get(key) || 0;
    const soldYear = rot.sold.get(key) || 0;
    const dd = rot.days.get(key) || [];
    const avgDays = dd.length >= 3 ? Math.round(dd.reduce((s, x) => s + x, 0) / dd.length) : null;
    const hasDeeds = rot.zonesWithDeeds.has(p.omiZone);
    const monthsOfSupply = hasDeeds && soldYear > 0 ? Math.round((forSale / (soldYear / 12)) * 10) / 10 : null;
    const segment = `zona ${p.omiZone}, ${SIZE_BANDS[band][2]}`;
    rotation = { segment, forSale, soldYear, monthsOfSupply, avgDays, avgDaysSample: dd.length };
    let pts = 8;
    const lines: string[] = [];
    if (monthsOfSupply !== null) {
      pts = monthsOfSupply <= 3 ? 20 : monthsOfSupply <= 6 ? 15 : monthsOfSupply <= 9 ? 10 : monthsOfSupply <= 12 ? 6 : 2;
      const speed = monthsOfSupply <= 3 ? 'mercato veloce' : monthsOfSupply <= 6 ? 'mercato vivace' : monthsOfSupply <= 9 ? 'mercato normale' : monthsOfSupply <= 12 ? 'mercato lento' : 'mercato fermo';
      lines.push(
        `Nella ${segment}: ${forSale} in vendita e ${soldYear} compravendute negli ultimi 12 mesi (${(soldYear / 12).toLocaleString('it-IT', { maximumFractionDigits: 1 })} al mese). L’offerta si assorbe in circa ${monthsOfSupply.toLocaleString('it-IT')} mesi: ${speed}.`
      );
    } else if (hasDeeds) {
      pts = 3;
      lines.push(`Nella ${segment}: ${forSale} in vendita e nessuna compravendita negli ultimi 12 mesi per questo taglio: domanda debole.`);
    } else {
      lines.push(`Nella ${segment}: ${forSale} in vendita. Mancano le compravendite della zona per calcolare la rotazione.`);
    }
    lines.push(avgDays !== null ? `Tempo medio di vendita: ${avgDays} giorni (${dd.length} immobili usciti dal mercato).` : 'Tempo medio di vendita: dati ancora insufficienti.');
    parts.push({ key: 'rotazione', label: 'Rotazione delle vendite', points: pts, max: 20, lines });
  } else {
    parts.push({ key: 'rotazione', label: 'Rotazione delle vendite', points: 8, max: 20, lines: ['Zona OMI non nota: rotazione non calcolabile.'] });
  }

  // 4. trattativa (20)
  const prices = p.priceHistory.map((h) => h.price).filter((x) => x > 0);
  const maxPrice = Math.max(p.price, ...prices);
  const dropPct = maxPrice > p.price ? Math.round(((p.price - maxPrice) / maxPrice) * 1000) / 10 : null;
  const isPrivate = p.advertiserType === 'PRIVATO';
  const ageH = (Date.now() - new Date(p.createdAt).getTime()) / 3600_000;
  const neg: string[] = [];
  let negPts = 0;
  if (dropPct !== null && dropPct <= -3) {
    negPts += dropPct <= -10 ? 8 : 5;
    neg.push(`Prezzo già sceso del ${Math.abs(Math.round(dropPct))}% (era ${eur(maxPrice)}): venditore motivato.`);
  }
  // l'età conta come trattativa solo se il prezzo non è già "troppo bello": altrimenti è un segnale di specchietto
  if (kind === 'MERCATO' && p.daysOnMarket >= 120 && discount > -20) {
    negPts += 4;
    neg.push(`Online da ${p.daysOnMarket} giorni: margine di trattativa.`);
  }
  if (isPrivate) {
    negPts += 4;
    neg.push('Vende un privato: trattativa diretta con il proprietario.');
  }
  if (kind === 'ASTA') {
    const base = p.auctionBasePrice || p.price;
    const rounds = p.auctionRounds || 0;
    const red = p.auctionReductionPct ? Math.round(p.auctionReductionPct) : 0;
    negPts += rounds >= 2 ? 6 : rounds === 1 ? 4 : 2;
    let line = `Asta con prezzo base ${eur(base)}`;
    if (rounds) line += `, già andata deserta ${rounds} ${rounds === 1 ? 'volta' : 'volte'}`;
    if (red) line += ` (−${red}% dal primo prezzo)`;
    if (p.auctionMinOffer && value) line += `; con l’offerta minima di ${eur(p.auctionMinOffer)} lo sconto arriva al ${signed(((p.auctionMinOffer - value) / value) * 100)}`;
    neg.push(`${line}.`);
    if (p.auctionDate && new Date(p.auctionDate).getTime() > Date.now()) neg.push(`Data dell’asta: ${new Date(p.auctionDate).toLocaleDateString('it-IT')}.`);
    if (p.occupancy === 'LIBERO') {
      negPts += 2;
      neg.push('Immobile libero.');
    }
    watch.push('All’asta si aggiungono spese e imposte, e il prezzo può salire con i rilanci: leggi perizia e avviso di vendita.');
  }
  if (kind === 'PREASTA') {
    negPts += 4;
    neg.push('Preasta: il proprietario (o la banca) vuole chiudere prima dell’asta, spesso a saldo e stralcio.');
    watch.push('In preasta serve l’accordo del creditore: verifica lo stato della procedura.');
  }
  if (ageH < 72) {
    negPts += 2;
    neg.push(`Trovato da vHouse ${ageH < 24 ? 'nelle ultime 24 ore' : `${Math.round(ageH / 24)} giorni fa`}: chi chiama per primo ha un vantaggio.`);
  }
  if (!neg.length) neg.push('Nessun segnale particolare di trattativa.');
  parts.push({ key: 'trattativa', label: 'Margine di trattativa', points: Math.min(20, negPts), max: 20, lines: neg });

  // cosa verificare
  if (p.occupancy && OCCUPIED[p.occupancy] !== undefined) watch.push(`Occupato ${OCCUPIED[p.occupancy]}: tempi e costi di liberazione da valutare.`.replace('  ', ' '));
  if (p.condition === 'DA_RISTRUTTURARE') watch.push(`Da ristrutturare: lavori indicativi ${eur(p.surfaceSqm * 700)}–${eur(p.surfaceSqm * 1100)}.`);
  if (kind === 'MERCATO' && !suspicious && discount < -30) watch.push('Sconto oltre il 30%: prima di proporlo controlla superficie, piano e stato nelle foto, e che non ci siano vincoli (usufrutto, occupazione, abusi).');
  if (suspicious) watch.push('Sconto molto alto: controlla che prezzo e superficie dell’annuncio siano giusti (a volte è un errore, o un immobile particolare).');
  if (disagree) watch.push(`OMI (${signed(omiPct!)}) e annunci simili (${signed(listingsPct!)}) non sono d’accordo sul valore.`);
  if (refs.length === 1) watch.push('Un solo riferimento di valore disponibile: verifica con un sopralluogo.');
  if (!p.omiZone && !p.isAddressVerified) watch.push('Indirizzo non verificato: la zona esatta potrebbe essere diversa da quella stimata.');

  // specchietto per le allodole?
  const bait = assessBait(p, baitCtx, discount);

  // score e giudizio
  let score = parts.reduce((s, x) => s + x.points, 0);
  if (bait?.level === 'ALTO') score -= 25;
  else if (bait?.level === 'MEDIO') score -= 10;
  if (suspicious) score -= 15;
  if (disagree) score -= 5;
  if (p.occupancy && p.occupancy.startsWith('OCCUPATO')) score -= 8;
  score = clamp(Math.round(score), 0, 100);

  const agree = refs.filter((r) => r.pct <= -10).length;
  let verdict: DealVerdict = score >= 55 && discount <= -15 && (agree >= 2 || (omiPct !== null && omiPct <= -15)) ? 'AFFARE' : 'BUON_PREZZO';
  if (suspicious || disagree || refs.length === 1 || bait?.level === 'ALTO') verdict = 'DA_VERIFICARE';

  const rotTxt =
    rotation?.monthsOfSupply != null
      ? rotation.monthsOfSupply <= 6
        ? ' e in zona questo taglio si vende in fretta'
        : rotation.monthsOfSupply > 12
          ? ', ma in zona questo taglio si vende lentamente'
          : ''
      : '';
  const summary =
    bait?.level === 'ALTO'
      ? `Attenzione, potrebbe essere uno specchietto per le allodole: sembra un affare (${signed(discount)}) ma ${bait.reasons[0].charAt(0).toLowerCase()}${bait.reasons[0].slice(1, -1)}. Chiama e verifica che esista davvero prima di proporlo. Score ${score}/100.`
      : verdict === 'AFFARE'
      ? `Secondo me è un affare: costa il ${Math.abs(Math.round(discount))}% meno del suo valore${saving ? ` (circa ${eur(saving)})` : ''}${rotTxt}. Score ${score}/100.`
      : verdict === 'BUON_PREZZO'
        ? `Buon prezzo: circa il ${Math.abs(Math.round(discount))}% sotto il valore${saving ? ` (${eur(saving)})` : ''}${rotTxt}. Score ${score}/100.`
        : `Potrebbe essere un affare (${signed(discount)}), ma ${
            suspicious ? 'lo sconto è così alto che va controllato l’annuncio' : disagree ? 'OMI e annunci simili non sono d’accordo' : 'c’è un solo riferimento di valore'
          }: verificalo prima di proporlo. Score ${score}/100.`;

  return {
    id: p.id,
    title,
    kind,
    propertyType: p.propertyType,
    price: p.price,
    surfaceSqm: p.surfaceSqm,
    pricePerSqm: p.pricePerSqm,
    rooms: p.rooms,
    comune: p.comune,
    quartiere: p.quartiere,
    omiZone: p.omiZone,
    image: p.images?.[0] || null,
    url: p.listings[0]?.originalUrl || null,
    phone: p.advertiserPhone || p.otherPhones?.split(/[,;|]/)[0]?.trim() || null,
    isPrivate,
    createdAt: new Date(p.createdAt).toISOString(),
    daysOnMarket: p.daysOnMarket,
    discountPct: discount,
    value,
    saving,
    omiPct,
    listingsPct,
    ladder,
    rotation,
    priceDropPct: dropPct,
    bait,
    advertiser: (() => {
      const k = isPrivate ? null : advertiserKey(p);
      return k ? { key: k, name: p.advertiserName || null } : null;
    })(),
    verdict,
    score,
    parts,
    summary,
    watch,
  };
}

let cache: { at: number; deals: Deal[] } | null = null;
let computing: Promise<Deal[]> | null = null;

/** Tutti gli affari (ricalcolati al massimo ogni 15 minuti: servono le valutazioni di tutti gli immobili in vendita). */
export async function allDeals(force = false): Promise<{ deals: Deal[]; computedAt: number }> {
  if (!force && cache && Date.now() - cache.at < 15 * 60_000) return { deals: cache.deals, computedAt: cache.at };
  if (!computing) {
    computing = (async () => {
      const rows = await prisma.property.findMany({
        where: {
          contractType: 'VENDITA',
          status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] },
          soldAt: null,
          isDemoData: false,
          surfaceSqm: { gte: 25 },
          price: { gte: 15000 },
        },
        select: SELECT,
      });
      const rot = await buildRotation(rows);
      const baitCtx = buildBaitContext(rows);
      const out: Deal[] = [];
      for (const p of rows) {
        // i prezzi degli atti non entrano negli Affari: serve solo la quotazione OMI
        const v = await valueProperty(p, { skipDeeds: true }).catch(() => null);
        const d = evaluate(p, v, rot, baitCtx);
        if (d) out.push(d);
      }
      out.sort((a, b) => b.score - a.score || a.discountPct - b.discountPct);
      cache = { at: Date.now(), deals: out };
      return out;
    })().finally(() => (computing = null));
  }
  const deals = await computing;
  return { deals, computedAt: cache?.at ?? Date.now() };
}
