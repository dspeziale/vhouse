import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '@/lib/prisma';
import { STR_MARKET_KEY } from '@/lib/str-market-sync';
import { getOmiZone, zoneCenter } from '@/lib/omi-zones';
import { italiaOmiBand } from '@/lib/geo/omi-italia';
import { GEO_ZONE } from '@/lib/connectors/geo-coords';
import { nearbyPois } from '@/lib/poi';
import type { StrNearby, StrNearbyGroup, StrPotential, StrTier } from '@/lib/str-labels';

/**
 * Adatto a B&B / affitto breve (Airbnb, Booking)? Stima a regole, senza dati delle piattaforme
 * (che non si possono leggere in automatico):
 *  1. richiamo turistico: a Roma distanza dai luoghi più visitati; fuori Roma comuni turistici noti, mare e laghi;
 *  2. prezzo a notte e occupazione tipici per fascia, corretti per camere da letto e dotazioni;
 *  3. ricavo netto annuo (commissioni, pulizie, consumi) contro l'affitto lungo della stessa zona
 *     (annunci in affitto della zona OMI o del comune, altrimenti quotazione OMI di locazione).
 */

const ROMA_POI: { name: string; at: [number, number] }[] = [
  { name: 'Colosseo', at: [41.8902, 12.4922] },
  { name: 'Pantheon', at: [41.8986, 12.4769] },
  { name: 'San Pietro', at: [41.9022, 12.4539] },
  { name: 'Fontana di Trevi', at: [41.9009, 12.4833] },
  { name: 'Piazza di Spagna', at: [41.9058, 12.4823] },
  { name: 'Trastevere', at: [41.8894, 12.4703] },
  { name: 'Stazione Termini', at: [41.901, 12.5016] },
];

// comuni turistici fuori Roma: B = città d'arte con domanda tutto l'anno, C = mete turistiche o stagionali
const TOURIST_B = ['Firenze', 'Napoli', 'Siena', 'Pisa', 'Lucca', 'Assisi', 'Sorrento', 'Positano', 'Amalfi', 'Capri', 'Anacapri'];
const TOURIST_C = [
  'San Gimignano', 'Cortona', 'Montepulciano', 'Pienza', 'Montalcino', 'Volterra', 'Arezzo', 'Perugia', 'Spoleto', 'Orvieto', 'Todi', 'Gubbio',
  'Spello', 'Pompei', 'Ravello', 'Ischia', 'Forio', 'Procida', 'Viareggio', 'Forte dei Marmi', 'Castiglione della Pescaia', 'Orbetello', 'Monte Argentario',
  'Tivoli', 'Frascati', 'Castel Gandolfo', 'Gaeta', 'Sperlonga', 'Sabaudia', 'San Felice Circeo', 'Terracina', 'Ponza', 'Ventotene', 'Anzio', 'Nettuno',
  'Bracciano', 'Trevignano Romano', 'Anguillara Sabazia', 'Bagnoregio', 'Viterbo', 'Bolsena', 'Fiumicino', 'Santa Marinella', 'Ladispoli', 'Cerveteri',
  'Roccaraso', 'Pescasseroli', 'Scanno', 'Sulmona', "L'Aquila", 'Vieste', 'Pescara', 'Elba', 'Portoferraio', 'Capoliveri',
];
const SEASONAL = new Set(['Anzio', 'Nettuno', 'Gaeta', 'Sperlonga', 'Sabaudia', 'San Felice Circeo', 'Terracina', 'Ponza', 'Ventotene', 'Santa Marinella', 'Ladispoli', 'Viareggio', 'Forte dei Marmi', 'Castiglione della Pescaia', 'Orbetello', 'Monte Argentario', 'Roccaraso', 'Pescasseroli', 'Scanno', 'Ischia', 'Forio', 'Procida', 'Capri', 'Anacapri', 'Positano', 'Amalfi', 'Vieste', 'Portoferraio', 'Capoliveri', 'Bolsena', 'Trevignano Romano', 'Anguillara Sabazia', 'Bracciano']);

// prezzo a notte di un bilocale (1 camera) e occupazione annua tipici per fascia
const BASE: Record<StrTier, { nightly: number; occupancy: number; label: string }> = {
  A: { nightly: 150, occupancy: 0.75, label: 'centro storico, a piedi dai monumenti' },
  B: { nightly: 120, occupancy: 0.68, label: 'molto richiesta dai turisti' },
  C: { nightly: 95, occupancy: 0.58, label: 'richiesta turistica discreta' },
  D: { nightly: 75, occupancy: 0.48, label: 'richiesta turistica debole' },
  E: { nightly: 65, occupancy: 0.36, label: 'zona poco turistica' },
};

const km = (a: [number, number], b: [number, number]) => {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export interface StrInput {
  id: string;
  comune: string;
  quartiere: string | null;
  omiZone: string | null;
  latitude: number | null;
  longitude: number | null;
  isAddressVerified: boolean;
  price: number;
  surfaceSqm: number;
  rooms: number | null;
  bedrooms: number | null;
  floor: string | null;
  propertyType: string;
  contractType: string;
  features?: { hasTerrace?: boolean; hasBalcony?: boolean; hasGarden?: boolean; hasElevator?: boolean; hasParking?: boolean; hasGarage?: boolean } | null;
}

/**
 * Posizione dell'immobile: coordinate verificate, altrimenti centro della zona OMI o del quartiere.
 * Le coordinate non verificate no: spesso sono il centro di Roma messo d'ufficio.
 */
function positionOf(p: StrInput): [number, number] | null {
  if (p.latitude != null && p.longitude != null && p.isAddressVerified) return [p.latitude, p.longitude];
  const z = p.omiZone ? zoneCenter(p.omiZone) : null;
  if (z) return z;
  const q = p.quartiere ? GEO_ZONE[p.quartiere] || GEO_ZONE[Object.keys(GEO_ZONE).find((k) => norm(k) === norm(p.quartiere!)) || ''] : null;
  if (q) return [q[0], q[1]];
  return null;
}

function tierOf(p: StrInput): { tier: StrTier; nearest: { name: string; km: number } | null; seasonal: boolean; reason: string } {
  const comune = p.comune.trim();
  if (norm(comune) === 'roma') {
    const where = `${p.quartiere || ''} ${getOmiZone(p.omiZone)?.name || ''}`;
    if (/\bostia\b|lido di|castel fusano|castel porziano/i.test(where))
      return { tier: 'C', nearest: null, seasonal: true, reason: 'litorale di Roma: richiesta soprattutto d’estate' };
    const pos = positionOf(p);
    if (!pos) return { tier: 'D', nearest: null, seasonal: false, reason: 'posizione non nota: stima prudente' };
    const near = ROMA_POI.map((x) => ({ name: x.name, km: km(pos, x.at) })).sort((a, b) => a.km - b.km)[0];
    const d = near.km;
    const tier: StrTier = d <= 1.2 ? 'A' : d <= 2.5 ? 'B' : d <= 5 ? 'C' : d <= 9 ? 'D' : 'E';
    return { tier, nearest: { name: near.name, km: Math.round(d * 10) / 10 }, seasonal: false, reason: `${near.name} a ${(Math.round(d * 10) / 10).toLocaleString('it-IT')} km` };
  }
  const n = norm(comune);
  if (TOURIST_B.some((c) => norm(c) === n)) return { tier: 'B', nearest: null, seasonal: SEASONAL.has(comune), reason: `${comune}: meta turistica tutto l’anno` };
  if (TOURIST_C.some((c) => norm(c) === n))
    return { tier: 'C', nearest: null, seasonal: SEASONAL.has(TOURIST_C.find((c) => norm(c) === n)!), reason: `${comune}: meta turistica${SEASONAL.has(comune) ? ' stagionale' : ''}` };
  return { tier: 'E', nearest: null, seasonal: false, reason: `${comune}: comune poco turistico` };
}

// ---- affitti lunghi di zona: letti una volta e tenuti in memoria (1 ora) ----
interface RentIndex {
  at: number;
  byZone: Map<string, { sqm: number; n: number }>;
  byComune: Map<string, { sqm: number; n: number }>;
  byQuartiere: Map<string, { sqm: number; n: number }>;
}
let rentCache: RentIndex | null = null;
let rentLoading: Promise<RentIndex> | null = null;
export async function rentIndex(): Promise<RentIndex> {
  if (rentCache && Date.now() - rentCache.at < 3600_000) return rentCache;
  rentLoading ||= (async () => {
    const rows = await prisma.property
      .findMany({
        where: { status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] }, contractType: 'AFFITTO', isDemoData: false, surfaceSqm: { gte: 20, lte: 250 } },
        select: { price: true, surfaceSqm: true, comune: true, omiZone: true, quartiere: true },
        take: 60000,
      })
      .catch(() => []);
    const group = (key: (r: (typeof rows)[number]) => string | null) => {
      const m = new Map<string, number[]>();
      for (const r of rows) {
        const k = key(r);
        const v = r.price / r.surfaceSqm;
        if (!k || !(v > 2 && v < 60)) continue;
        (m.get(k) || m.set(k, []).get(k)!).push(v);
      }
      const out = new Map<string, { sqm: number; n: number }>();
      for (const [k, v] of m) if (v.length >= 5) out.set(k, { sqm: Math.round(median(v) * 10) / 10, n: v.length });
      return out;
    };
    rentCache = {
      at: Date.now(),
      byZone: group((r) => (norm(r.comune) === 'roma' && r.omiZone ? r.omiZone : null)),
      byComune: group((r) => norm(r.comune)),
      byQuartiere: group((r) => (norm(r.comune) === 'roma' && r.quartiere ? norm(r.quartiere) : null)),
    };
    rentLoading = null;
    return rentCache;
  })();
  return rentLoading;
}

/** Affitto lungo €/m² al mese: annunci in affitto della zona (o del comune), altrimenti quotazione OMI di locazione. */
export type { RentIndex };

/** Affitto €/m² al mese della zona per un immobile (comune, zona OMI, quartiere, posizione). */
export function rentSqmFor(
  p: Pick<StrInput, 'comune' | 'omiZone' | 'quartiere' | 'latitude' | 'longitude'> & { provincia?: string | null },
  idx: RentIndex
): { sqm: number; source: string } | null {
  return longTermRentSqm(p as StrInput, idx);
}

function longTermRentSqm(p: StrInput, idx: RentIndex): { sqm: number; source: string } | null {
  const roma = norm(p.comune) === 'roma';
  if (roma && p.omiZone) {
    const r = idx.byZone.get(p.omiZone);
    if (r) return { sqm: r.sqm, source: `zona OMI ${p.omiZone} (${r.n} annunci in affitto)` };
    const z = getOmiZone(p.omiZone);
    if (z?.affittoCivili) return { sqm: Math.round(((z.affittoCivili[0] + z.affittoCivili[1]) / 2) * 10) / 10, source: `quotazione OMI di locazione, zona ${p.omiZone}` };
  }
  if (roma) {
    const r = p.quartiere ? idx.byQuartiere.get(norm(p.quartiere)) : null;
    if (r) return { sqm: r.sqm, source: `${p.quartiere} (${r.n} annunci in affitto)` };
    return null;
  }
  const r = idx.byComune.get(norm(p.comune));
  if (r) return { sqm: r.sqm, source: `${p.comune} (${r.n} annunci in affitto)` };
  const band = italiaOmiBand(p);
  if (band?.rentBand) return { sqm: Math.round(((band.rentBand[0] + band.rentBand[1]) / 2) * 10) / 10, source: `quotazione OMI di locazione, ${p.comune}` };
  return null;
}

export async function strPotential(p: StrInput): Promise<StrPotential | null> {
  await loadMarket();
  const r = strCompute(p, await rentIndex());
  // potenziale B&B: mostra anche le tariffe attuali delle case su Airbnb intorno all'immobile
  if (r && r.verdict !== 'NON_ADATTO') {
    await loadPoints();
    r.nearby = nearbyRates(p, r.bedrooms);
  }
  // luoghi interessanti vicini, per tutti i giudizi
  if (r) {
    const pos = positionOf(p);
    if (pos) {
      const items = nearbyPois(pos);
      if (items.length) r.pois = { center: p.latitude != null && p.longitude != null && p.isAddressVerified ? 'INDIRIZZO' : 'ZONA', items };
    }
  }
  return r;
}

// ---- tariffe nei dintorni: annunci attivi di Inside Airbnb (posizione approssimata da Airbnb, nessun dato dell'host) ----
interface PointsData {
  source?: string;
  cities: Record<string, { snapshot: string | null; points: [number, number, number, number, number][] }>;
}
let pointsCache: PointsData | null = null;
let pointsAt = 0;
async function loadPoints(): Promise<void> {
  if (pointsCache && Date.now() - pointsAt < 3600_000) return;
  pointsAt = Date.now();
  try {
    const row = await prisma.marketSnapshot.findUnique({ where: { key: 'str-points' } });
    const d = row?.data as unknown as PointsData | undefined;
    if (d?.cities && Object.keys(d.cities).length) {
      pointsCache = d;
      return;
    }
  } catch {
    // database non disponibile: file
  }
  if (pointsCache) return;
  try {
    pointsCache = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'str-points.json'), 'utf8')) as PointsData;
  } catch {
    pointsCache = { cities: {} };
  }
}
/** Tariffe nei dintorni da sole (usate anche nei test). */
export async function strNearby(p: StrInput, bedrooms: number): Promise<StrNearby | null> {
  await loadPoints();
  return nearbyRates(p, bedrooms);
}
function cityKey(p: StrInput): string | null {
  const c = norm(p.comune);
  return c === 'roma' ? 'Roma' : c === 'firenze' ? 'Firenze' : c === 'napoli' ? 'Napoli' : null;
}
function nearbyRates(p: StrInput, bedrooms: number): StrNearby | null {
  const key = cityKey(p);
  const city = key ? pointsCache?.cities[key] : null;
  if (!city?.points?.length) return null;
  const pos = positionOf(p);
  if (!pos) return null;
  const center: StrNearby['center'] = p.latitude != null && p.longitude != null && p.isAddressVerified ? 'INDIRIZZO' : 'ZONA';
  const b = (bedrooms >= 3 ? 3 : bedrooms) as 1 | 2 | 3;
  const [lat0, lon0] = pos;
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  // distanze di tutte le case entro 2 km
  const near: { b: 1 | 2 | 3; price: number; nights: number; d: number }[] = [];
  for (const [la, lo, bb, price, nights] of city.points) {
    const dy = (la / 1e4 - lat0) * 110_574;
    if (dy > 2000 || dy < -2000) continue;
    const dx = (lo / 1e4 - lon0) * kx;
    if (dx > 2000 || dx < -2000) continue;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= 2000) near.push({ b: bb as 1 | 2 | 3, price, nights, d });
  }
  // raggio più piccolo con almeno 12 case con lo stesso numero di camere
  const radiusM = [300, 500, 750, 1000, 1500, 2000].find((r) => near.filter((x) => x.d <= r && x.b === b).length >= 12) ?? 2000;
  const inR = near.filter((x) => x.d <= radiusM);
  if (inR.length === 0) return null;
  const qq = (v: number[], f: number) => v[Math.min(v.length - 1, Math.floor(f * v.length))];
  const med = (v: number[]) => (v.length % 2 ? v[(v.length - 1) / 2] : Math.round((v[v.length / 2 - 1] + v[v.length / 2]) / 2));
  const groups = ([1, 2, 3] as const)
    .map((g) => {
      const xs = inR.filter((x) => x.b === g);
      if (xs.length < 3) return null;
      const pr = xs.map((x) => x.price).sort((a, c) => a - c);
      const ni = xs.map((x) => x.nights).sort((a, c) => a - c);
      return { bedrooms: g, n: xs.length, price: Math.round(med(pr)), priceP25: Math.round(qq(pr, 0.25)), priceP75: Math.round(qq(pr, 0.75)), nights: Math.round(med(ni)) };
    })
    .filter((x): x is StrNearbyGroup => x !== null);
  const closest = inR
    .filter((x) => x.b === b)
    .sort((a, c) => a.d - c.d)
    .slice(0, 8)
    .map((x) => ({ bedrooms: x.b, price: Math.round(x.price), nights: x.nights, distM: Math.round(x.d / 10) * 10 }));
  return { radiusM, center, total: inR.length, groups, closest, snapshot: city.snapshot, source: 'Inside Airbnb (dati aperti, CC BY 4.0)' };
}

/** Stessa analisi per molti immobili (filtro "Possibili B&B"): una sola lettura degli affitti. */
export async function strPotentialMany<T extends StrInput>(ps: T[]): Promise<Map<string, StrPotential>> {
  await loadMarket();
  const idx = await rentIndex();
  const out = new Map<string, StrPotential>();
  for (const p of ps) {
    const r = strCompute(p, idx);
    if (r) out.set(p.id, r);
  }
  return out;
}

// ---- mercato degli affitti brevi: dati aperti Inside Airbnb aggregati per zona OMI (src/data/str-market.json) ----
interface MarketBucket {
  n: number;
  price: number;
  priceP25: number;
  priceP75: number;
  occNights: number;
  occP75: number;
  rev: number | null;
  revP75: number | null;
}
interface MarketStats {
  n: number;
  nAll: number;
  licensedPct: number;
  b: Partial<Record<'1' | '2' | '3', MarketBucket>>;
}
interface MarketData {
  source: string;
  cities: Record<string, { snapshot: string | null; all: MarketStats; zones: Record<string, MarketStats> }>;
}
let marketCache: MarketData | null = null;
let marketAt = 0;
/** Dati di mercato: quelli aggiornati in automatico (database), altrimenti il file iniziale del repository. Ricaricati ogni ora. */
async function loadMarket(): Promise<void> {
  if (marketCache && Date.now() - marketAt < 3600_000) return;
  marketAt = Date.now();
  try {
    const row = await prisma.marketSnapshot.findUnique({ where: { key: STR_MARKET_KEY } });
    const d = row?.data as unknown as MarketData | undefined;
    if (d?.cities && Object.keys(d.cities).length) {
      marketCache = d;
      return;
    }
  } catch {
    // database non disponibile: file
  }
  if (marketCache) return;
  try {
    marketCache = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'str-market.json'), 'utf8')) as MarketData;
  } catch {
    marketCache = { source: '', cities: {} };
  }
}
function marketData(): MarketData {
  return marketCache || { source: '', cities: {} };
}

interface MarketPick {
  stats: MarketStats | null;
  scope: string;
  snapshot: string | null;
  /** zona nota ma con meno di 5 case attive su Airbnb */
  sparse: boolean;
  city: MarketStats | null;
}
function marketFor(p: StrInput): MarketPick | null {
  const m = marketData();
  const c = norm(p.comune);
  const key = c === 'roma' ? 'Roma' : c === 'firenze' ? 'Firenze' : c === 'napoli' ? 'Napoli' : null;
  if (!key || !m.cities[key]) return null;
  const city = m.cities[key];
  let code: string | null = null;
  let name: string | null = null;
  if (key === 'Roma') {
    code = p.omiZone;
    name = getOmiZone(p.omiZone)?.name ?? null;
  } else {
    const band = italiaOmiBand(p);
    code = band?.scope === 'zona' ? band.zone?.code ?? null : null;
    name = band?.zone?.name ?? null;
  }
  const label = (n: string | null) => (n ? n.replace(/`/g, '’').toLowerCase().replace(/(^|[\s\-/(])([a-zà-ù])/g, (_, a, b) => a + b.toUpperCase()) : '');
  if (code && city.zones[code]) return { stats: city.zones[code], scope: `zona OMI ${code}${name ? ` (${label(name)})` : ''}`, snapshot: city.snapshot, sparse: false, city: city.all };
  if (code) return { stats: null, scope: `zona OMI ${code}${name ? ` (${label(name)})` : ''}`, snapshot: city.snapshot, sparse: true, city: city.all };
  return { stats: city.all, scope: `città di ${key} (zona dell'immobile non nota)`, snapshot: city.snapshot, sparse: false, city: city.all };
}

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;
const net = (gross: number) => Math.round(gross * 0.67 - 1800);

function strCompute(p: StrInput, idx: RentIndex): StrPotential | null {
  if (!['APPARTAMENTO', 'ATTICO', 'LOFT', 'VILLA', 'VILLINO', 'ALTRO'].includes(p.propertyType) || !p.surfaceSqm) return null;
  // oltre 300 mq il confronto non regge: Airbnb arriva a 4 camere e l'affitto lungo al mq è misurato fino a 250 mq
  if (p.surfaceSqm > 300) return null;
  const { tier, nearest, seasonal, reason } = tierOf(p);
  const b = BASE[tier];
  const pros: string[] = [reason];
  const cons: string[] = [];
  const why: string[] = [];

  const bedrooms = Math.max(1, Math.min(4, p.bedrooms ?? (p.rooms ? Math.max(1, p.rooms - 1) : Math.round(p.surfaceSqm / 35))));
  const bKey = (bedrooms >= 3 ? '3' : String(bedrooms)) as '1' | '2' | '3';
  const camere = `${bedrooms >= 3 ? '3 o più' : bedrooms} ${bedrooms === 1 ? 'camera' : 'camere'} da letto`;

  // correzioni per le caratteristiche dell'immobile (sul prezzo a notte / occupazione)
  let priceF = 1;
  let occF = 1;
  const f = p.features || {};
  if (f.hasTerrace) {
    priceF *= 1.08;
    pros.push('terrazzo: molto apprezzato dagli ospiti (+8% sul prezzo a notte)');
  } else if (f.hasBalcony) priceF *= 1.03;
  if (f.hasGarden && tier !== 'A') {
    priceF *= 1.05;
    pros.push('giardino (+5%)');
  }
  if ((f.hasParking || f.hasGarage) && tier !== 'A') pros.push('posto auto: utile a chi arriva in macchina');
  const fl = (p.floor || '').toLowerCase();
  const floorN = /terra|rialz|^t$/.test(fl) ? 0 : parseInt(fl, 10);
  if (Number.isFinite(floorN) && floorN >= 3 && !f.hasElevator) {
    priceF *= 0.92;
    occF *= 0.95;
    cons.push(`piano ${floorN} senza ascensore: scomodo con i bagagli (−8% sul prezzo)`);
  }
  if (p.surfaceSqm < 28) cons.push('sotto 28 m²: verifica che sia abitabile e accatastato come abitazione');
  if (p.surfaceSqm > 150) {
    cons.push('molto grande: pulizie e consumi alti, adatto solo a gruppi e famiglie');
    occF *= 0.9;
  }
  if (seasonal) cons.push('domanda stagionale: pieno d’estate, poco il resto dell’anno');

  const rent = longTermRentSqm(p, idx);
  const ltrMonthly = rent ? Math.round(rent.sqm * p.surfaceSqm) : null;
  // affitto lungo: un mese l'anno di sfitto/manutenzione
  const ltrYear = ltrMonthly ? Math.round(ltrMonthly * 11) : null;

  const mk = marketFor(p);
  const bucket = mk?.stats?.b[bKey] ?? null;
  let basis: StrPotential['basis'] = 'STIMA';
  let nightly: number;
  let occTypical: number; // notti l'anno
  let occGood: number;
  let grossTypical: number;
  let grossGood: number;

  if (mk && bucket) {
    basis = 'MERCATO';
    nightly = bucket.price * priceF;
    occTypical = bucket.occNights * occF;
    occGood = bucket.occP75 * occF;
    grossTypical = (bucket.rev ?? bucket.price * bucket.occNights) * priceF * occF;
    grossGood = (bucket.revP75 ?? bucket.priceP75 * bucket.occP75) * priceF * occF;
    // pochi annunci in zona: il 25% migliore è poco affidabile, il divario dal tipico non supera quello della città
    const cityB = mk.city?.b[bKey];
    if (bucket.n < 20 && cityB?.rev && cityB.revP75 && grossTypical > 0) {
      const maxRatio = cityB.revP75 / cityB.rev;
      if (grossGood / grossTypical > maxRatio) {
        grossGood = grossTypical * maxRatio;
        occGood = Math.min(occGood, occTypical * maxRatio);
      }
    }
    const st = mk.stats!;
    why.push(
      `Nella ${mk.scope} ci sono ${st.n.toLocaleString('it-IT')} case intere affittate su Airbnb nell’ultimo anno${st.licensedPct ? ` (il ${st.licensedPct}% con codice CIN)` : ''}: ${st.n >= 150 ? 'domanda turistica forte, ma anche molta concorrenza' : st.n >= 40 ? 'c’è una domanda turistica vera' : 'domanda turistica modesta'}.`
    );
    why.push(`Una casa con ${camere} si affitta in media a ${eur(bucket.price)} a notte (metà degli annunci tra ${eur(bucket.priceP25)} e ${eur(bucket.priceP75)}; ${bucket.n} annunci confrontati).`);
    why.push(
      `In un anno normale (metà degli host) è occupata circa ${Math.round(occTypical)} notti e incassa ${eur(grossTypical)} lordi; gestita bene (il 25% migliore) arriva a circa ${Math.round(occGood)} notti e ${eur(grossGood)}.`
    );
  } else {
    nightly = b.nightly * (1 + 0.35 * (Math.min(bedrooms, 3) - 1)) * priceF;
    const occ = b.occupancy * (seasonal ? 0.75 : 1) * occF;
    occTypical = 365 * occ * 0.75;
    occGood = 365 * occ;
    grossTypical = nightly * occTypical;
    grossGood = nightly * occGood;
    if (mk?.sparse)
      why.push(`Nella ${mk.scope} ci sono meno di 5 case intere affittate su Airbnb: i turisti qui quasi non cercano casa, quindi riempirla sarebbe difficile.`);
    else why.push(`Per questa zona non ho dati Airbnb: la stima viene dal richiamo turistico (${reason}).`);
    why.push(`Prezzo a notte stimato ${eur(nightly)} per una casa con ${camere}; occupazione stimata tra ${Math.round(occTypical)} e ${Math.round(occGood)} notti l’anno.`);
  }

  const netTypical = net(grossTypical);
  const netGood = net(grossGood);
  why.push(
    `Tolte commissioni della piattaforma (~15%), pulizie e biancheria (~18%) e utenze (~€1.800) restano circa ${eur(netGood)} netti l’anno se gestita bene, ${eur(netTypical)} in un anno normale.`
  );
  if (ltrYear && rent)
    why.push(`Con un affitto lungo prenderesti circa ${eur(ltrMonthly!)} al mese, ${eur(ltrYear)} l’anno contando un mese vuoto (${rent.source}), senza pulizie, check-in e ospiti da gestire.`);
  else why.push('Non ho un affitto lungo di riferimento per questa zona (pochi annunci in affitto e nessuna quotazione OMI).');

  const premiumPct = ltrYear && ltrYear > 0 ? Math.round((netGood / ltrYear - 1) * 100) : null;
  const typicalPremiumPct = ltrYear && ltrYear > 0 ? Math.round((netTypical / ltrYear - 1) * 100) : null;
  const sale = p.contractType === 'VENDITA' && p.price > 0;
  const yieldStrPct = sale ? Math.round((netGood / p.price) * 1000) / 10 : null;
  const yieldLtrPct = sale && ltrYear ? Math.round((ltrYear / p.price) * 1000) / 10 : null;

  let verdict: StrPotential['verdict'];
  if (premiumPct !== null && typicalPremiumPct !== null) {
    if (mk?.sparse) verdict = premiumPct >= 30 ? 'DA_VALUTARE' : 'NON_ADATTO';
    else if (premiumPct >= 30 && typicalPremiumPct >= -10) verdict = 'ADATTO';
    else if (premiumPct >= 10) verdict = 'DA_VALUTARE';
    else verdict = 'NON_ADATTO';
  } else verdict = basis === 'MERCATO' ? (yieldStrPct !== null && yieldStrPct >= 6 ? 'ADATTO' : 'DA_VALUTARE') : tier <= 'B' ? 'ADATTO' : tier === 'C' ? 'DA_VALUTARE' : 'NON_ADATTO';
  if (verdict === 'ADATTO' && cons.length >= 2) verdict = 'DA_VALUTARE';

  const pct = (n: number) => `${n >= 0 ? '+' : ''}${n}%`;
  if (premiumPct !== null && typicalPremiumPct !== null) {
    if (verdict === 'ADATTO')
      why.push(
        `Conclusione: conviene. Gestita bene rende ${pct(premiumPct)} rispetto all’affitto lungo${typicalPremiumPct >= 0 ? ` e anche in un anno normale rende di più (${pct(typicalPremiumPct)})` : `; in un anno normale andrebbe poco sotto (${pct(typicalPremiumPct)})`}.`
      );
    else if (verdict === 'DA_VALUTARE')
      why.push(
        `Conclusione: può convenire solo con una gestione attenta (prezzi, recensioni, pulizie veloci). Nel caso migliore rende ${pct(premiumPct)} rispetto all’affitto lungo, ma in un anno normale ${typicalPremiumPct >= 0 ? `solo ${pct(typicalPremiumPct)}` : `prenderesti meno (${pct(typicalPremiumPct)})`}${cons.length >= 2 ? ' e ci sono alcuni punti deboli (vedi sotto)' : ''}.`
      );
    else why.push(`Conclusione: meglio l’affitto lungo. Anche gestita bene renderebbe ${pct(premiumPct)} rispetto all’affitto lungo, che è più semplice e sicuro.`);
  }
  if (yieldStrPct !== null) why.push(`Sul prezzo richiesto (${eur(p.price)}) l’affitto breve gestito bene renderebbe il ${yieldStrPct.toLocaleString('it-IT')}% netto l’anno${yieldLtrPct !== null ? `, l’affitto lungo il ${yieldLtrPct.toLocaleString('it-IT')}%` : ''}.`);

  const notes = [
    'Serve il CIN (codice identificativo nazionale) da esporre nell’annuncio e la comunicazione al Comune; con più di 4 appartamenti è attività d’impresa.',
    'Il B&B vero e proprio richiede che il gestore ci abiti; altrimenti è “locazione turistica” o casa vacanze.',
    'Controlla il regolamento di condominio: può vietare le attività ricettive.',
    'Check-in con riconoscimento di persona degli ospiti (niente solo key box) e comunicazione alla Questura (Alloggiati Web); tassa di soggiorno a carico degli ospiti.',
  ];
  if (p.contractType === 'AFFITTO') notes.unshift('L’immobile è in affitto: per subaffittarlo come affitto breve serve il consenso scritto del proprietario.');

  return {
    verdict,
    basis,
    tier,
    tierLabel: b.label,
    nearest,
    nightly: Math.round(nightly),
    occupancyPct: Math.round((occGood / 365) * 100),
    occupancyTypicalPct: Math.round((occTypical / 365) * 100),
    bedrooms,
    grossYear: Math.round(grossGood),
    netYear: netGood,
    grossTypical: Math.round(grossTypical),
    netTypical,
    ltrMonthly,
    ltrYear,
    ltrSource: rent?.source ?? null,
    premiumPct,
    typicalPremiumPct,
    yieldStrPct,
    yieldLtrPct,
    market:
      mk && (mk.stats || mk.sparse)
        ? { scope: mk.scope, listings: mk.stats?.n ?? 0, snapshot: mk.snapshot, sparse: mk.sparse, source: 'Inside Airbnb (dati aperti, CC BY 4.0)' }
        : null,
    why,
    pros,
    cons,
    notes,
  };
}
