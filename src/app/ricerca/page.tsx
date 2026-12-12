'use client';

import { useCallback, useState } from 'react';
import AppShell from '@/components/AppShell';
import PropertyCard, { type PropertyItem } from '@/components/PropertyCard';
import PropertySearchLayout, { usePropertySearch } from '@/components/PropertySearchLayout';
import { filtersToParams } from '@/components/PropertyFilters';
import Pager, { usePaged } from '@/components/Pager';
import { NaturalSearchPanel } from '@/components/NaturalSearch';
import { BellPlus, Plus, Upload, X } from 'lucide-react';

export default function RicercaPage() {
  const search = usePropertySearch<PropertyItem>({});
  // la pagina resta quella anche quando si aggiunge/toglie un preferito (ricarica la lista)
  const pg = usePaged(search.items, 25, JSON.stringify(search.filters));
  const [showManualModal, setShowManualModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  // ricerca a parole nel campo in alto (come "Cerca a parole"); se la frase non dice nulla di utile
  // si usa come parola chiave nei filtri, come prima
  const [nl, setNl] = useState('');
  const { setFilters, filters } = search;
  const asKeyword = useCallback(
    (text: string) => {
      setNl('');
      setFilters({ ...filters, q: text });
    },
    [setFilters, filters]
  );
  const submitNatural = (text: string) => {
    if (!text) {
      setNl('');
      if (filters.q) setFilters({ ...filters, q: '' });
      return;
    }
    // una nuova ricerca a parole cerca tra vendite e locazioni; poi i pulsanti restringono
    setFilters({ ...filters, q: '', contract: 'ALL' });
    setNl(text);
  };

  async function toggleFavorite(id: string) {
    const res = await fetch(`/api/properties/${id}/favorite`, { method: 'POST' });
    if (res.ok) search.reload();
  }

  async function saveSearchAlert() {
    const name = window.prompt('Nome della ricerca salvata (riceverai un alert sui nuovi annunci):');
    if (!name) return;
    const res = await fetch('/api/saved-searches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, filters: filtersToParams(search.filters), frequency: 'DAILY', alertEnabled: true }),
    });
    if (res.ok) setFeedback(`Ricerca "${name}" salvata con alert giornaliero attivo.`);
  }

  const quartieri = search.options.zones.map((z) => z.name);

  return (
    <AppShell title="Ricerca immobili" subtitle="Roma e provincia, Toscana, Umbria, Abruzzo, Campania · mercato libero e aste, con Opportunity Score">
      {feedback && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="font-bold text-teal-700">
            ✕
          </button>
        </div>
      )}

      <PropertySearchLayout
        search={search}
        natural={{ value: nl || filters.q, onSubmit: submitNatural }}
        override={nl ? <NaturalSearchPanel key={nl} text={nl} contract={filters.contract} advertiser={filters.advertiser} withPhone={filters.withPhone} onClear={() => setNl('')} onNotUnderstood={asKeyword} /> : undefined}
        heroActions={
          <>
            <button
              onClick={saveSearchAlert}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-teal-400"
            >
              <BellPlus className="h-4 w-4" />
              Salva ricerca
            </button>
            <button
              onClick={() => setShowCsvModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-slate-100 hover:bg-white/10"
            >
              <Upload className="h-4 w-4" />
              Importa CSV
            </button>
            <button
              onClick={() => setShowManualModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-slate-100 hover:bg-white/10"
            >
              <Plus className="h-4 w-4" />
              Nuovo immobile
            </button>
          </>
        }
      >
        <Pager {...pg} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {pg.items.map((p) => (
            <PropertyCard key={p.id} p={p} now={search.loadedAt} onToggleFavorite={toggleFavorite} />
          ))}
        </div>
        <Pager {...pg} />
      </PropertySearchLayout>

      {showManualModal && (
        <ManualPropertyModal
          quartieri={quartieri}
          onClose={() => setShowManualModal(false)}
          onSuccess={() => {
            setShowManualModal(false);
            setFeedback('Immobile inserito e analizzato con Opportunity Radar.');
            search.reload();
          }}
        />
      )}

      {showCsvModal && (
        <CsvImportModal
          onClose={() => setShowCsvModal(false)}
          onSuccess={(msg) => {
            setShowCsvModal(false);
            setFeedback(msg);
            search.reload();
          }}
        />
      )}
    </AppShell>
  );
}

function ManualPropertyModal({
  quartieri,
  onClose,
  onSuccess,
}: {
  quartieri: string[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [form, setForm] = useState({
    title: '',
    propertyType: 'APPARTAMENTO',
    price: '',
    surfaceSqm: '',
    rooms: '3',
    quartiere: quartieri[0] || 'Monteverde',
    condition: 'BUONO',
    description: '',
    hasElevator: false,
    hasTerrace: false,
    hasBalcony: false,
  });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErr('');
    const res = await fetch('/api/properties', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        price: Number(form.price),
        surfaceSqm: Number(form.surfaceSqm),
        rooms: Number(form.rooms),
        comune: 'Roma',
        isAddressVerified: true,
      }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setErr(data.error || 'Errore salvataggio');
      return;
    }
    onSuccess();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-[#0B192C]">Inserimento Manuale Immobile</h3>
          <button onClick={onClose}>
            <X className="h-5 w-5 text-slate-400" />
          </button>
        </div>
        {err && <p className="mb-3 text-xs text-red-600">{err}</p>}
        <form onSubmit={submit} className="space-y-3">
          <input
            required
            placeholder="Titolo annuncio (es. Trilocale ristrutturato Prati)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              type="number"
              placeholder="Prezzo richiesto (€)"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              placeholder="Superficie (mq)"
              value={form.surfaceSqm}
              onChange={(e) => setForm({ ...form, surfaceSqm: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <select
              value={form.quartiere}
              onChange={(e) => setForm({ ...form, quartiere: e.target.value })}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
            >
              {quartieri.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
            <select
              value={form.propertyType}
              onChange={(e) => setForm({ ...form, propertyType: e.target.value })}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
            >
              <option value="APPARTAMENTO">Appartamento</option>
              <option value="ATTICO">Attico</option>
              <option value="VILLA">Villa</option>
              <option value="LOFT">Loft</option>
            </select>
            <select
              value={form.condition}
              onChange={(e) => setForm({ ...form, condition: e.target.value })}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
            >
              <option value="BUONO">Buono</option>
              <option value="RISTRUTTURATO">Ristrutturato</option>
              <option value="DA_RISTRUTTURARE">Da ristrutturare</option>
              <option value="NUOVA_COSTRUZIONE">Nuova costruzione</option>
            </select>
          </div>
          <textarea
            required
            rows={3}
            placeholder="Descrizione dell'immobile..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.hasElevator}
                onChange={(e) => setForm({ ...form, hasElevator: e.target.checked })}
              />
              Ascensore
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.hasTerrace}
                onChange={(e) => setForm({ ...form, hasTerrace: e.target.checked })}
              />
              Terrazzo
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.hasBalcony}
                onChange={(e) => setForm({ ...form, hasBalcony: e.target.checked })}
              />
              Balcone
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              {saving ? 'Salvataggio...' : 'Salva e Analizza'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CsvImportModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const [csvText, setCsvText] = useState(
    'titolo;prezzo;superficie;quartiere;locali;stato;ascensore;terrazzo;url;descrizione\n'
  );
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === 'string') {
        setCsvText(ev.target.result);
      }
    };
    reader.readAsText(file, 'UTF-8');
  }

  function downloadTemplate() {
    const header =
      'titolo;prezzo;superficie;quartiere;locali;camere;bagni;piano;stato;classe_energetica;ascensore;balcone;terrazzo;giardino;box;url;descrizione\n' +
      'Esempio Trilocale Prati;420000;95;Prati;3;2;1;3;BUONO;E;si;si;no;no;no;https://esempio.it/annuncio;Appartamento luminoso';
    const blob = new Blob([header], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template_immobili_roma.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr('');
    const res = await fetch('/api/properties/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setErr(data.error || 'Errore importazione');
      return;
    }
    const s = data.summary;
    onSuccess(
      `Importazione CSV completata: ${s.created} creati, ${s.updated} aggiornati, ${s.merged} deduplicati.`
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#0B192C]">Carica Immobili da File CSV</h3>
          <button onClick={onClose}>
            <X className="h-5 w-5 text-slate-400" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
          <label className="cursor-pointer font-semibold text-[#0B192C]">
            <span className="mr-2">Seleziona file .CSV dal PC:</span>
            <input
              type="file"
              accept=".csv,.txt"
              onChange={handleFileChange}
              className="text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0B192C] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#132844]"
            />
          </label>
          <button
            type="button"
            onClick={downloadTemplate}
            className="rounded-lg border border-teal-600/40 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
          >
            Scarica Template Excel/CSV
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Oppure incolla qui sotto le righe CSV (colonne minime richieste:{' '}
          <code>titolo;prezzo;superficie</code>). Il sistema calcola automaticamente €/mq,
          deduplica e genera l&apos;Opportunity Score.
        </p>
        {err && <p className="text-xs text-red-600">{err}</p>}
        <form onSubmit={handleImport} className="space-y-3">
          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
            >
              Chiudi
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              {loading ? 'Importazione...' : 'Avvia Importazione & Deduplica'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
