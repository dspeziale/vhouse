/** Tipi ed etichette dell'analisi B&B / affitto breve (sicuri lato client). */

export type StrTier = 'A' | 'B' | 'C' | 'D' | 'E';

export interface StrPotential {
  verdict: 'ADATTO' | 'DA_VALUTARE' | 'NON_ADATTO';
  /** MERCATO = dati Airbnb reali della zona; STIMA = regole (zona senza dati) */
  basis: 'MERCATO' | 'STIMA';
  tier: StrTier;
  tierLabel: string;
  nearest: { name: string; km: number } | null;
  /** prezzo medio a notte stimato */
  nightly: number;
  /** occupazione se gestita bene (25% migliore) */
  occupancyPct: number;
  /** occupazione in un anno normale (mediana degli host) */
  occupancyTypicalPct: number;
  bedrooms: number;
  /** ricavo lordo annuo stimato */
  grossYear: number;
  /** ricavo netto annuo (dopo commissioni, pulizie, utenze) */
  netYear: number;
  grossTypical: number;
  netTypical: number;
  ltrMonthly: number | null;
  ltrYear: number | null;
  ltrSource: string | null;
  /** quanto l'affitto breve rende in più (+) o in meno (−) dell'affitto lungo */
  premiumPct: number | null;
  typicalPremiumPct: number | null;
  yieldStrPct: number | null;
  yieldLtrPct: number | null;
  market: { scope: string; listings: number; snapshot: string | null; sparse: boolean; source: string } | null;
  /** tariffe attuali delle case intere su Airbnb nei dintorni (solo scheda di dettaglio, se è un potenziale B&B) */
  nearby?: StrNearby | null;
  /** luoghi interessanti vicini (solo scheda di dettaglio) */
  pois?: { center: 'INDIRIZZO' | 'ZONA'; items: StrPoi[] } | null;
  /** spiegazione passo passo del giudizio, in parole semplici */
  why: string[];
  pros: string[];
  cons: string[];
  notes: string[];
}

export type StrPoiKind = 'MONUMENTO' | 'MUSEO' | 'CHIESA' | 'PIAZZA' | 'PARCO' | 'QUARTIERE' | 'MARE' | 'LAGO' | 'EVENTI' | 'UNIVERSITA' | 'OSPEDALE' | 'STAZIONE' | 'AEROPORTO';
export interface StrPoi {
  name: string;
  kind: StrPoiKind;
  km: number;
  /** minuti a piedi (solo entro 2,5 km) */
  walkMin: number | null;
}
export const POI_KIND: Record<StrPoiKind, string> = {
  MONUMENTO: 'monumento', MUSEO: 'museo', CHIESA: 'chiesa', PIAZZA: 'piazza', PARCO: 'parco', QUARTIERE: 'quartiere',
  MARE: 'mare', LAGO: 'lago', EVENTI: 'eventi', UNIVERSITA: 'università', OSPEDALE: 'ospedale', STAZIONE: 'stazione', AEROPORTO: 'aeroporto',
};

export interface StrNearbyGroup {
  bedrooms: 1 | 2 | 3;
  n: number;
  price: number;
  priceP25: number;
  priceP75: number;
  nights: number;
}
export interface StrNearby {
  radiusM: number;
  /** INDIRIZZO = coordinate verificate; ZONA = centro della zona OMI */
  center: 'INDIRIZZO' | 'ZONA';
  total: number;
  groups: StrNearbyGroup[];
  /** le case più vicine con lo stesso numero di camere */
  closest: { bedrooms: 1 | 2 | 3; price: number; nights: number; distM: number }[];
  snapshot: string | null;
  source: string;
}

export const STR_VERDICT: Record<StrPotential['verdict'], { label: string; tone: string }> = {
  ADATTO: { label: 'Adatto a B&B / affitto breve', tone: 'bg-emerald-600 text-white' },
  DA_VALUTARE: { label: 'Affitto breve: da valutare', tone: 'bg-amber-500 text-white' },
  NON_ADATTO: { label: 'Meglio affitto lungo', tone: 'bg-slate-500 text-white' },
};
