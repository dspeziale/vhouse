import type { Valuation } from './valuation';

/** quanto vicino al massimo conta come "al limite": entro il 5% */
const NEAR = 0.95;

/** Scale di valutazione (€/m²) come nelle barre: OMI o da annunci, accordo, venduti reali, annunci attivi. */
export function valuationScales(v: Valuation): { key: string; label: string; min: number; max: number }[] {
  const out: { key: string; label: string; min: number; max: number }[] = [];
  const rent = v.kind === 'AFFITTO';
  if (v.omi) out.push({ key: 'omi', label: v.omi.source === 'ANNUNCI' ? 'Da annunci' : rent ? 'OMI locazione' : 'OMI', min: v.omi.minSqm, max: v.omi.maxSqm });
  if (v.accordo) out.push({ key: 'acc', label: 'Accordo', min: v.accordo.minSqm, max: v.accordo.maxSqm });
  if (v.sold && v.sold.p75Sqm > v.sold.p25Sqm) out.push({ key: 'sold', label: 'Venduti reali', min: v.sold.p25Sqm, max: v.sold.p75Sqm });
  if (v.asking && v.asking.p75Sqm > v.asking.p25Sqm)
    out.push({ key: 'ask', label: 'Annunci attivi', min: v.asking.p25Sqm * v.asking.ratio, max: v.asking.p75Sqm * v.asking.ratio });
  return out;
}

/**
 * OFF SCALE: il prezzo al m² è al limite alto (entro il 5% dal massimo) o oltre il massimo di tutte le scale disponibili
 * (almeno due). Restituisce di quanto supera, in media, i massimi (negativo se è appena sotto), o null.
 */
export function offScale(v: Valuation | null | undefined): { overPct: number; scales: number } | null {
  if (!v || !v.surfaceSqm || !v.askingPrice) return null;
  const sqm = v.askingPrice / v.surfaceSqm;
  const scales = valuationScales(v).filter((s) => s.max > 0);
  if (scales.length < 2 || !scales.every((s) => sqm >= s.max * NEAR)) return null;
  const overPct = Math.round((scales.reduce((t, s) => t + sqm / s.max - 1, 0) / scales.length) * 100);
  return { overPct, scales: scales.length };
}
