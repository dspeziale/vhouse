/**
 * Paginazione e ordinamento lato server per le tabelle (componente DataTable).
 * Parametri: page (da 1), pageSize (default 25, max 100), sort (colonna consentita), dir (asc|desc).
 */
export const DEFAULT_PAGE_SIZE = 25;

export interface Paging<S extends string> {
  page: number;
  pageSize: number;
  skip: number;
  sort: S;
  dir: 'asc' | 'desc';
}

export function parsePaging<S extends string>(
  params: URLSearchParams,
  allowedSorts: readonly S[],
  defaultSort: S,
  defaultDir: 'asc' | 'desc' = 'desc'
): Paging<S> {
  const page = Math.max(1, Math.floor(Number(params.get('page')) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params.get('pageSize')) || DEFAULT_PAGE_SIZE)));
  const sortParam = params.get('sort') as S | null;
  const sort = sortParam && allowedSorts.includes(sortParam) ? sortParam : defaultSort;
  const dirParam = params.get('dir');
  const dir = dirParam === 'asc' || dirParam === 'desc' ? dirParam : sortParam ? 'asc' : defaultDir;
  return { page, pageSize, skip: (page - 1) * pageSize, sort, dir };
}

/** Ordina e pagina un elenco già calcolato in memoria (per i dati aggregati che non stanno in una tabella). */
export function paginateInMemory<T, S extends string>(
  rows: T[],
  paging: Paging<S>,
  value: (row: T, key: S) => string | number | null | undefined
): { rows: T[]; total: number } {
  const factor = paging.dir === 'asc' ? 1 : -1;
  const sorted = [...rows].sort((a, b) => {
    const va = value(a, paging.sort);
    const vb = value(b, paging.sort);
    // i valori mancanti vanno sempre in fondo
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === 'string' || typeof vb === 'string') return String(va).localeCompare(String(vb), 'it') * factor;
    return (va - vb) * factor;
  });
  return { rows: sorted.slice(paging.skip, paging.skip + paging.pageSize), total: rows.length };
}
