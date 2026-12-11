'use client';

import { useEffect, useMemo, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { Panel, inputCls } from '@/components/crm/ui';
import { NOTIFICATION_TYPES, type NewListingFilters, type NotificationPrefs } from '@/lib/notification-prefs';

const PROPERTY_TYPES: [string, string][] = [
  ['APPARTAMENTO', 'Appartamento'],
  ['ATTICO', 'Attico'],
  ['VILLA', 'Villa'],
  ['VILLINO', 'Villino'],
  ['LOFT', 'Loft'],
  ['UFFICIO', 'Ufficio'],
  ['NEGOZIO', 'Negozio'],
  ['STABILE', 'Stabile'],
  ['TERRENO', 'Terreno'],
  ['ALTRO', 'Altro'],
];

interface LocationsData {
  regioni: { name: string }[];
  propertyComuni: { name: string; count: number }[];
  propertyZones: { name: string; count: number }[];
}

const chip = (on: boolean) =>
  `rounded-full px-3 py-1 text-xs font-bold transition ${on ? 'bg-teal-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`;

/** Impostazioni → Notifiche: cosa inviare, quando, e quali nuovi annunci di Immobiliare.it segnalare. */
export default function NotificationPrefsPanel() {
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [loc, setLoc] = useState<LocationsData | null>(null);
  const [zoneInput, setZoneInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/notification-prefs')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        setPrefs(d.prefs);
        setSaved(JSON.stringify(d.prefs));
      })
      .catch(() => {});
    fetch('/api/locations')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && d && setLoc(d))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const zoneOptions = useMemo(() => {
    if (!loc) return [];
    const names = [...loc.propertyComuni, ...loc.propertyZones].filter((z) => z.name).sort((a, b) => b.count - a.count).map((z) => z.name);
    return [...new Set(names)];
  }, [loc]);

  if (!prefs) {
    return (
      <Panel title="Notifiche: cosa ricevere" icon={BellRing}>
        <p className="text-xs text-slate-500">Caricamento…</p>
      </Panel>
    );
  }

  const nl = prefs.newListings;
  const setNl = (patch: Partial<NewListingFilters>) => setPrefs({ ...prefs, newListings: { ...nl, ...patch } });
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const numField = (key: keyof NewListingFilters, label: string, placeholder: string) => (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</span>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        className={inputCls}
        placeholder={placeholder}
        value={(nl[key] as number | null) ?? ''}
        onChange={(e) => setNl({ [key]: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) } as Partial<NewListingFilters>)}
      />
    </label>
  );
  const addZone = (z: string) => {
    const v = z.trim();
    if (v && !nl.zone.some((x) => x.toLowerCase() === v.toLowerCase())) setNl({ zone: [...nl.zone, v] });
    setZoneInput('');
  };
  const dirty = JSON.stringify(prefs) !== saved;

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/notification-prefs', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefs }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setPrefs(d.prefs);
      setSaved(JSON.stringify(d.prefs));
      setMsg({ text: 'Preferenze salvate: valgono per le prossime notifiche.', ok: true });
    } else setMsg({ text: d.error || 'Salvataggio non riuscito', ok: false });
  }

  return (
    <Panel title="Notifiche: cosa ricevere" icon={BellRing}>
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Nuovi annunci */}
        <section className="space-y-4">
          <label className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
            <input type="checkbox" className="mt-0.5 accent-teal-600" checked={nl.enabled} onChange={(e) => setNl({ enabled: e.target.checked })} />
            <span className="text-sm">
              <span className="block font-bold text-[#0B192C]">Nuovi annunci da Immobiliare.it</span>
              <span className="block text-xs text-slate-600">
                Una notifica per ogni annuncio nuovo arrivato dagli avvisi delle ricerche salvate sul portale (controllo ogni 15 minuti), solo se rispetta i filtri qui sotto.
              </span>
            </span>
          </label>

          <fieldset disabled={!nl.enabled} className={`space-y-4 ${nl.enabled ? '' : 'opacity-50'}`}>
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Contratto</p>
              <div className="flex flex-wrap gap-1.5">
                {(['VENDITA', 'AFFITTO', 'TUTTI'] as const).map((c) => (
                  <button key={c} type="button" className={chip(nl.contract === c)} onClick={() => setNl({ contract: c })}>
                    {c === 'VENDITA' ? 'Vendita' : c === 'AFFITTO' ? 'Locazione' : 'Tutti'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Regioni {nl.regioni.length === 0 && <span className="normal-case text-slate-400">(tutte)</span>}</p>
              <div className="flex flex-wrap gap-1.5">
                {(loc?.regioni || []).map((r) => (
                  <button key={r.name} type="button" className={chip(nl.regioni.includes(r.name))} onClick={() => setNl({ regioni: toggleIn(nl.regioni, r.name) })}>
                    {r.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Comuni e quartieri {nl.zone.length === 0 && <span className="normal-case text-slate-400">(tutti)</span>}
              </p>
              {nl.zone.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {nl.zone.map((z) => (
                    <span key={z} className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-xs font-bold text-violet-800">
                      {z}
                      <button type="button" aria-label={`Rimuovi ${z}`} onClick={() => setNl({ zone: nl.zone.filter((x) => x !== z) })}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  list="notif-zone-options"
                  className={inputCls}
                  placeholder="Es. Roma, Prati, Fiumicino, Firenze…"
                  value={zoneInput}
                  onChange={(e) => setZoneInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addZone(zoneInput);
                    }
                  }}
                />
                <button type="button" onClick={() => addZone(zoneInput)} className="rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
                  Aggiungi
                </button>
                <datalist id="notif-zone-options">
                  {zoneOptions.map((z) => (
                    <option key={z} value={z} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Tipologia {nl.propertyTypes.length === 0 && <span className="normal-case text-slate-400">(tutte)</span>}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PROPERTY_TYPES.map(([v, l]) => (
                  <button key={v} type="button" className={chip(nl.propertyTypes.includes(v))} onClick={() => setNl({ propertyTypes: toggleIn(nl.propertyTypes, v) })}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {numField('minPrice', 'Prezzo min €', '—')}
              {numField('maxPrice', 'Prezzo max €', '—')}
              {numField('minSqm', 'Superficie min m²', '—')}
              {numField('maxSqm', 'Superficie max m²', '—')}
              {numField('maxPriceSqm', 'Max €/m²', '—')}
              {numField('minRooms', 'Locali min', '—')}
            </div>

            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Sotto il mercato della zona di almeno</span>
              <select
                className={inputCls}
                value={nl.minDiscountPct ?? 0}
                onChange={(e) => setNl({ minDiscountPct: Number(e.target.value) || null })}
              >
                <option value={0}>Qualsiasi prezzo</option>
                {[5, 10, 15, 20, 30].map((v) => (
                  <option key={v} value={v}>
                    {v}% (solo annunci con stima di zona)
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              {(
                [
                  ['onlyPrivate', 'Solo privati', 'Esclude gli annunci delle agenzie'],
                  ['withPhone', 'Solo con telefono', 'L’annuncio ha un numero dell’inserzionista'],
                  ['excludeAuctions', 'Escludi le aste', 'Niente immobili all’asta'],
                ] as const
              ).map(([k, l, d]) => (
                <label key={k} className="flex items-start gap-2.5">
                  <input type="checkbox" className="mt-0.5 accent-teal-600" checked={nl[k]} onChange={(e) => setNl({ [k]: e.target.checked })} />
                  <span className="text-sm">
                    <span className="font-bold text-[#0B192C]">{l}</span> <span className="text-xs text-slate-500">· {d}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        {/* Tipi e orari */}
        <section className="space-y-4">
          <div>
            <p className="text-sm font-bold text-[#0B192C]">Cosa inviare su email e Telegram</p>
            <p className="mb-2 text-xs text-slate-500">Le notifiche spente restano visibili nella pagina Alert, ma non ti vengono inviate.</p>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {NOTIFICATION_TYPES.map((t) => (
                <label key={t.type} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span>
                    <span className="block text-sm font-bold text-[#0B192C]">{t.label}</span>
                    <span className="block text-[11px] text-slate-500">{t.desc}</span>
                  </span>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-teal-600"
                    checked={prefs.types[t.type]}
                    onChange={(e) => setPrefs({ ...prefs, types: { ...prefs.types, [t.type]: e.target.checked } })}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <label className="flex items-start gap-2.5">
              <input
                type="checkbox"
                className="mt-0.5 accent-teal-600"
                checked={prefs.quiet.enabled}
                onChange={(e) => setPrefs({ ...prefs, quiet: { ...prefs.quiet, enabled: e.target.checked } })}
              />
              <span className="text-sm">
                <span className="block font-bold text-[#0B192C]">Non disturbare</span>
                <span className="block text-xs text-slate-500">In questa fascia oraria non arriva nulla: le notifiche partono tutte insieme alla fine.</span>
              </span>
            </label>
            <div className={`mt-3 flex items-center gap-2 text-xs text-slate-600 ${prefs.quiet.enabled ? '' : 'opacity-50'}`}>
              dalle
              <input
                type="time"
                className={`${inputCls} w-28`}
                disabled={!prefs.quiet.enabled}
                value={prefs.quiet.from}
                onChange={(e) => setPrefs({ ...prefs, quiet: { ...prefs.quiet, from: e.target.value } })}
              />
              alle
              <input
                type="time"
                className={`${inputCls} w-28`}
                disabled={!prefs.quiet.enabled}
                value={prefs.quiet.to}
                onChange={(e) => setPrefs({ ...prefs, quiet: { ...prefs.quiet, to: e.target.value } })}
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Per ricevere le notifiche fuori dall’app attiva Telegram o l’email nei riquadri qui sopra. Le ricerche da seguire si aggiungono su Immobiliare.it (“Salva ricerca” con avviso
            via email) con l’account collegato a vHouse.
          </p>
        </section>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
        {msg && <p className={`mr-auto rounded-lg px-3 py-2 text-xs ${msg.ok ? 'bg-teal-50 text-teal-900' : 'bg-rose-50 text-rose-800'}`}>{msg.text}</p>}
        <button
          type="button"
          onClick={save}
          disabled={busy || !dirty}
          className="rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {busy ? 'Salvataggio…' : dirty ? 'Salva preferenze' : 'Salvate'}
        </button>
      </div>
    </Panel>
  );
}
