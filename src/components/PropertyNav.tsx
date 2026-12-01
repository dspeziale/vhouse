'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { readNavList } from '@/lib/client/property-nav';

/**
 * Frecce ← → per passare all'immobile precedente o successivo senza tornare alla lista:
 * stesso ordine dell'ultima ricerca (di norma per Score), altrimenti la classifica per Score.
 * Funzionano anche con i tasti freccia della tastiera.
 */
export default function PropertyNav({ id, contract }: { id: string; contract: string }) {
  const router = useRouter();
  const [nav, setNav] = useState<{ ids: string[]; label: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      const saved = readNavList();
      if (saved?.ids.includes(id)) {
        setNav({ ids: saved.ids, label: saved.label });
        return;
      }
      fetch(`/api/properties/ranking?contract=${contract}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && d?.ids?.includes(id)) setNav({ ids: d.ids, label: 'ordinati per Score' });
        })
        .catch(() => {});
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [id, contract]);

  const idx = nav ? nav.ids.indexOf(id) : -1;
  const prev = idx > 0 ? nav!.ids[idx - 1] : null;
  const next = nav && idx >= 0 && idx < nav.ids.length - 1 ? nav.ids[idx + 1] : null;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (e.key === 'ArrowLeft' && prev) router.push(`/immobili/${prev}`);
      if (e.key === 'ArrowRight' && next) router.push(`/immobili/${next}`);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, router]);

  if (!nav || idx < 0) return null;
  const btn =
    'inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-30';
  return (
    <div className="flex items-center gap-2">
      <button className={btn} disabled={!prev} onClick={() => prev && router.push(`/immobili/${prev}`)} title="Immobile precedente (←)">
        <ChevronLeft className="h-4 w-4" /> <span className="hidden sm:inline">Precedente</span>
      </button>
      <span className="text-center text-[11px] leading-tight text-slate-300">
        <b className="tabular-nums text-white">
          {(idx + 1).toLocaleString('it-IT')} di {nav.ids.length.toLocaleString('it-IT')}
        </b>
        <span className="block text-[10px] text-slate-400">{nav.label}</span>
      </span>
      <button className={btn} disabled={!next} onClick={() => next && router.push(`/immobili/${next}`)} title="Immobile successivo (→)">
        <span className="hidden sm:inline">Successivo</span> <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
