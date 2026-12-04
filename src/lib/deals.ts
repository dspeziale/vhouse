import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { valueProperty, type Valuation } from './valuation';
import { isBareOwnership } from './bare-ownership';

/**
 * Pagina Affari: immobili in vendita con un prezzo sotto il loro valore, con la spiegazione del perché.
 *
 * Il valore si stima con tre riferimenti indipendenti:
 *  1. prezzi reali: mediana €/mq delle compravendite (atti) della stessa zona OMI, ultimi 24 mesi;
 *  2. quotazione OMI della zona, spostata nella forchetta secondo le caratteristiche (stato, piano, esterni…);
 *  3. prezzi richiesti: €/mq medio degli annunci simili della zona.
 * Lo sconto è la media pesata degli scostamenti. È un "affare" quando lo sconto è forte e almeno due riferimenti concordano.
 * Ribassi, permanenza online, privato, novità e dati d'asta spostano il punteggio e finiscono nella spiegazione.
 */

export type DealVerdict = 'AFFARE' | 'BUON_PREZZO' | 'DA_VERIFICARE';
export type DealKind = 'MERCATO' | 'ASTA' | 'PREASTA';

export interface DealReference {
  key: 'atti' | 'omi' | 'annunci';
  label: string;
  pct: number;
  value: number | null;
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
  references: DealReference[];
  priceDropPct: number | null;
  verdict: DealVerdict;
  confidence: 'ALTA' | 'MEDIA' | 'BASSA';
  score: number;
  summary: string;
  why: string[];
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
  listings: { select: { originalUrl: true }, take: 1, orderBy: { lastSeenAt: 'desc' as const } },
} satisfies Prisma.PropertySelect;

type Row = Prisma.PropertyGetPayload<{ select: typeof SELECT }>;

const eur = (n: number) =>
  n >= 1_000_000 ? `€${(n / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 2 })} mln` : `€${Math.round(n / 1000).toLocaleString('it-IT')}k`;
const sqm = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}/mq`;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n))}%`;

/** quote parziali e diritti diversi dalla piena proprietà: il prezzo non è confrontabile */
const PARTIAL = /\bquota\s+(?:pari\s+)?(?:al|del|di)\s+(?:[1-9]\d?(?:[.,]\d+)?\s*%|\d+\s*\/\s*\d+)|\bdiritto\s+di\s+superficie\b|\bpropriet[aà]\s+superficiaria\b/i;

const OCCUPIED: Record<string, string> = { OCCUPATO_DEBITORE: 'dal debitore', OCCUPATO_TERZI: 'da terzi (contratto da verificare)', OCCUPATO: '' };

function evaluate(p: Row, v: Valuation | null): Deal | null {
  const title = p.title.replace(/^\[(PRE)?ASTA\]\s*/, '');
  const kind: DealKind = p.title.startsWith('[ASTA]') ? 'ASTA' : p.title.startsWith('[PREASTA]') ? 'PREASTA' : 'MERCATO';
  const text = `${p.title}\n${p.description || ''}`;
  if (isBareOwnership(p.title, p.description) || PARTIAL.test(text)) return null;

  // riferimenti di valore
  const refs: (DealReference & { w: number })[] = [];
  const why: string[] = [];
  const watch: string[] = [];
  if (v?.sold && v.sold.count >= 5) {
    refs.push({ key: 'atti', label: `Prezzi reali (${v.sold.count} atti)`, pct: v.sold.dealPct, value: v.sold.estimate, w: v.sold.count >= 15 ? 0.45 : 0.35 });
  }
  if (v?.omi) {
    const comuneLevel = !v.omi.zone?.code;
    refs.push({ key: 'omi', label: `Quotazione OMI${v.omi.zone?.code ? ` ${v.omi.zone.code}` : ''}`, pct: v.omi.dealPct, value: v.omi.estimate, w: comuneLevel ? 0.2 : 0.35 });
  }
  if (p.zoneDeviationPct != null && p.zoneAvgSqm) {
    refs.push({ key: 'annunci', label: 'Annunci simili in zona', pct: Math.round(p.zoneDeviationPct * 10) / 10, value: Math.round((p.zoneAvgSqm * p.surfaceSqm) / 1000) * 1000, w: 0.25 });
  }
  if (!refs.length) return null;

  const wsum = refs.reduce((s, r) => s + r.w, 0);
  const discount = Math.round((refs.reduce((s, r) => s + r.pct * r.w, 0) / wsum) * 10) / 10;
  const valueRefs = refs.filter((r) => r.value);
  const value = valueRefs.length ? Math.round(valueRefs.reduce((s, r) => s + (r.value as number) * r.w, 0) / valueRefs.reduce((s, r) => s + r.w, 0) / 1000) * 1000 : null;
  const agree = refs.filter((r) => r.pct <= -10).length;
  const contra = refs.filter((r) => r.pct >= 5);

  // soglie: aste fino a −70% (il prezzo base è già ribassato), mercato oltre −55% è quasi sempre un errore dell'annuncio
  const minDiscount = kind === 'MERCATO' ? -8 : -12;
  if (discount > minDiscount) return null;
  if (discount < (kind === 'MERCATO' ? -60 : -75)) return null;
  // sul mercato libero oltre −40% di solito c'è un errore (superficie, prezzo) o qualcosa che l'annuncio non dice
  const suspicious = kind === 'MERCATO' ? discount < -40 : discount < -65;
  const veryStrong = kind === 'MERCATO' && !suspicious && discount < -30;

  // perché: un riferimento alla volta, con i numeri
  if (v?.sold && v.sold.count >= 5) {
    const s = v.sold;
    if (s.dealPct <= -5)
      why.push(`Prezzi reali: ${s.count} compravendite (${s.scope || 'zona'}) negli ultimi ${s.months} mesi hanno una mediana di ${sqm(s.medianSqm)}. Per ${p.surfaceSqm} mq fanno ${eur(s.estimate)}, qui ne chiedono ${eur(p.price)} (${signed(s.dealPct)}).`);
    else watch.push(`Rispetto alle compravendite reali (${s.scope || 'zona'}, mediana ${sqm(s.medianSqm)}) il prezzo è ${signed(s.dealPct)}: lo sconto viene dagli altri riferimenti.`);
  }
  if (v?.omi) {
    const o = v.omi;
    const f = [...o.factors].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 3).map((x) => x.label.toLowerCase());
    const zone = o.zone?.code ? `zona ${o.zone.code}${o.zone.name ? ` (${o.zone.name})` : ''}` : o.zone?.name || 'zona';
    if (o.dealPct <= -5)
      why.push(`Quotazione OMI ${zone}: ${sqm(o.minSqm)}–${sqm(o.maxSqm)}. Con le sue caratteristiche (${f.length ? f.join(', ') : 'nella media'}) vale circa ${sqm(o.estimateSqm)}, cioè ${eur(o.estimate)}: il prezzo è ${signed(o.dealPct)}.`);
    else watch.push(`Per la quotazione OMI (${zone}) il prezzo è ${signed(o.dealPct)} sul valore: non è un riferimento a favore.`);
    if (!o.zone?.code) watch.push(`Quotazione OMI media del comune (posizione esatta non nota): stima indicativa.`);
  }
  if (p.zoneDeviationPct != null && p.zoneAvgSqm) {
    if (p.zoneDeviationPct <= -5) why.push(`Gli annunci simili in zona chiedono in media ${sqm(p.zoneAvgSqm)}, questo ${sqm(p.pricePerSqm)} (${signed(p.zoneDeviationPct)}).`);
  }

  // segnali di trattativa
  const prices = p.priceHistory.map((h) => h.price).filter((x) => x > 0);
  const maxPrice = Math.max(p.price, ...prices);
  const dropPct = maxPrice > p.price ? Math.round(((p.price - maxPrice) / maxPrice) * 1000) / 10 : null;
  if (dropPct !== null && dropPct <= -3) {
    why.push(`Il prezzo è già sceso del ${Math.abs(Math.round(dropPct))}% (era ${eur(maxPrice)})${p.daysOnMarket >= 30 ? ` e l'annuncio è online da ${p.daysOnMarket} giorni` : ''}: il venditore è motivato, c'è spazio per trattare.`);
  } else if (kind === 'MERCATO' && p.daysOnMarket >= 120) {
    why.push(`Online da ${p.daysOnMarket} giorni senza essere venduto: margine di trattativa.`);
  }
  const isPrivate = p.advertiserType === 'PRIVATO';
  if (isPrivate) why.push('Lo vende un privato: trattativa diretta con il proprietario, senza agenzia di mezzo.');
  const ageH = (Date.now() - new Date(p.createdAt).getTime()) / 3600_000;
  if (ageH < 72) why.push(`Trovato da vHouse ${ageH < 24 ? 'nelle ultime 24 ore' : `${Math.round(ageH / 24)} giorni fa`}: chi chiama per primo ha un vantaggio.`);

  // aste
  if (kind === 'ASTA') {
    const base = p.auctionBasePrice || p.price;
    const rounds = p.auctionRounds || 0;
    const red = p.auctionReductionPct ? Math.round(p.auctionReductionPct) : 0;
    let line = `Asta con prezzo base ${eur(base)}`;
    if (rounds) line += `, già andata deserta ${rounds} ${rounds === 1 ? 'volta' : 'volte'}`;
    if (red) line += ` (−${red}% dal primo prezzo)`;
    if (p.auctionMinOffer && value) line += `. Con l'offerta minima di ${eur(p.auctionMinOffer)} lo sconto sul valore arriva al ${signed(((p.auctionMinOffer - value) / value) * 100)}`;
    why.push(`${line}.`);
    if (p.auctionDate && new Date(p.auctionDate).getTime() > Date.now()) why.push(`Data dell'asta: ${new Date(p.auctionDate).toLocaleDateString('it-IT')}.`);
    if (p.occupancy === 'LIBERO') why.push('Immobile libero: disponibile dopo il decreto di trasferimento.');
    watch.push("All'asta si aggiungono spese e imposte, e il prezzo può salire con i rilanci: leggi perizia e avviso di vendita.");
  }
  if (kind === 'PREASTA') {
    why.push("Preasta: il proprietario (o la banca) vuole vendere prima dell'asta, spesso a saldo e stralcio: c'è fretta di chiudere.");
    watch.push("In preasta serve l'accordo del creditore: verifica lo stato della procedura.");
  }

  // cosa verificare
  if (p.occupancy && OCCUPIED[p.occupancy] !== undefined) watch.push(`Occupato ${OCCUPIED[p.occupancy]}: tempi e costi di liberazione da valutare.`.replace('  ', ' '));
  if (p.condition === 'DA_RISTRUTTURARE')
    watch.push(`Da ristrutturare: la stima ne tiene già conto, ma metti in conto i lavori (indicativamente ${eur(p.surfaceSqm * 700)}–${eur(p.surfaceSqm * 1100)}).`);
  if (veryStrong) watch.push('Sconto molto forte (oltre il 30%): prima di proporlo controlla superficie, piano e stato nelle foto, e che non ci siano vincoli (usufrutto, occupazione, abusi).');
  if (suspicious) watch.push("Sconto molto alto: controlla che prezzo e superficie dell'annuncio siano giusti (a volte è un errore, o un immobile particolare).");
  if (refs.length === 1) watch.push('Un solo riferimento di prezzo disponibile: verifica con un sopralluogo o con gli atti della zona.');
  if (!p.omiZone && !p.isAddressVerified) watch.push("Indirizzo non verificato: la zona esatta potrebbe essere diversa da quella stimata.");
  if (contra.length) watch.push(`${contra.map((r) => r.label).join(' e ')} ${contra.length === 1 ? 'non conferma' : 'non confermano'} lo sconto (${contra.map((r) => signed(r.pct)).join(', ')}).`);

  // giudizio e affidabilità
  const strongSold = refs.some((r) => r.key === 'atti' && r.pct <= -15 && (v?.sold?.count || 0) >= 10);
  let verdict: DealVerdict = discount <= -15 && (agree >= 2 || strongSold) && !suspicious ? 'AFFARE' : 'BUON_PREZZO';
  if (suspicious || refs.length === 1 || (contra.length && agree < 2)) verdict = 'DA_VERIFICARE';
  const precise = p.omiZoneSource === 'COORDINATE' || p.isAddressVerified || (v?.sold?.count || 0) >= 10;
  const confidence: Deal['confidence'] = agree >= 2 && precise && !suspicious ? 'ALTA' : agree >= 2 || (refs.length >= 2 && !contra.length) ? 'MEDIA' : 'BASSA';

  const saving = value ? Math.max(0, value - p.price) : null;
  const pctList = refs.filter((r) => r.pct <= -10).map((r) => Math.abs(Math.round(r.pct)));
  let summary: string;
  if (verdict === 'AFFARE')
    summary = `Secondo me è un affare: ${agree} riferimenti indipendenti concordano su uno sconto tra il ${Math.min(...pctList)}% e il ${Math.max(...pctList)}%${saving ? `, circa ${eur(saving)} sotto il valore` : ''}.`;
  else if (verdict === 'BUON_PREZZO')
    summary = `Buon prezzo: circa il ${Math.abs(Math.round(discount))}% sotto il valore stimato${saving ? ` (${eur(saving)} in meno)` : ''}. Vale una telefonata.`;
  else
    summary = `Potrebbe essere un affare (${signed(discount)} sul valore), ma ${
      suspicious ? 'lo sconto è così alto che va controllato l\'annuncio' : refs.length === 1 ? "c'è un solo riferimento di prezzo" : 'i riferimenti non sono d\'accordo'
    }: verificalo prima di proporlo.`;

  // punteggio per l'ordinamento
  // lo sconto conta fino a −30% (aste −45%); oltre, sul mercato libero, il punteggio scende: più spesso è un errore che un affare
  const sweet = kind === 'MERCATO' ? 30 : 45;
  const off = -discount;
  let score = Math.round(off <= sweet ? off * (60 / sweet) : Math.max(20, 60 - (off - sweet) * 2));
  if (agree >= 2) score += 10;
  if (agree >= 3) score += 5;
  if (dropPct !== null && dropPct <= -10) score += 6;
  else if (dropPct !== null && dropPct <= -5) score += 3;
  if (isPrivate) score += 4;
  if (ageH < 72) score += 4;
  if (kind === 'MERCATO' && p.daysOnMarket >= 120) score += 3;
  if (kind === 'ASTA' && p.occupancy === 'LIBERO') score += 4;
  if (p.occupancy && p.occupancy.startsWith('OCCUPATO')) score -= 8;
  if (confidence === 'BASSA') score -= 10;
  if (suspicious) score -= 15;
  score = Math.max(0, Math.min(100, score));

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
    image: p.images?.[0] || null,
    url: p.listings[0]?.originalUrl || null,
    phone: p.advertiserPhone || p.otherPhones?.split(/[,;|]/)[0]?.trim() || null,
    isPrivate,
    createdAt: new Date(p.createdAt).toISOString(),
    daysOnMarket: p.daysOnMarket,
    discountPct: discount,
    value,
    saving,
    references: refs.map(({ w: _w, ...r }) => r),
    priceDropPct: dropPct,
    verdict,
    confidence,
    score,
    summary,
    why,
    watch,
  };
}

let cache: { at: number; deals: Deal[] } | null = null;
let computing: Promise<Deal[]> | null = null;

/** Tutti gli affari (calcolati al massimo ogni 15 minuti: servono le valutazioni di tutti gli immobili in vendita). */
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
      const deedCache = new Map<string, number[]>();
      const out: Deal[] = [];
      for (const p of rows) {
        const v = await valueProperty(p, { deedCache }).catch(() => null);
        const d = evaluate(p, v);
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
