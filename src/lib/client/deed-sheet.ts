'use client';

/**
 * Lettura nel browser di un file di atti di compravendita (.xlsx, .xls, .csv).
 * Restituisce intestazioni e righe; la corrispondenza colonna → campo si propone in automatico
 * e si può correggere prima dell'invio. Al server arrivano solo i valori delle colonne scelte.
 */
export interface ParsedSheet {
  fileName: string;
  headers: string[];
  rows: string[][];
}

// prima regola che corrisponde vince; l'ordine conta (es. "consistenza mq" è superficie, non vani)
export const DEED_COLUMN_GUESS: [string, RegExp][] = [
  ['deedDate', /data.*(atto|stipula|rogito|trascriz|compravend)|^data$|^date$|^mese|periodo|anno.?mese|mese.?anno/i],
  ['civic', /civico|^n\.?\s*civ|^numero$/i],
  ['address', /indirizzo|^via$|ubicazione|toponimo|address/i],
  ['comune', /^comune|municipality|citt[aà]/i],
  ['cap', /^cap$|codice postale|postal/i],
  ['zone', /zona|quartiere|microzona|^area$/i],
  ['surfaceSqm', /superficie|^mq|metri quadr|consistenza.*mq|sqm|m²/i],
  ['rooms', /vani|locali|^consistenza$|rooms/i],
  ['cadastralCategory', /categoria|cat\.?\s*catast|^cat$/i],
  ['floor', /piano|floor/i],
  ['price', /prezzo|corrispettivo|valore|importo|price/i],
  ['notes', /note|descrizione|tipologia/i],
];

export async function parseSheet(file: File): Promise<ParsedSheet> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: false, raw: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws || !ws['!ref']) throw new Error('Il file non contiene fogli leggibili');
  const all = XLSX.utils.sheet_to_json<(string | number)[]>(ws, { header: 1, raw: false, defval: '', blankrows: false });
  // la riga d'intestazione è la prima con almeno 3 celle piene (salta titoli e righe vuote iniziali)
  const headerIdx = Math.max(0, all.findIndex((r) => r.filter((c) => String(c).trim()).length >= 3));
  const headers = (all[headerIdx] || []).map((h) => String(h).trim());
  const rows = all
    .slice(headerIdx + 1)
    .map((r) => headers.map((_, i) => String(r[i] ?? '').trim()))
    .filter((r) => r.some(Boolean));
  return { fileName: file.name, headers, rows };
}

/** Proposta automatica: campo → indice della colonna (o -1). */
export function guessMapping(headers: string[]): Record<string, number> {
  const used = new Set<number>();
  const map: Record<string, number> = {};
  for (const [key, re] of DEED_COLUMN_GUESS) {
    const i = headers.findIndex((h, idx) => !used.has(idx) && re.test(h));
    map[key] = i;
    if (i >= 0) used.add(i);
  }
  return map;
}
