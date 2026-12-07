'use client';

import { useEffect, useMemo, useState } from 'react';
import { Droplets, Loader2, Search } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';

interface Zone {
  zone: string;
  name: string | null;
  quartiere: string | null;
  forSale: number;
  sold12m: number;
  indexPct: number | null;
  medianDeedSqm: number | null;
  realisticPct: number | null;
  level: 'LIQUIDA' | 'MEDIA' | 'POCO_LIQUIDA' | 'DATI_INSUFFICIENTI';
  note: string;
  rotation: {
    score: number | null;
    level: 'ALTA' | 'MEDIA' | 'BASSA' | 'DATI_INSUFFICIENTI';
    salesRank: number | null;
    zonesRanked: number;
    exited: number;
    turnoverPct: number | null;
    medianDaysToExit: number | null;
  };
}

const ROT_UI: Record<Zone['rotation']['level'], { label: string; tone: string }> = {
  ALTA: { label: 'Alta', tone: 'bg-emerald-100 text-emerald-800' },
  MEDIA: { label: 'Media', tone: 'bg-amber-100 text-amber-800' },
  BASSA: { label: 'Bassa', tone: 'bg-rose-100 text-rose-800' },
  DATI_INSUFFICIENTI: { label: '—', tone: 'bg-slate-100 text-slate-500' },
};

const LEVEL_UI: Record<Zone['level'], { label: string; tone: string }> = {
  LIQUIDA: { label: 'Liquida', tone: 'bg-emerald-100 text-emerald-800' },
  MEDIA: { label: 'Media', tone: 'bg-amber-100 text-amber-800' },
  POCO_LIQUIDA: { label: 'Poco liquida', tone: 'bg-rose-100 text-rose-800' },
  DATI_INSUFFICIENTI: { label: 'Dati insufficienti', tone: 'bg-slate-100 text-slate-500' },
};

export default function LiquiditaPage() {
  const [zones, setZones] = useState<Zone[] | null>(null);
  const [q, setQ] = useState('');
  const [onlyReliable, setOnlyReliable] = useState(true);
  const [sort, setSort] = useState<'indice' | 'rotazione'>('indice');

  useEffect(() => {
    fetch('/api/liquidita')
      .then((r) => r.json())
      .then((j) => setZones(j.zones || []))
      .catch(() => setZones([]));
  }, []);

  const list = useMemo(
    () =>
      (zones || []).filter(
        (z) =>
          (!onlyReliable || z.level !== 'DATI_INSUFFICIENTI') &&
          (!q || `${z.zone} ${z.name || ''} ${z.quartiere || ''}`.toLowerCase().includes(q.toLowerCase()))
      ).sort((a, b) => (sort === 'rotazione' ? (b.rotation?.score ?? -1) - (a.rotation?.score ?? -1) : (b.indexPct ?? -1) - (a.indexPct ?? -1))),
    [zones, q, onlyReliable, sort]
  );
  const pg = usePaged(list);

  return (
    <AppShell title="Liquidità delle zone" subtitle="Quanto si vende rispetto a quanto è in vendita, zona per zona">
      <div className="space-y-5">
        <section className="relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg sm:p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-sky-500/25 blur-3xl" />
          <h2 className="relative flex items-center gap-2 text-lg font-bold text-white">
            <Droplets className="h-5 w-5 text-sky-300" /> Come si legge
          </h2>
          <p className="relative mt-1.5 max-w-4xl text-[13px] leading-relaxed text-slate-300">
            <strong className="text-white">Indice di liquidità</strong> = compravendite dell’ultimo anno (atti) ÷ immobili residenziali in vendita oggi nella zona OMI.
            50 in vendita e 5 venduti = 10%. Da 50% in su la zona è <strong className="text-white">liquida</strong>, tra 20% e 50% media, sotto 20% poco liquida.
            <strong className="text-white"> Prezzi realistici</strong> = quota di annunci con €/m² non oltre il 10% sopra il prezzo reale degli atti: se è sotto metà e si vende poco,
            la zona è lavorata male (richieste troppo alte), non illiquida.
            <strong className="text-white"> Rotazione</strong> = dove si vende di più: metà dalla posizione della zona per numero di compravendite dell’ultimo anno, metà dalla
            velocità con cui gli annunci escono dal mercato (venduti o ritirati) negli ultimi mesi. Da 66 su 100 in su rotazione alta, sotto 33 bassa.
          </p>
          <p className="relative mt-2 text-[12px] text-slate-400">
            Gli annunci contati sono quelli che vHouse conosce (non tutto il mercato), quindi l’indice tende a essere più alto del reale; gli atti sono quelli caricati.
          </p>
        </section>

        <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 px-2 py-1">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Zona, quartiere, codice OMI" className="w-56 text-xs outline-none" />
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            {(['indice', 'rotazione'] as const).map((v) => (
              <button key={v} onClick={() => setSort(v)} className={`rounded-lg px-3 py-1 ${sort === v ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}>
                {v === 'indice' ? 'Ordina per liquidità' : 'Ordina per rotazione'}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1 text-xs text-slate-600">
            <input type="checkbox" checked={onlyReliable} onChange={(e) => setOnlyReliable(e.target.checked)} /> solo zone con dati sufficienti
          </label>
        </section>

        {!zones ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Calcolo…
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Zona OMI</th>
                  <th className="px-3 py-2 text-right">In vendita</th>
                  <th className="px-3 py-2 text-right">Venduti in 12 mesi</th>
                  <th className="px-3 py-2 text-right">Indice</th>
                  <th className="px-3 py-2 text-right">Prezzo reale €/m²</th>
                  <th className="px-3 py-2 text-right">Prezzi realistici</th>
                  <th className="px-3 py-2">Rotazione</th>
                  <th className="px-3 py-2">Giudizio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pg.items.map((z) => (
                  <tr key={z.zone} className="align-top">
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900">
                        {z.zone} {z.quartiere ? `· ${z.quartiere}` : ''}
                      </div>
                      {z.name && <div className="text-[11px] text-slate-500">{z.name}</div>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{z.forSale}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{z.sold12m}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{z.indexPct !== null ? `${z.indexPct}%` : '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{z.medianDeedSqm ? z.medianDeedSqm.toLocaleString('it-IT') : '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{z.realisticPct !== null ? `${z.realisticPct}%` : '—'}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${ROT_UI[z.rotation?.level ?? 'DATI_INSUFFICIENTI'].tone}`}>
                        {ROT_UI[z.rotation?.level ?? 'DATI_INSUFFICIENTI'].label}
                        {z.rotation?.score != null ? ` · ${z.rotation.score}` : ''}
                      </span>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {z.rotation?.salesRank ? `${z.rotation.salesRank}ª per vendite su ${z.rotation.zonesRanked}` : ''}
                        {z.rotation?.turnoverPct != null ? ` · escono ${z.rotation.turnoverPct}% l’anno` : ''}
                        {z.rotation?.medianDaysToExit != null ? ` · ${z.rotation.medianDaysToExit} gg mediani` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${LEVEL_UI[z.level].tone}`}>{LEVEL_UI[z.level].label}</span>
                      <div className="mt-1 max-w-xs text-[11px] text-slate-500">{z.note}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager {...pg} className="border-t border-slate-100 px-3" />
          </div>
        )}
      </div>
    </AppShell>
  );
}
