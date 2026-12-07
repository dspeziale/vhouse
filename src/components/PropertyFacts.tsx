'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { MapPin } from 'lucide-react';

/**
 * Pezzi comuni per presentare un immobile sempre allo stesso modo in tutte le pagine
 * (ricerca, cerca a parole, affari, ritirati, opportunità…): prezzo, zona, misure, indicatori.
 */

export const eur = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '—' : `€${Math.round(n).toLocaleString('it-IT')}`);

/** €/m²: quello salvato o, se manca, prezzo ÷ superficie. */
export function sqmPrice(p: { price: number; surfaceSqm: number; pricePerSqm?: number | null }): number | null {
  if (p.pricePerSqm) return Math.round(p.pricePerSqm);
  return p.surfaceSqm > 0 ? Math.round(p.price / p.surfaceSqm) : null;
}

// ---- etichette delle zone OMI (una sola richiesta per sessione) ----
let labelsPromise: Promise<Record<string, string>> | null = null;
function loadLabels() {
  labelsPromise ||= fetch('/api/omi/labels')
    .then((r) => (r.ok ? r.json() : { labels: {} }))
    .then((j) => (j.labels || {}) as Record<string, string>)
    .catch(() => ({}));
  return labelsPromise;
}
export function useOmiLabels(): Record<string, string> {
  const [labels, setLabels] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    loadLabels().then((l) => alive && setLabels(l));
    return () => {
      alive = false;
    };
  }, []);
  return labels;
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s\-/(])([a-zà-ù])/g, (_, a, b) => a + b.toUpperCase());

/** Riga della zona: quartiere, comune · municipio · zona OMI (codice e nome). */
export function ZoneLine({
  quartiere,
  comune,
  municipio,
  omiZone,
  className = '',
}: {
  quartiere?: string | null;
  comune: string;
  municipio?: string | null;
  omiZone?: string | null;
  className?: string;
}) {
  const labels = useOmiLabels();
  const omiName = omiZone ? labels[omiZone] : '';
  return (
    <p className={`flex min-w-0 items-center gap-1 text-xs text-slate-500 ${className}`}>
      <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" />
      <span className="truncate">
        {quartiere ? `${quartiere}, ${comune}` : comune}
        {municipio ? ` · ${municipio}` : ''}
      </span>
      {omiZone && (
        <span
          className="shrink-0 rounded bg-teal-50 px-1 py-px text-[10px] font-bold text-teal-800"
          title={`Zona OMI ${omiZone}${omiName ? ` — ${titleCase(omiName)}` : ''}`}
        >
          OMI {omiZone}
          {omiName ? <span className="hidden font-semibold sm:inline"> · {titleCase(omiName).slice(0, 28)}</span> : null}
        </span>
      )}
    </p>
  );
}

/** Prezzo con etichetta (Prezzo / Canone mensile / Prezzo base d'asta). */
export function PriceTag({
  price,
  contractType,
  auction = false,
  size = 'lg',
}: {
  price: number;
  contractType?: string | null;
  auction?: boolean;
  size?: 'sm' | 'lg';
}) {
  const rent = contractType === 'AFFITTO';
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{auction ? 'Prezzo base' : rent ? 'Canone mensile' : 'Prezzo'}</p>
      <p className={`${size === 'lg' ? 'text-xl' : 'text-base'} font-extrabold tabular-nums tracking-tight text-[#0B192C]`}>{eur(price)}</p>
    </div>
  );
}

/** Scostamento del prezzo al m² dalla media di zona (verde se sotto). */
export function DeviationBadge({ pct, reference = 'media zona', title }: { pct: number | null | undefined; reference?: string; title?: string }) {
  if (pct == null || !Number.isFinite(pct)) return null;
  const dev = Math.round(pct);
  if (dev === 0) return null;
  return (
    <span className={`rounded-lg px-2 py-1 text-[11px] font-bold tabular-nums ${dev < 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`} title={title}>
      {dev > 0 ? '+' : ''}
      {dev}% {reference}
    </span>
  );
}

/** Le tre misure fisse: superficie, €/m², locali. */
export function KeyFacts({
  surfaceSqm,
  price,
  pricePerSqm,
  rooms,
  contractType,
}: {
  surfaceSqm: number;
  price: number;
  pricePerSqm?: number | null;
  rooms?: number | null;
  contractType?: string | null;
}) {
  const ppsqm = sqmPrice({ price, surfaceSqm, pricePerSqm });
  return (
    <div className="grid grid-cols-3 divide-x divide-slate-100 rounded-xl bg-slate-50 py-2 text-center">
      <div>
        <p className="text-sm font-bold tabular-nums text-slate-800">{surfaceSqm ? `${surfaceSqm} mq` : '—'}</p>
        <p className="text-[10px] text-slate-500">superficie</p>
      </div>
      <div>
        <p className="text-sm font-bold tabular-nums text-slate-800">{eur(ppsqm)}</p>
        <p className="text-[10px] text-slate-500">{contractType === 'AFFITTO' ? 'al mq/mese' : 'al mq'}</p>
      </div>
      <div>
        <p className="text-sm font-bold tabular-nums text-slate-800">{rooms ?? '—'}</p>
        <p className="text-[10px] text-slate-500">locali</p>
      </div>
    </div>
  );
}

/** Versione in una riga delle misure, per gli elenchi compatti. */
export function KeyFactsInline({
  surfaceSqm,
  price,
  pricePerSqm,
  rooms,
  contractType,
}: {
  surfaceSqm: number;
  price: number;
  pricePerSqm?: number | null;
  rooms?: number | null;
  contractType?: string | null;
}) {
  const ppsqm = sqmPrice({ price, surfaceSqm, pricePerSqm });
  return (
    <span className="text-xs tabular-nums text-slate-500">
      {surfaceSqm ? `${surfaceSqm} mq` : '—'} · {eur(ppsqm)}
      {contractType === 'AFFITTO' ? '/mq mese' : '/mq'}
      {rooms ? ` · ${rooms} locali` : ''}
    </span>
  );
}

export type BadgeTone = 'teal' | 'green' | 'amber' | 'orange' | 'rose' | 'sky' | 'indigo' | 'violet' | 'slate' | 'dark';
const TONES: Record<BadgeTone, string> = {
  teal: 'bg-teal-50 text-teal-800',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-100 text-amber-800',
  orange: 'bg-orange-100 text-orange-800',
  rose: 'bg-rose-50 text-rose-700',
  sky: 'bg-sky-50 text-sky-700',
  indigo: 'bg-indigo-50 text-indigo-700',
  violet: 'bg-violet-600 text-white',
  slate: 'bg-slate-100 text-slate-700',
  dark: 'bg-[#0B192C] text-white',
};

/** Etichetta uniforme (tipologia, affitto, privato, asta, ribassato…). */
export function Badge({ tone = 'slate', children, title }: { tone?: BadgeTone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${TONES[tone]}`}>
      {children}
    </span>
  );
}
