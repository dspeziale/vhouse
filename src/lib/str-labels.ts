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
  /** spiegazione passo passo del giudizio, in parole semplici */
  why: string[];
  pros: string[];
  cons: string[];
  notes: string[];
}

export const STR_VERDICT: Record<StrPotential['verdict'], { label: string; tone: string }> = {
  ADATTO: { label: 'Adatto a B&B / affitto breve', tone: 'bg-emerald-600 text-white' },
  DA_VALUTARE: { label: 'Affitto breve: da valutare', tone: 'bg-amber-500 text-white' },
  NON_ADATTO: { label: 'Meglio affitto lungo', tone: 'bg-slate-500 text-white' },
};
