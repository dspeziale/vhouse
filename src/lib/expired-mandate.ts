/**
 * Incarichi scaduti (indicazione di Vito, 12/12/2026): un annuncio di agenzia che sparisce, e non ricompare,
 * dopo circa 90, 120 o 180 giorni online (anche 10-20 giorni dopo) è probabilmente un incarico di vendita scaduto.
 */
export const EXPIRED_MANDATE_BANDS: [number, number, number][] = [
  // [scadenza tipica, da giorni, a giorni]
  [90, 88, 110],
  [120, 118, 140],
  [180, 178, 200],
];

/** Scadenza tipica (90, 120, 180) se i giorni online cadono in una delle fasce, altrimenti null. */
export function expiredMandate(p: { advertiserType: string; status: string; daysOnMarket: number }): number | null {
  if (p.advertiserType !== 'AGENZIA' || p.status !== 'REMOVED') return null;
  const b = EXPIRED_MANDATE_BANDS.find(([, from, to]) => p.daysOnMarket >= from && p.daysOnMarket <= to);
  return b ? b[0] : null;
}
