'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Paginazione lato client per le liste già caricate in memoria (25 righe per pagina).
 * Uso:
 *   const pg = usePaged(items);
 *   {pg.items.map(...)}
 *   <Pager {...pg} />
 * Quando la lista cambia (filtri) si torna alla prima pagina.
 * Se si passa resetKey (es. la stringa dei filtri) si torna alla prima pagina solo quando cambia quella,
 * così un aggiornamento della lista (stato modificato, preferito, ricarica) non fa perdere la pagina.
 */
export function usePaged<T>(all: T[] | null | undefined, pageSize = 25, resetKey?: string) {
  const list = useMemo(() => all ?? [], [all]);
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  // filtri cambiati: si riparte dalla prima pagina
  // (aggiornamento durante il render, come suggerito da React, invece di un effetto)
  const resetOn: unknown = resetKey === undefined ? list : resetKey;
  const [prevResetOn, setPrevResetOn] = useState(resetOn);
  if (prevResetOn !== resetOn) {
    setPrevResetOn(resetOn);
    setPage(1);
  }
  const current = Math.min(page, pages);
  const items = useMemo(() => list.slice((current - 1) * pageSize, current * pageSize), [list, current, pageSize]);
  return { items, page: current, pages, total: list.length, pageSize, setPage };
}

export default function Pager({
  page,
  pages,
  total,
  pageSize,
  setPage,
  className = '',
}: {
  page: number;
  pages: number;
  total: number;
  pageSize: number;
  setPage: (p: number) => void;
  className?: string;
}) {
  if (total <= pageSize) return null;
  const go = (p: number) => {
    setPage(Math.max(1, Math.min(pages, p)));
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // numeri vicini alla pagina corrente, più la prima e l'ultima
  const nums = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 py-2 text-xs text-slate-500 ${className}`}>
      <span>
        {from}–{to} di {total.toLocaleString('it-IT')}
      </span>
      <div className="flex items-center gap-1">
        <button onClick={() => go(page - 1)} disabled={page <= 1} className="rounded-lg border border-slate-200 bg-white p-1 disabled:opacity-40" aria-label="Pagina precedente">
          <ChevronLeft className="h-4 w-4" />
        </button>
        {nums.map((n, i) => (
          <span key={n} className="flex items-center gap-1">
            {i > 0 && n - nums[i - 1] > 1 && <span className="px-0.5">…</span>}
            <button
              onClick={() => go(n)}
              className={`min-w-[28px] rounded-lg border px-2 py-0.5 ${n === page ? 'border-slate-900 bg-slate-900 font-bold text-white' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
            >
              {n}
            </button>
          </span>
        ))}
        <button onClick={() => go(page + 1)} disabled={page >= pages} className="rounded-lg border border-slate-200 bg-white p-1 disabled:opacity-40" aria-label="Pagina successiva">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
