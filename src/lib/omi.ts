/**
 * Quotazioni OMI (Osservatorio del Mercato Immobiliare, Agenzia delle Entrate): escono due volte l'anno.
 * Il 1° semestre (S1) viene pubblicato in autunno, il 2° (S2) in primavera dell'anno dopo.
 */

/** Semestre OMI più recente che ci si aspetta pubblicato a una certa data. */
export function currentOmiSemester(date = new Date()): string {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  // da ottobre: S1 dell'anno; da aprile: S2 dell'anno prima; prima di aprile: S1 dell'anno prima
  if (m >= 10) return `${y}-S1`;
  if (m >= 4) return `${y - 1}-S2`;
  return `${y - 1}-S1`;
}

/** Semestri selezionabili a partire da quello corrente (es. "2026-S1"): il successivo e i precedenti. */
export function omiSemesterOptions(current: string, count = 6): string[] {
  let [y, s] = current.split('-S').map(Number);
  const out = [s === 1 ? `${y}-S2` : `${y + 1}-S1`];
  for (let i = 0; i < count; i++) {
    out.push(`${y}-S${s}`);
    if (s === 2) s = 1;
    else {
      s = 2;
      y--;
    }
  }
  return out;
}

export function omiSemesterLabel(s: string | null | undefined): string {
  if (!s) return '—';
  const [y, n] = s.split('-S');
  return `${n === '1' ? '1°' : '2°'} sem. ${y}`;
}

export const normZoneName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Numero scritto all'italiana o all'inglese ("1.850", "1850,5", "€ 2.300") → numero, o null. */
export function parseEuro(v: string | number | null | undefined): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  let s = v.replace(/[€\s]/g, '');
  if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}
