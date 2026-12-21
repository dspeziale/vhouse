'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { RotateCcw, SearchX, SlidersHorizontal, X } from 'lucide-react';
import {
  ActiveFilterChips,
  EMPTY_FILTERS,
  FilterPanel,
  SearchHero,
  SortSelect,
  activeChips,
  filtersToParams,
  type FacetCounts,
  type FilterOptions,
  type FilterState,
} from '@/components/PropertyFilters';
import { saveNavList } from '@/lib/client/property-nav';

const SORT_NAV_LABEL: Record<string, string> = {
  score_desc: 'ordinati per Score',
  recent: 'più recenti',
  price_asc: 'prezzo crescente',
  price_desc: 'prezzo decrescente',
  sqm_asc: '€/mq crescente',
  surface_desc: 'più grandi',
  zone_asc: 'più sotto la media zona',
  zone_desc: 'più sopra la media zona',
  auction_soon: 'asta più vicina',
  auction_discount: 'ribasso d’asta maggiore',
};

interface LocationOption {
  name: string;
  type: string;
  municipio: string | null;
}

export interface PropertySearch<T> {
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  /** filtri di partenza della pagina (usati da "Azzera") */
  defaults: FilterState;
  items: T[];
  total: number;
  counts: FacetCounts;
  loading: boolean;
  /** istante dell'ultimo caricamento (0 prima del primo) */
  loadedAt: number;
  reload: () => void;
  options: FilterOptions;
}

/**
 * Stato e caricamento condivisi dalle pagine che elencano immobili (ricerca, opportunità,
 * mappa, prospecting): stessi filtri, stesse viste rapide con conteggi, stesse opzioni di zona.
 */
export function usePropertySearch<T>(opts: {
  initial?: Partial<FilterState>;
  /** parametri fissi aggiunti alla richiesta, es. "limit=1000" */
  extraQuery?: string;
  /** endpoint dei risultati (default /api/properties) */
  endpoint?: string;
  /** campo della risposta che contiene l'elenco (default "properties") */
  itemsKey?: string;
  /** false: la pagina carica i risultati da sé (es. tabella paginata); qui solo filtri e conteggi */
  fetchItems?: boolean;
}): PropertySearch<T> {
  const { extraQuery = '', endpoint = '/api/properties', itemsKey = 'properties', fetchItems = true } = opts;
  const [defaults] = useState<FilterState>(() => ({ ...EMPTY_FILTERS, ...opts.initial }));
  const [filters, setFilters] = useState<FilterState>(defaults);
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<FacetCounts>({});
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [zones, setZones] = useState<{ name: string; count?: number }[]>([]);
  const [comuni, setComuni] = useState<{ name: string; count: number; regione?: string; provincia?: string }[]>([]);
  const [regioni, setRegioni] = useState<{ name: string; province: string[] }[]>([]);
  const [omiZones, setOmiZones] = useState<{ code: string; name: string; count: number }[]>([]);

  const query = useMemo(() => new URLSearchParams(filtersToParams(filters)).toString(), [filters]);

  // la ricerca parte 250 ms dopo l'ultima modifica ai filtri
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      setLoading(true);
      Promise.all([
        fetchItems ? fetch(`${endpoint}?${query}${extraQuery ? `&${extraQuery}` : ''}`).then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null),
        fetch(`/api/properties/facets?${query}`).then((r) => (r.ok ? r.json() : null)),
      ])
        .then(([data, facets]) => {
          if (cancelled) return;
          setLoadedAt(Date.now());
          if (data) {
            const list = (data[itemsKey] || []) as T[];
            setItems(list);
            // ordine dei risultati per le frecce ← → della scheda immobile
            const ids = list.map((x) => (x as { id?: string }).id).filter(Boolean) as string[];
            if (ids.length) saveNavList({ ids, query, label: SORT_NAV_LABEL[new URLSearchParams(query).get('sortBy') || ''] || 'risultati della ricerca' });
            setTotal(data.total ?? list.length);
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
  }, [query, extraQuery, endpoint, itemsKey, fetchItems, reloadKey]);

  // filtri passati nell'indirizzo (es. dalla dashboard: /ricerca?view=auctions&q=Prati)
  useEffect(() => {
    const t = setTimeout(() => {
      const u = new URLSearchParams(window.location.search);
      const patch: Partial<FilterState> = {};
      const view = u.get('view');
      if (view && ['all', 'market', 'auctions', 'reduced', 'new', 'favorites'].includes(view)) patch.view = view as FilterState['view'];
      if (u.get('q')) patch.q = u.get('q')!;
      if (u.get('minScore')) patch.minScore = u.get('minScore')!;
      if (u.get('quartiere')) patch.quartiere = u.get('quartiere')!;
      if (u.get('comune')) patch.comune = u.get('comune')!;
      if (u.get('regione')) patch.regione = u.get('regione')!;
      if (u.get('provincia')) patch.provincia = u.get('provincia')!.toUpperCase();
      if (u.get('contract')) patch.contract = u.get('contract')!.toUpperCase();
      if (u.get('advertiser')) patch.advertiser = u.get('advertiser')!.toUpperCase();
      if (u.get('agenzia')) patch.agenzia = u.get('agenzia')!;
      if (Object.keys(patch).length) setFilters((f) => ({ ...f, ...patch }));
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    fetch('/api/locations')
      .then((r) => r.json())
      .then((d) => {
        setLocations(d.locations || []);
        setZones(d.propertyZones || []);
        setComuni(d.propertyComuni || []);
        setRegioni(d.regioni || []);
        setOmiZones(d.omiZones || []);
      })
      .catch(() => {});
  }, []);

  // zone dell'anagrafica + zone presenti negli immobili importati
  const options = useMemo<FilterOptions>(() => {
    const byName = new Map(zones.map((z) => [z.name, z]));
    for (const l of locations) if (l.type === 'QUARTIERE' && !byName.has(l.name)) byName.set(l.name, { name: l.name });
    return {
      zones: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'it')),
      comuni,
      regioni,
      omiZones,
      municipi: Array.from(new Set(locations.map((l) => l.municipio).filter(Boolean) as string[])).sort((a, b) =>
        a.localeCompare(b, 'it', { numeric: true })
      ),
    };
  }, [zones, locations, comuni, regioni, omiZones]);

  return {
    filters,
    setFilters,
    defaults,
    items,
    total,
    counts,
    loading,
    loadedAt,
    reload: () => setReloadKey((k) => k + 1),
    options,
  };
}

export default function PropertySearchLayout<T>({
  search,
  heroActions,
  resultLabel = 'immobili trovati',
  toolbar,
  showSort = true,
  shownCount,
  emptyHint = 'Prova ad allargare la fascia di prezzo o a togliere qualche filtro.',
  showEmpty = true,
  natural,
  override,
  children,
}: {
  /** campo di ricerca a parole al posto della parola chiave */
  natural?: { value: string; onSubmit: (text: string) => void };
  /** contenuto che sostituisce filtri e risultati (es. i risultati della ricerca a parole) */
  override?: ReactNode;
  search: PropertySearch<T>;
  heroActions?: ReactNode;
  resultLabel?: string;
  /** controlli specifici della pagina, accanto all'ordinamento */
  toolbar?: ReactNode;
  showSort?: boolean;
  /** elementi effettivamente mostrati, se la pagina applica un filtro in più sul client */
  shownCount?: number;
  emptyHint?: string;
  /** false: il caso "nessun risultato" lo gestisce il contenuto (es. una tabella paginata) */
  showEmpty?: boolean;
  children: ReactNode;
}) {
  const { filters, setFilters, defaults, items, total, counts, loading, options } = search;
  const [mobileFilters, setMobileFilters] = useState(false);
  const activeCount = activeChips(filters).length;
  const count = shownCount ?? total;
  const visible = shownCount ?? items.length;
  const resetFilters = () => setFilters({ ...defaults, view: filters.view, sortBy: filters.sortBy });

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
    <>
      <div className="space-y-5">
        <SearchHero filters={filters} onChange={setFilters} counts={counts} actions={heroActions} natural={natural} />

        {override ? (
          <div>{override}</div>
        ) : (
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
                  {loading && items.length === 0 ? '…' : count.toLocaleString('it-IT')}
                </span>{' '}
                {resultLabel}
                {shownCount === undefined && total > items.length && !loading ? ` · mostrati i primi ${items.length}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setMobileFilters(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-white lg:hidden"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  Filtri{activeCount > 0 ? ` (${activeCount})` : ''}
                </button>
                {toolbar}
                {showSort && <SortSelect value={filters.sortBy} onChange={(v) => setFilters({ ...filters, sortBy: v })} />}
              </div>
            </div>

            <ActiveFilterChips filters={filters} onChange={setFilters} />

            {showEmpty && !loading && visible === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                <SearchX className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-3 text-sm font-bold text-[#0B192C]">Nessun immobile con questi filtri</p>
                <p className="mt-1 text-xs text-slate-500">{emptyHint}</p>
                <button
                  onClick={() => setFilters({ ...EMPTY_FILTERS, sortBy: filters.sortBy })}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-bold text-white hover:bg-teal-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Azzera tutti i filtri
                </button>
              </div>
            ) : (
              <div className={`transition-opacity ${loading ? 'opacity-50' : ''}`}>{children}</div>
            )}
          </div>
        </div>
        )}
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
                Mostra {count.toLocaleString('it-IT')} risultati
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
