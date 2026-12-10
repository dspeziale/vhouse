/** Esito degli immobili usciti dal mercato: tipi ed etichette (sicuri lato client). */

export type ExitOutcome = 'VENDUTO' | 'PROBABILE_VENDUTO' | 'INCERTO' | 'PROBABILE_INVENDUTO';

export interface ExitReason {
  /** +1 verso venduto, -1 verso non venduto, 0 neutro */
  sign: 1 | -1 | 0;
  text: string;
}

export const EXIT_LABEL: Record<ExitOutcome, { label: string; short: string; tone: string }> = {
  VENDUTO: { label: 'Venduto', short: 'Venduto', tone: 'bg-emerald-600 text-white' },
  PROBABILE_VENDUTO: { label: 'Probabilmente venduto', short: 'Prob. venduto', tone: 'bg-emerald-100 text-emerald-800' },
  INCERTO: { label: 'Esito incerto', short: 'Incerto', tone: 'bg-slate-200 text-slate-700' },
  PROBABILE_INVENDUTO: { label: 'Probabilmente NON venduto', short: 'Non venduto', tone: 'bg-rose-600 text-white' },
};

/** Etichetta dell'esito secondo il contratto: per gli affitti "affittato" al posto di "venduto". */
export function exitLabel(outcome: ExitOutcome, contract?: string | null): { label: string; short: string; tone: string } {
  const l = EXIT_LABEL[outcome];
  if (contract !== 'AFFITTO') return l;
  const sw = (t: string) => t.replace(/Venduto/g, 'Affittato').replace(/venduto/g, 'affittato');
  return { ...l, label: sw(l.label), short: sw(l.short) };
}
