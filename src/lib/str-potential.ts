import { prisma } from '@/lib/prisma';
import { getOmiZone, zoneCenter } from '@/lib/omi-zones';
import { italiaOmiBand } from '@/lib/geo/omi-italia';
import { GEO_ZONE } from '@/lib/connectors/geo-coords';
import type { StrPotential, StrTier } from '@/lib/str-labels';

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
async function rentIndex(): Promise<RentIndex> {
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
  return strCompute(p, await rentIndex());
}

/** Stessa analisi per molti immobili (filtro "Possibili B&B"): una sola lettura degli affitti. */
export async function strPotentialMany<T extends StrInput>(ps: T[]): Promise<Map<string, StrPotential>> {
  const idx = await rentIndex();
  const out = new Map<string, StrPotential>();
  for (const p of ps) {
    const r = strCompute(p, idx);
    if (r) out.set(p.id, r);
  }
  return out;
}

function strCompute(p: StrInput, idx: RentIndex): StrPotential | null {
  if (!['APPARTAMENTO', 'ATTICO', 'LOFT', 'VILLA', 'VILLINO', 'ALTRO'].includes(p.propertyType) || !p.surfaceSqm) return null;
  const { tier, nearest, seasonal, reason } = tierOf(p);
  const b = BASE[tier];
  const pros: string[] = [reason];
  const cons: string[] = [];

  const bedrooms = Math.max(1, Math.min(4, p.bedrooms ?? (p.rooms ? Math.max(1, p.rooms - 1) : Math.round(p.surfaceSqm / 35))));
  let nightly = b.nightly * (1 + 0.35 * (Math.min(bedrooms, 3) - 1));
  let occupancy = b.occupancy * (seasonal ? 0.75 : 1);
  if (seasonal) cons.push('domanda stagionale: pieno d’estate, poco il resto dell’anno');

  const f = p.features || {};
  if (f.hasTerrace) {
    nightly *= 1.08;
    pros.push('terrazzo: molto apprezzato dagli ospiti');
  } else if (f.hasBalcony) nightly *= 1.03;
  if (f.hasGarden && tier !== 'A') {
    nightly *= 1.05;
    pros.push('giardino');
  }
  if ((f.hasParking || f.hasGarage) && tier !== 'A') pros.push('posto auto: utile a chi arriva in macchina');
  const fl = (p.floor || '').toLowerCase();
  const floorN = /terra|rialz|^t$/.test(fl) ? 0 : parseInt(fl, 10);
  if (Number.isFinite(floorN) && floorN >= 3 && !f.hasElevator) {
    nightly *= 0.92;
    occupancy *= 0.95;
    cons.push(`piano ${floorN} senza ascensore: scomodo con i bagagli`);
  }
  if (p.surfaceSqm < 28) cons.push('sotto 28 m²: verifica che sia abitabile e accatastato come abitazione');
  if (p.surfaceSqm > 150) {
    cons.push('molto grande: pulizie e consumi alti, adatto solo a gruppi e famiglie');
    occupancy *= 0.9;
  }
  if (p.surfaceSqm >= 35 && p.surfaceSqm <= 90 && tier <= 'C') pros.push(`${p.surfaceSqm} m²: taglio ideale per l’affitto breve`);

  const grossYear = Math.round(nightly * 365 * occupancy);
  // costi: commissioni piattaforma ~15%, pulizie/biancheria/consumabili ~18%, utenze e internet ~1.800 €/anno
  const netYear = Math.round(grossYear * 0.67 - 1800);

  const rent = longTermRentSqm(p, idx);
  const ltrMonthly = rent ? Math.round(rent.sqm * p.surfaceSqm) : null;
  // affitto lungo: un mese l'anno di sfitto/manutenzione
  const ltrYear = ltrMonthly ? Math.round(ltrMonthly * 11) : null;
  const premiumPct = ltrYear && ltrYear > 0 ? Math.round((netYear / ltrYear - 1) * 100) : null;
  const sale = p.contractType === 'VENDITA' && p.price > 0;
  const yieldStrPct = sale ? Math.round((netYear / p.price) * 1000) / 10 : null;
  const yieldLtrPct = sale && ltrYear ? Math.round((ltrYear / p.price) * 1000) / 10 : null;

  let verdict: StrPotential['verdict'];
  if (premiumPct !== null) verdict = premiumPct >= 30 && tier <= 'C' ? 'ADATTO' : premiumPct >= 10 && tier <= 'D' ? 'DA_VALUTARE' : 'NON_ADATTO';
  else verdict = tier <= 'B' ? 'ADATTO' : tier === 'C' ? 'DA_VALUTARE' : 'NON_ADATTO';
  if (verdict === 'ADATTO' && cons.length >= 2) verdict = 'DA_VALUTARE';

  const notes = [
    'Serve il CIN (codice identificativo nazionale) da esporre nell’annuncio e la comunicazione al Comune; con più di 4 appartamenti è attività d’impresa.',
    'Il B&B vero e proprio richiede che il gestore ci abiti; altrimenti è “locazione turistica” o casa vacanze.',
    'Controlla il regolamento di condominio: può vietare le attività ricettive.',
    'Check-in con riconoscimento di persona degli ospiti (niente solo key box) e comunicazione alla Questura (Alloggiati Web); tassa di soggiorno a carico degli ospiti.',
  ];
  if (p.contractType === 'AFFITTO') notes.unshift('L’immobile è in affitto: per subaffittarlo come affitto breve serve il consenso scritto del proprietario.');

  return {
    verdict,
    tier,
    tierLabel: b.label,
    nearest,
    nightly: Math.round(nightly),
    occupancyPct: Math.round(occupancy * 100),
    bedrooms,
    grossYear,
    netYear,
    ltrMonthly,
    ltrYear,
    ltrSource: rent?.source ?? null,
    premiumPct,
    yieldStrPct,
    yieldLtrPct,
    pros,
    cons,
    notes,
  };
}
