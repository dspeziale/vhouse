'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Megaphone } from 'lucide-react';
import Pager, { usePaged } from '@/components/Pager';

interface Row {
  kind: 'ZONA' | 'COMUNE';
  key: string;
  name: string | null;
  quartiere: string | null;
  omi: [number, number] | null;
  count: number;
  medianSqm: number;
  p25Sqm: number;
  p75Sqm: number;
  realSqm: number;
  minSqm: number;
  maxSqm: number;
  reliable: boolean;
}

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;

/**
 * Quotazioni calcolate dai prezzi richiesti negli annunci, accanto a quelle OMI.
 * Dove l'OMI manca vengono usate nella valutazione degli immobili.
 */
export default function AskingQuotesPanel() {
  const [data, setData] = useState<{ rows: Row[]; ratio: number; ratioZones: number } | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    fetch('/api/omi/annunci')
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData({ rows: [], ratio: 0.88, ratioZones: 0 }));
  }, []);

  const list = useMemo(
    () =>
      (data?.rows || []).filter(
        (r) => (!onlyMissing || !r.omi) && (!q || `${r.key} ${r.name || ''} ${r.quartiere || ''}`.toLowerCase().includes(q.toLowerCase()))
      ),
    [data, onlyMissing, q]
  );
  const pg = usePaged(list);

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
        <Megaphone className="h-4 w-4 text-sky-600" /> Quotazioni da annunci
      </h2>
      <p className="mt-1 max-w-4xl text-xs leading-relaxed text-slate-500">
        Per ogni zona OMI di Roma e per ogni comune fuori Roma: prezzo richiesto al m² negli annunci residenziali in vendita (mediana e metà centrale), poi corretto per lo sconto
        medio tra richiesta e atti
        {data ? ` (si paga in media il ${Math.round((1 - data.ratio) * 100)}% in meno di quanto si chiede${data.ratioZones ? `, misurato su ${data.ratioZones} zone` : ''})` : ''}.
        Dove l’OMI manca, questa forchetta entra nella valutazione degli immobili; dove c’è, compare come terzo riferimento accanto a OMI e atti.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Zona, quartiere o comune" className="w-56 rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none" />
        <label className="flex items-center gap-1 text-xs text-slate-600">
          <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> solo dove manca l’OMI
        </label>
      </div>
      {!data ? (
        <div className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Calcolo…
        </div>
      ) : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Zona / comune</th>
                  <th className="px-3 py-2 text-right">Annunci</th>
                  <th className="px-3 py-2 text-right">Richiesta mediana</th>
                  <th className="px-3 py-2 text-right">Da annunci (realistica)</th>
                  <th className="px-3 py-2 text-right">OMI ufficiale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pg.items.map((r) => (
                  <tr key={`${r.kind}:${r.key}`}>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900">
                        {r.kind === 'ZONA' ? `${r.key}${r.quartiere ? ` · ${r.quartiere}` : ''}` : r.key}
                      </div>
                      <div className="text-[11px] text-slate-500">{r.kind === 'ZONA' ? r.name : 'comune (tutte le zone)'}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {r.count}
                      {!r.reliable && <span className="ml-1 text-[10px] text-amber-600">pochi</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{eur(r.medianSqm)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {eur(r.minSqm)} – {eur(r.maxSqm)}
                      <div className="text-[10px] font-normal text-slate-500">valore centrale {eur(r.realSqm)}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {r.omi ? `${eur(r.omi[0])} – ${eur(r.omi[1])}` : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">manca: si usano gli annunci</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...pg} />
        </>
      )}
    </section>
  );
}
