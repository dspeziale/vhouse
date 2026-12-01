'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {
  ActiveFilterChips,
  EMPTY_FILTERS,
  FilterPanel,
  SearchHero,
  SortSelect,
  TYPE_ICON,
  TYPE_LABEL,
  activeChips,
  filtersToParams,
  type FacetCounts,
  type FilterState,
} from '@/components/PropertyFilters';
import {
  BellPlus,
  Bookmark,
  Building2,
  Clock,
  FileText,
  Gavel,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  SearchX,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  Upload,
  X,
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
  createdAt: string;
  isDemoData: boolean;
  latestScore: number | null;
  aiAnalyses: Array<{ opportunityScore: number; deviationPct: number }>;
  favorites: Array<{ id: string }>;
  listings: Array<{ originalUrl?: string | null; source: { name: string }; contacts?: unknown[] | null; documents?: unknown[] | null }>;
}

interface LocationOption {
  id: string;
  name: string;
  type: string;
  municipio: string | null;
}

/** Nome leggibile della fonte: il sito dell'annuncio, se c'è. */
function sourceName(l?: { originalUrl?: string | null; source: { name: string } }): string {
  if (!l) return 'Inserimento manuale';
  try {
    if (l.originalUrl) return new URL(l.originalUrl).hostname.replace(/^www\./, '');
  } catch {
    // URL non valido: si usa il nome della fonte
  }
  return l.source.name;
}

/** Anello con l'Opportunity Score. */
function ScoreRing({ score }: { score: number }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const color = score >= 75 ? '#0d9488' : score >= 60 ? '#2dd4bf' : score >= 45 ? '#94a3b8' : '#cbd5e1';
  return (
    <div className="relative h-12 w-12 shrink-0" title={`Opportunity Score ${score}/100`}>
      <svg viewBox="0 0 40 40" className="h-12 w-12 -rotate-90">
        <circle cx="20" cy="20" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3.5" />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * c} ${c}`}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[13px] font-extrabold tabular-nums text-[#0B192C]">{score}</span>
    </div>
  );
}

function PropertyCard({ p, now, onToggleFavorite }: { p: PropertyItem; now: number; onToggleFavorite: (id: string) => void }) {
  const score = p.latestScore ?? p.aiAnalyses[0]?.opportunityScore ?? 0;
  const dev = p.aiAnalyses[0]?.deviationPct ?? 0;
  const isFav = p.favorites.length > 0;
  const isAuction = p.title.startsWith('[ASTA]');
  const title = p.title.replace(/^\[ASTA\]\s*/, '');
  const isNew = now > 0 && now - new Date(p.createdAt).getTime() < 7 * 86400000;
  const docs = p.listings.reduce((n, l) => n + (l.documents?.length || 0), 0);
  const hasContacts = p.listings.some((l) => (l.contacts?.length || 0) > 0);
  const TypeIcon = TYPE_ICON[p.propertyType] || Building2;
  const sourceLabel = sourceName(p.listings[0]);

  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-white transition hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-16px_rgba(11,25,44,0.25)] ${
        score >= 75 ? 'border-teal-300' : 'border-slate-200'
      }`}
    >
      <div className={`h-1 w-full ${isAuction ? 'bg-amber-400' : score >= 75 ? 'bg-teal-500' : 'bg-slate-200'}`} />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-1">
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700">
                <TypeIcon className="h-3 w-3" />
                {TYPE_LABEL[p.propertyType] || p.propertyType}
              </span>
              {isAuction && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                  <Gavel className="h-3 w-3" /> Asta
                </span>
              )}
              {p.status === 'PRICE_REDUCED' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700">
                  <TrendingDown className="h-3 w-3" /> Ribassato
                </span>
              )}
              {isNew && (
                <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700">
                  <Sparkles className="h-3 w-3" /> Nuovo
                </span>
              )}
              {p.isDemoData && (
                <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">Demo</span>
              )}
            </div>
            <Link
              href={`/immobili/${p.id}`}
              className="line-clamp-2 text-[15px] font-bold leading-snug text-[#0B192C] after:absolute after:inset-0 group-hover:text-teal-700"
            >
              {title}
            </Link>
            <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" />
              <span className="truncate">
                {p.quartiere ? `${p.quartiere}, ${p.comune}` : p.comune}
                {p.municipio ? ` · ${p.municipio}` : ''}
              </span>
            </p>
          </div>
          <ScoreRing score={score} />
        </div>

        <div className="mt-4 flex items-end justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{isAuction ? 'Prezzo base' : 'Prezzo'}</p>
            <p className="text-xl font-extrabold tabular-nums tracking-tight text-[#0B192C]">€{p.price.toLocaleString('it-IT')}</p>
          </div>
          {dev !== 0 && (
            <span
              className={`rounded-lg px-2 py-1 text-[11px] font-bold tabular-nums ${
                dev < 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
              }`}
              title="Scostamento del prezzo al mq rispetto agli immobili simili"
            >
              {dev > 0 ? '+' : ''}
              {dev}% vs zona
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-3 divide-x divide-slate-100 rounded-xl bg-slate-50 py-2 text-center">
          <div>
            <p className="text-sm font-bold tabular-nums text-slate-800">{p.surfaceSqm} mq</p>
            <p className="text-[10px] text-slate-500">superficie</p>
          </div>
          <div>
            <p className="text-sm font-bold tabular-nums text-slate-800">€{p.pricePerSqm.toLocaleString('it-IT')}</p>
            <p className="text-[10px] text-slate-500">al mq</p>
          </div>
          <div>
            <p className="text-sm font-bold tabular-nums text-slate-800">{p.rooms ?? '—'}</p>
            <p className="text-[10px] text-slate-500">locali</p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="truncate font-semibold text-slate-600">{sourceLabel}</span>
            {p.daysOnMarket > 0 && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> {p.daysOnMarket} gg
              </span>
            )}
            {docs > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                <FileText className="h-3 w-3" /> {docs} doc
              </span>
            )}
            {hasContacts && (
              <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                <Phone className="h-3 w-3" /> contatti
              </span>
            )}
          </div>
          <button
            onClick={() => onToggleFavorite(p.id)}
            className={`relative z-10 rounded-lg p-1.5 transition ${
              isFav ? 'bg-teal-50 text-teal-600' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
            title={isFav ? 'Rimuovi dai salvati' : 'Salva nei preferiti'}
          >
            <Bookmark className="h-4 w-4" fill={isFav ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>
    </article>
  );
}

export default function RicercaPage() {
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<FacetCounts>({});
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [zones, setZones] = useState<{ name: string; count?: number }[]>([]);
  const [comuni, setComuni] = useState<{ name: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [mobileFilters, setMobileFilters] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(0);

  const query = useMemo(() => new URLSearchParams(filtersToParams(filters)).toString(), [filters]);

  // ricerca: parte 250 ms dopo l'ultima modifica ai filtri
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      setLoading(true);
      Promise.all([
        fetch(`/api/properties?${query}`).then((r) => (r.ok ? r.json() : null)),
        fetch(`/api/properties/facets?${query}`).then((r) => (r.ok ? r.json() : null)),
      ])
        .then(([data, facets]) => {
          if (cancelled) return;
          setNow(Date.now());
          if (data) {
            setProperties(data.properties || []);
            setTotal(data.total ?? (data.properties || []).length);
          }
          if (facets) setCounts(facets);
        })
        .catch(() => {})
        .finally(() => !cancelled && setLoading(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, reloadKey]);

  useEffect(() => {
    fetch('/api/locations')
      .then((r) => r.json())
      .then((d) => {
        setLocations(d.locations || []);
        setZones(d.propertyZones || []);
        setComuni(d.propertyComuni || []);
      })
      .catch(() => {});
  }, []);

  const reload = () => setReloadKey((k) => k + 1);

  async function toggleFavorite(id: string) {
    const res = await fetch(`/api/properties/${id}/favorite`, { method: 'POST' });
    if (res.ok) reload();
  }

  async function saveSearchAlert() {
    const name = window.prompt('Nome della ricerca salvata (riceverai un alert sui nuovi annunci):');
    if (!name) return;
    const res = await fetch('/api/saved-searches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, filters: filtersToParams(filters), frequency: 'DAILY', alertEnabled: true }),
    });
    if (res.ok) setFeedback(`Ricerca "${name}" salvata con alert giornaliero attivo.`);
  }

  // zone dell'anagrafica + zone presenti negli immobili importati
  const zoneOptions = useMemo(() => {
    const byName = new Map(zones.map((z) => [z.name, z]));
    for (const l of locations) if (l.type === 'QUARTIERE' && !byName.has(l.name)) byName.set(l.name, { name: l.name });
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [zones, locations]);
  const quartieri = useMemo(() => zoneOptions.map((z) => z.name), [zoneOptions]);
  const municipi = useMemo(
    () =>
      Array.from(new Set(locations.map((l) => l.municipio).filter(Boolean) as string[])).sort((a, b) =>
        a.localeCompare(b, 'it', { numeric: true })
      ),
    [locations]
  );
  const options = { zones: zoneOptions, comuni, municipi };
  const activeCount = activeChips(filters).length;
  const resetFilters = () => setFilters({ ...EMPTY_FILTERS, view: filters.view, sortBy: filters.sortBy });

  const panelHeader = (
    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
      <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#0B192C]">
        <SlidersHorizontal className="h-4 w-4 text-teal-600" />
        Filtri
        {activeCount > 0 && (
          <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[11px] font-bold text-white">{activeCount} attivi</span>
        )}
      </h2>
      {activeCount > 0 && (
        <button onClick={resetFilters} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-600">
          <RotateCcw className="h-3 w-3" /> Azzera
        </button>
      )}
    </div>
  );

  return (
    <AppShell title="Ricerca immobili" subtitle="Roma e provincia · mercato libero e aste giudiziarie, con Opportunity Score">
      <div className="space-y-5">
        <SearchHero
          filters={filters}
          onChange={setFilters}
          counts={counts}
          actions={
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
        />

        {feedback && (
          <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{feedback}</span>
            <button onClick={() => setFeedback(null)} className="font-bold text-teal-700">
              ✕
            </button>
          </div>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
          {/* Filtri: colonna fissa su desktop */}
          <aside className="sticky top-20 hidden max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xs lg:block">
            {panelHeader}
            <FilterPanel filters={filters} onChange={setFilters} options={options} />
          </aside>

          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                <span className="text-2xl font-extrabold tabular-nums tracking-tight text-[#0B192C]">
                  {loading && properties.length === 0 ? '…' : total.toLocaleString('it-IT')}
                </span>{' '}
                immobili trovati
                {total > properties.length && !loading ? ` · mostrati i primi ${properties.length}` : ''}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setMobileFilters(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-white lg:hidden"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  Filtri{activeCount > 0 ? ` (${activeCount})` : ''}
                </button>
                <SortSelect value={filters.sortBy} onChange={(v) => setFilters({ ...filters, sortBy: v })} />
              </div>
            </div>

            <ActiveFilterChips filters={filters} onChange={setFilters} />

            {!loading && properties.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                <SearchX className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-3 text-sm font-bold text-[#0B192C]">Nessun immobile con questi filtri</p>
                <p className="mt-1 text-xs text-slate-500">Prova ad allargare la fascia di prezzo o a togliere qualche filtro.</p>
                <button
                  onClick={() => setFilters({ ...EMPTY_FILTERS, sortBy: filters.sortBy })}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-bold text-white hover:bg-teal-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Azzera tutti i filtri
                </button>
              </div>
            ) : (
              <div className={`grid grid-cols-1 gap-4 transition-opacity md:grid-cols-2 2xl:grid-cols-3 ${loading ? 'opacity-50' : ''}`}>
                {properties.map((p) => (
                  <PropertyCard key={p.id} p={p} now={now} onToggleFavorite={toggleFavorite} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filtri: pannello a scomparsa su mobile */}
      {mobileFilters && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setMobileFilters(false)} />
          <div className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between pr-3">
              <div className="flex-1">{panelHeader}</div>
              <button onClick={() => setMobileFilters(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="Chiudi">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <FilterPanel filters={filters} onChange={setFilters} options={options} />
            </div>
            <div className="border-t border-slate-100 p-3">
              <button
                onClick={() => setMobileFilters(false)}
                className="w-full rounded-xl bg-teal-600 py-3 text-sm font-bold text-white hover:bg-teal-700"
              >
                Mostra {total.toLocaleString('it-IT')} immobili
              </button>
            </div>
          </div>
        </div>
      )}

      {showManualModal && (
        <ManualPropertyModal
          quartieri={quartieri}
          onClose={() => setShowManualModal(false)}
          onSuccess={() => {
            setShowManualModal(false);
            setFeedback('Immobile inserito e analizzato con Opportunity Radar.');
            reload();
          }}
        />
      )}

      {showCsvModal && (
        <CsvImportModal
          onClose={() => setShowCsvModal(false)}
          onSuccess={(msg) => {
            setShowCsvModal(false);
            setFeedback(msg);
            reload();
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
