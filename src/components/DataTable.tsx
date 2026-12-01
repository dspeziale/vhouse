'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, SearchX } from 'lucide-react';

/**
 * Tabella con paginazione e ordinamento lato server: 25 righe per pagina.
 * L'endpoint riceve page, pageSize, sort, dir (+ i parametri della pagina) e risponde { [dataKey]: righe, total }.
 * Con `rows` al posto di `endpoint` lavora su dati già in memoria (es. un'anteprima appena calcolata).
 */
export interface Column<T> {
  key: string;
  label: ReactNode;
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  className?: string;
  render: (row: T) => ReactNode;
  /** valore per l'ordinamento in modalità locale (rows) */
  sortValue?: (row: T) => string | number | null | undefined;
}

export const PAGE_SIZE = 25;

export default function DataTable<T>({
  columns,
  endpoint,
  params,
  rows: localRows,
  dataKey = 'rows',
  rowKey,
  defaultSort,
  emptyText = 'Nessun dato',
  reloadKey = 0,
  onData,
  maxHeightClass,
  dense = false,
}: {
  columns: Column<T>[];
  endpoint?: string;
  /** parametri aggiuntivi: se cambiano si torna alla prima pagina */
  params?: Record<string, string | undefined>;
  rows?: T[];
  dataKey?: string;
  rowKey: (row: T) => string;
  defaultSort: { key: string; dir: 'asc' | 'desc' };
  emptyText?: string;
  reloadKey?: number;
  /** riceve l'intera risposta del server (per conteggi o dati aggiuntivi) */
  onData?: (data: Record<string, unknown>) => void;
  maxHeightClass?: string;
  dense?: boolean;
}) {
  const [sort, setSort] = useState(defaultSort);
  const [page, setPage] = useState(1);
  const [remote, setRemote] = useState<{ rows: T[]; total: number }>({ rows: [], total: 0 });
  const [loading, setLoading] = useState(Boolean(endpoint));
  const paramsKey = JSON.stringify(params || {});

  // nuovi filtri o nuovo ordinamento: si riparte dalla prima pagina
  const [lastKey, setLastKey] = useState(paramsKey);
  if (lastKey !== paramsKey) {
    setLastKey(paramsKey);
    setPage(1);
  }

  useEffect(() => {
    if (!endpoint) return;
    let cancelled = false;
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(JSON.parse(paramsKey) as Record<string, string | undefined>)) if (v) q.set(k, v);
    q.set('page', String(page));
    q.set('pageSize', String(PAGE_SIZE));
    q.set('sort', sort.key);
    q.set('dir', sort.dir);
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`${endpoint}${endpoint.includes('?') ? '&' : '?'}${q.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (cancelled || !d) return;
          setRemote({ rows: (d[dataKey] || []) as T[], total: Number(d.total ?? (d[dataKey] || []).length) });
          onData?.(d);
        })
        .catch(() => {})
        .finally(() => !cancelled && setLoading(false));
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // onData è un callback della pagina: non deve far ripartire la richiesta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, paramsKey, page, sort, dataKey, reloadKey]);

  const local = useMemo(() => {
    if (!localRows) return null;
    const col = columns.find((c) => c.key === sort.key);
    const factor = sort.dir === 'asc' ? 1 : -1;
    const sorted = col?.sortValue
      ? [...localRows].sort((a, b) => {
          const va = col.sortValue!(a);
          const vb = col.sortValue!(b);
          if (va == null) return 1;
          if (vb == null) return -1;
          return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'it')) * factor;
        })
      : localRows;
    return { rows: sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: localRows.length };
  }, [localRows, columns, sort, page]);

  const { rows, total } = local ?? remote;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, page * PAGE_SIZE);

  function toggleSort(c: Column<T>) {
    if (!c.sortable) return;
    setSort((s) => (s.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'desc' }));
    setPage(1);
  }

  // numeri di pagina compatti: 1 … 4 5 6 … 12
  const pageList = useMemo(() => {
    const set = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
    const sorted = [...set].sort((a, b) => a - b);
    const out: (number | '…')[] = [];
    sorted.forEach((p, i) => {
      if (i > 0 && p - (sorted[i - 1] as number) > 1) out.push('…');
      out.push(p);
    });
    return out;
  }, [page, pages]);

  const cell = dense ? 'px-3 py-2' : 'px-4 py-2.5';
  const alignCls = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');

  return (
    <div>
      <div className={`overflow-auto ${maxHeightClass || ''}`}>
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((c) => {
                const active = sort.key === c.key;
                return (
                  <th key={c.key} className={`${cell} ${alignCls(c.align)} ${c.className || ''} font-semibold`}>
                    {c.sortable ? (
                      <button
                        onClick={() => toggleSort(c)}
                        className={`inline-flex items-center gap-1 uppercase tracking-wide transition hover:text-[#0B192C] ${active ? 'text-teal-700' : ''}`}
                        title="Ordina"
                      >
                        {c.label}
                        {active ? sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ArrowUpDown className="h-3 w-3 opacity-40" />}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className={`divide-y divide-slate-100 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            {rows.map((r) => (
              <tr key={rowKey(r)} className="hover:bg-teal-50/40">
                {columns.map((c) => (
                  <td key={c.key} className={`${cell} ${alignCls(c.align)} ${c.className || ''}`}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && rows.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-xs text-slate-500">
            <SearchX className="h-6 w-6 text-slate-300" />
            {emptyText}
          </div>
        )}
      </div>

      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
          <span className="tabular-nums">
            {from}–{to} di <strong className="text-slate-700">{total.toLocaleString('it-IT')}</strong>
          </span>
          {pages > 1 && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="rounded-lg border border-slate-200 p-1.5 hover:border-teal-500 hover:text-teal-700 disabled:opacity-40"
                title="Pagina precedente"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              {pageList.map((p, i) =>
                p === '…' ? (
                  <span key={`gap-${i}`} className="px-1">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`min-w-[28px] rounded-lg px-2 py-1 font-bold tabular-nums ${p === page ? 'bg-teal-600 text-white' : 'hover:bg-slate-100'}`}
                  >
                    {p}
                  </button>
                )
              )}
              <button
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                disabled={page === pages}
                className="rounded-lg border border-slate-200 p-1.5 hover:border-teal-500 hover:text-teal-700 disabled:opacity-40"
                title="Pagina successiva"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
