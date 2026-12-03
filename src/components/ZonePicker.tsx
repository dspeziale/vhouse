'use client';

import { useEffect, useId, useState } from 'react';
import { Check } from 'lucide-react';

let namesCache: string[] | null = null;
let namesPromise: Promise<string[]> | null = null;

/** Nomi di quartiere (caricati una volta per pagina). */
export function useZoneNames(initial?: string[]): string[] {
  const [names, setNames] = useState<string[]>(initial || namesCache || []);
  useEffect(() => {
    if (initial?.length || namesCache) return;
    namesPromise ||= fetch('/api/zone-names')
      .then((r) => (r.ok ? r.json() : { names: [] }))
      .then((d) => (namesCache = d.names || []));
    let cancelled = false;
    namesPromise.then((n) => !cancelled && setNames(n)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initial]);
  return names;
}

/**
 * Scelta del quartiere di un immobile: si scrive o si sceglie dall'elenco. Con "anche per gli altri sulla stessa via"
 * il quartiere vale per tutti gli immobili senza quartiere della via (e la via viene ricordata per i prossimi annunci).
 */
export default function ZonePicker({
  propertyId,
  initial = '',
  sameStreet = 0,
  streetLabel,
  names: namesProp,
  onSaved,
  compact = false,
}: {
  propertyId: string;
  initial?: string;
  sameStreet?: number;
  streetLabel?: string | null;
  names?: string[];
  onSaved: (quartiere: string, others: number) => void;
  compact?: boolean;
}) {
  const names = useZoneNames(namesProp);
  const listId = useId();
  const [value, setValue] = useState(initial);
  const [applyToStreet, setApplyToStreet] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const q = value.trim();
    if (!q) return setError('Scrivi o scegli un quartiere');
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/properties/${propertyId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quartiere: q, applyToStreet: applyToStreet && (sameStreet > 1 || sameStreet === -1) }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || 'Salvataggio non riuscito');
    onSaved(q, d.zone?.others || 0);
  }

  return (
    <div className={compact ? 'flex flex-wrap items-center gap-1.5' : 'space-y-1.5'}>
      <div className="flex gap-1.5">
        <input
          list={listId}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          placeholder="Quartiere (es. Garbatella)"
          className="w-48 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0B192C] focus:border-teal-600 focus:outline-none"
        />
        <datalist id={listId}>
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button onClick={save} disabled={busy} className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50">
          <Check className="h-3.5 w-3.5" /> {busy ? '…' : 'Assegna'}
        </button>
      </div>
      {(sameStreet > 1 || sameStreet === -1) && (
        <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <input type="checkbox" className="accent-teal-600" checked={applyToStreet} onChange={(e) => setApplyToStreet(e.target.checked)} />
          {sameStreet === -1
            ? 'anche per gli altri immobili senza quartiere sulla stessa via'
            : `anche per gli altri ${sameStreet - 1} immobili${streetLabel ? ` in ${streetLabel}` : ' sulla stessa via'}`}
        </label>
      )}
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
    </div>
  );
}
