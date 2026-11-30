'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {
  Search,
  SlidersHorizontal,
  Plus,
  Upload,
  Bookmark,
  Radar,
  TrendingDown,
  MapPin,
  X,
  BellPlus,
} from 'lucide-react';

interface PropertyItem {
  id: string;
  title: string;
  propertyType: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number;
  rooms: number | null;
  condition: string;
  comune: string;
  municipio: string | null;
  quartiere: string | null;
  status: string;
  daysOnMarket: number;
  isDemoData: boolean;
  features: {
    hasElevator: boolean;
    hasBalcony: boolean;
    hasTerrace: boolean;
    hasGarden: boolean;
    hasGarage: boolean;
  } | null;
  aiAnalyses: Array<{ opportunityScore: number; deviationPct: number }>;
  favorites: Array<{ id: string }>;
  listings: Array<{ source: { name: string } }>;
}

interface LocationOption {
  id: string;
  name: string;
  type: string;
  municipio: string | null;
}

export default function RicercaPage() {
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [propertyZones, setPropertyZones] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [showFilters, setShowFilters] = useState(true);
  const [showManualModal, setShowManualModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [filters, setFilters] = useState({
    q: '',
    quartiere: '',
    municipio: '',
    propertyType: '',
    condition: '',
    minPrice: '',
    maxPrice: '',
    minSqm: '',
    maxSqm: '',
    maxPriceSqm: '',
    minRooms: '',
    hasElevator: false,
    hasBalcony: false,
    hasTerrace: false,
    hasGarden: false,
    hasGarage: false,
    priceReduced: false,
    onlyAuctions: false,
    onlyNew: false,
    longOnMarket: false,
    onlyAiOpportunities: false,
    onlyFavorites: false,
    sortBy: 'score_desc',
  });

  const fetchProperties = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (typeof v === 'boolean' && v) params.set(k, 'true');
      else if (typeof v === 'string' && v.trim()) params.set(k, v.trim());
    });
    const res = await fetch(`/api/properties?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setProperties(data.properties || []);
    }
    setLoading(false);
  }, [filters]);

  useEffect(() => {
    fetch('/api/locations')
      .then((r) => r.json())
      .then((d) => {
        setLocations(d.locations || []);
        setPropertyZones((d.propertyZones || []).map((z: { name: string }) => z.name));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchProperties();
  }, [fetchProperties]);

  async function toggleFavorite(id: string) {
    const res = await fetch(`/api/properties/${id}/favorite`, { method: 'POST' });
    if (res.ok) fetchProperties();
  }

  async function saveSearchAlert() {
    const name = window.prompt('Nome della ricerca salvata (riceverai alert sui nuovi annunci):');
    if (!name) return;
    const res = await fetch('/api/saved-searches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, filters, frequency: 'DAILY', alertEnabled: true }),
    });
    if (res.ok) {
      setFeedback(`Ricerca "${name}" salvata con alert giornaliero attivo.`);
    }
  }

  // zone dell'anagrafica + zone presenti negli immobili importati
  const quartieri = Array.from(
    new Set([...locations.filter((l) => l.type === 'QUARTIERE').map((l) => l.name), ...propertyZones])
  ).sort((a, b) => a.localeCompare(b, 'it'));
  const municipi = Array.from(new Set(locations.map((l) => l.municipio).filter(Boolean) as string[]));

  return (
    <AppShell
      title="Ricerca Immobiliare Avanzata"
      subtitle="Motore di ricerca su Roma e provincia con filtri combinabili, deduplicazione e scoring AI"
    >
      <div className="space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-1 min-w-[260px] items-center gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={filters.q}
                onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                placeholder="Cerca per parola chiave, quartiere, descrizione..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filtri
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={saveSearchAlert}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/40 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
            >
              <BellPlus className="h-4 w-4" />
              Salva ricerca / Alert
            </button>
            <button
              onClick={() => setShowCsvModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              Importa CSV
            </button>
            <button
              onClick={() => setShowManualModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132844]"
            >
              <Plus className="h-4 w-4" />
              Nuovo Immobile
            </button>
          </div>
        </div>

        {feedback && (
          <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{feedback}</span>
            <button onClick={() => setFeedback(null)} className="text-teal-700 font-bold">
              ✕
            </button>
          </div>
        )}

        {/* Filters Panel */}
        {showFilters && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              <select
                value={filters.quartiere}
                onChange={(e) => setFilters({ ...filters, quartiere: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="">Tutti i Quartieri</option>
                {quartieri.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>

              <select
                value={filters.municipio}
                onChange={(e) => setFilters({ ...filters, municipio: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="">Tutti i Municipi</option>
                {municipi.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                value={filters.propertyType}
                onChange={(e) => setFilters({ ...filters, propertyType: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="">Tutte le Tipologie</option>
                <option value="APPARTAMENTO">Appartamento</option>
                <option value="ATTICO">Attico</option>
                <option value="VILLA">Villa</option>
                <option value="VILLINO">Villino</option>
                <option value="LOFT">Loft</option>
                <option value="UFFICIO">Ufficio</option>
                <option value="NEGOZIO">Negozio</option>
              </select>

              <select
                value={filters.condition}
                onChange={(e) => setFilters({ ...filters, condition: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="">Qualsiasi Stato</option>
                <option value="NUOVA_COSTRUZIONE">Nuova costruzione</option>
                <option value="RISTRUTTURATO">Ristrutturato</option>
                <option value="OTTIMO">Ottimo</option>
                <option value="BUONO">Buono</option>
                <option value="ABITABILE">Abitabile</option>
                <option value="DA_RISTRUTTURARE">Da ristrutturare</option>
              </select>

              <input
                type="number"
                placeholder="Prezzo min €"
                value={filters.minPrice}
                onChange={(e) => setFilters({ ...filters, minPrice: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                placeholder="Prezzo max €"
                value={filters.maxPrice}
                onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />

              <input
                type="number"
                placeholder="Superficie min mq"
                value={filters.minSqm}
                onChange={(e) => setFilters({ ...filters, minSqm: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                placeholder="Max €/mq"
                value={filters.maxPriceSqm}
                onChange={(e) => setFilters({ ...filters, maxPriceSqm: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                placeholder="Locali min"
                value={filters.minRooms}
                onChange={(e) => setFilters({ ...filters, minRooms: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />

              <select
                value={filters.sortBy}
                onChange={(e) => setFilters({ ...filters, sortBy: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white font-semibold text-[#0B192C]"
              >
                <option value="score_desc">Ordina: Migliore Opportunity Score</option>
                <option value="recent">Ordina: Più recenti</option>
                <option value="price_asc">Ordina: Prezzo crescente</option>
                <option value="price_desc">Ordina: Prezzo decrescente</option>
                <option value="sqm_asc">Ordina: Prezzo €/mq crescente</option>
                <option value="surface_desc">Ordina: Superficie decrescente</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {[
                ['hasElevator', 'Ascensore'],
                ['hasBalcony', 'Balcone'],
                ['hasTerrace', 'Terrazzo'],
                ['hasGarden', 'Giardino'],
                ['hasGarage', 'Box auto'],
                ['priceReduced', 'Solo ribassati'],
                ['onlyAuctions', 'Solo aste'],
                ['onlyAiOpportunities', 'Opportunità AI (≥75)'],
                ['longOnMarket', 'Online >90 gg'],
                ['onlyFavorites', 'Solo salvati'],
              ].map(([key, label]) => {
                const active = Boolean(filters[key as keyof typeof filters]);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilters({ ...filters, [key]: !active })}
                    className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                      active
                        ? 'bg-[#0B192C] text-white border-[#0B192C]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Results Count */}
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            {loading ? 'Ricerca in corso...' : `${properties.length} immobili trovati`}
          </span>
        </div>

        {/* Results Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {properties.map((p) => {
            const score = p.aiAnalyses[0]?.opportunityScore ?? 0;
            const dev = p.aiAnalyses[0]?.deviationPct ?? 0;
            const isFav = p.favorites.length > 0;
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-teal-600/50 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {p.propertyType}
                      </span>
                      {p.status === 'PRICE_REDUCED' && (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                          <TrendingDown className="h-3 w-3" /> RIBASSATO
                        </span>
                      )}
                      {p.isDemoData && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          DEMO
                        </span>
                      )}
                    </div>

                    <button
                      onClick={() => toggleFavorite(p.id)}
                      className={`rounded-lg p-1.5 transition ${
                        isFav
                          ? 'bg-teal-50 text-teal-600'
                          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                      }`}
                      title="Salva nei preferiti"
                    >
                      <Bookmark className="h-4 w-4" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>

                  <Link
                    href={`/immobili/${p.id}`}
                    className="block text-base font-bold text-[#0B192C] hover:text-teal-700 transition line-clamp-2"
                  >
                    {p.title}
                  </Link>

                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-teal-600" />
                    {p.quartiere || p.comune} {p.municipio ? `(${p.municipio})` : ''}
                  </p>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center">
                    <div>
                      <p className="text-[10px] text-slate-500">Prezzo richiesto</p>
                      <p className="text-sm font-bold text-[#0B192C]">
                        €{p.price.toLocaleString('it-IT')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Superficie</p>
                      <p className="text-sm font-bold text-slate-800">{p.surfaceSqm} mq</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">€/mq</p>
                      <p className="text-sm font-bold text-slate-800">
                        €{p.pricePerSqm.toLocaleString('it-IT')}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                        score >= 75
                          ? 'bg-teal-600 text-white'
                          : score >= 60
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Radar className="h-3 w-3" />
                      {score}/100
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {dev > 0 ? `+${dev}%` : `${dev}%`} vs zona
                    </span>
                  </div>

                  <Link
                    href={`/immobili/${p.id}`}
                    className="text-xs font-semibold text-teal-700 hover:underline"
                  >
                    Scheda →
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {showManualModal && (
        <ManualPropertyModal
          quartieri={quartieri}
          onClose={() => setShowManualModal(false)}
          onSuccess={() => {
            setShowManualModal(false);
            setFeedback('Immobile inserito e analizzato con Opportunity Radar.');
            fetchProperties();
          }}
        />
      )}

      {showCsvModal && (
        <CsvImportModal
          onClose={() => setShowCsvModal(false)}
          onSuccess={(msg) => {
            setShowCsvModal(false);
            setFeedback(msg);
            fetchProperties();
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
