'use client';

import Link from 'next/link';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUpFromLine, BedDouble, Bookmark, Briefcase, Building, Building2, Car, Check, ChevronDown, Clock, Euro, House, Fence, Flower2, Gavel, Home, Hotel, LandPlot, LayoutGrid, MapPin, Radar, RotateCcw, Ruler, Search, Shapes, Sparkles, Store, Sun, TrendingDown, Warehouse, X, type LucideIcon, Hourglass, KeyRound } from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Stato dei filtri                                                     */
/* ------------------------------------------------------------------ */

export type QuickView = 'all' | 'market' | 'auctions' | 'preauctions' | 'bareownership' | 'reduced' | 'new' | 'favorites';

export interface FilterState {
  q: string;
  view: QuickView;
  comune: string;
  /** Lazio, Toscana, Umbria, Abruzzo, Campania */
  regione: string;
  /** sigla provincia (RM, FI, NA…) */
  provincia: string;
  quartiere: string;
  municipio: string;
  /** zone OMI separate da virgola (es. "B14,C18"): filtro zona e clic sulla mappa */
  omiZone?: string;
  propertyTypes: string[];
  conditions: string[];
  features: string[];
  minPrice: string;
  maxPrice: string;
  minSqm: string;
  maxSqm: string;
  maxPriceSqm: string;
  minRooms: string;
  minScore: string;
  longOnMarket: boolean;
  /** solo annunci con telefono dell'inserzionista */
  withPhone: boolean;
  /** solo immobili adatti (o da valutare) per B&B / affitto breve */
  bnb?: boolean;
  sortBy: string;
  /** VENDITA (predefinito) | AFFITTO | ALL */
  contract: string;
  /** '' tutti | AGENZIA | PRIVATO */
  advertiser: string;
  /** annunci di una sola agenzia (nome dell'inserzionista, dal clic nella scheda immobile) */
  agenzia?: string;
  /** aste: '' | LIBERO | OCCUPATO_DEBITORE | OCCUPATO_TERZI | OCCUPATO_ANY */
  occupancy: string;
  /** aste: andate deserte almeno N volte ('NONE' = mai, prima asta) */
  minRounds: string;
  /** aste: ribasso totale dal primo prezzo almeno N% */
  minReduction: string;
  /** aste entro N giorni */
  auctionWithin: string;
  /** privati: '' | DA_CONTATTARE | NON_RISPONDE | INTERESSATO | DUE (da richiamare oggi) */
  callStatus: string;
}

export const EMPTY_FILTERS: FilterState = {
  q: '',
  view: 'all',
  comune: '',
  regione: '',
  provincia: '',
  quartiere: '',
  municipio: '',
  propertyTypes: [],
  conditions: [],
  features: [],
  minPrice: '',
  maxPrice: '',
  minSqm: '',
  maxSqm: '',
  maxPriceSqm: '',
  minRooms: '',
  minScore: '',
  longOnMarket: false,
  withPhone: false,
  sortBy: 'score_desc',
  contract: 'VENDITA',
  advertiser: '',
  occupancy: '',
  minRounds: '',
  minReduction: '',
  auctionWithin: '',
  callStatus: '',
};

const VIEW_FLAG: Record<QuickView, string | null> = {
  all: null,
  market: 'excludeAuctions',
  auctions: 'onlyAuctions',
  preauctions: 'onlyPreAuctions',
  bareownership: 'onlyBareOwnership',
  reduced: 'priceReduced',
  new: 'onlyNew',
  favorites: 'onlyFavorites',
};

/** Parametri per GET /api/properties (e per le ricerche salvate). */
export function filtersToParams(f: FilterState): Record<string, string> {
  const p: Record<string, string> = {};
  const set = (k: string, v: string) => {
    if (v.trim()) p[k] = v.trim();
  };
  set('q', f.q);
  set('comune', f.comune);
  set('regione', f.regione || '');
  set('provincia', f.provincia || '');
  set('quartiere', f.quartiere);
  set('municipio', f.municipio);
  set('omiZone', f.omiZone || '');
  set('propertyType', f.propertyTypes.join(','));
  set('condition', f.conditions.join(','));
  set('minPrice', f.minPrice);
  set('maxPrice', f.maxPrice);
  set('minSqm', f.minSqm);
  set('maxSqm', f.maxSqm);
  set('maxPriceSqm', f.maxPriceSqm);
  set('minRooms', f.minRooms);
  set('minScore', f.minScore);
  for (const feat of f.features) p[feat] = 'true';
  if (f.longOnMarket) p.longOnMarket = 'true';
  if (f.withPhone) p.withPhone = 'true';
  if (f.bnb) p.bnb = 'true';
  p.contract = f.contract || 'VENDITA';
  if (f.advertiser) p.advertiser = f.advertiser;
  set('agenzia', f.agenzia || '');
  if (f.callStatus === 'DUE') p.callDue = 'true';
  else if (f.callStatus) p.callStatus = f.callStatus;
  if (f.view === 'auctions') {
    set('occupancy', f.occupancy || '');
    set('minRounds', f.minRounds || '');
    set('minReduction', f.minReduction || '');
    set('auctionWithin', f.auctionWithin || '');
  }
  const flag = VIEW_FLAG[f.view];
  if (flag) p[flag] = 'true';
  p.sortBy = f.sortBy;
  return p;
}

/* ------------------------------------------------------------------ */
/* Dizionari                                                            */
/* ------------------------------------------------------------------ */

export const PROPERTY_TYPES: { value: string; label: string; icon: LucideIcon }[] = [
  { value: 'APPARTAMENTO', label: 'Appartamento', icon: Building2 },
  { value: 'ATTICO', label: 'Attico', icon: Building },
  { value: 'VILLA', label: 'Villa', icon: Home },
  { value: 'VILLINO', label: 'Villino', icon: House },
  { value: 'LOFT', label: 'Loft', icon: Warehouse },
  { value: 'UFFICIO', label: 'Ufficio', icon: Briefcase },
  { value: 'NEGOZIO', label: 'Negozio', icon: Store },
  { value: 'STABILE', label: 'Stabile', icon: Hotel },
  { value: 'TERRENO', label: 'Terreno', icon: LandPlot },
  { value: 'ALTRO', label: 'Altro', icon: Shapes },
];
export const TYPE_LABEL: Record<string, string> = Object.fromEntries(PROPERTY_TYPES.map((t) => [t.value, t.label]));
export const TYPE_ICON: Record<string, LucideIcon> = Object.fromEntries(PROPERTY_TYPES.map((t) => [t.value, t.icon]));

const CONDITIONS = [
  { value: 'NUOVA_COSTRUZIONE', label: 'Nuova costruzione' },
  { value: 'RISTRUTTURATO', label: 'Ristrutturato' },
  { value: 'OTTIMO', label: 'Ottimo stato' },
  { value: 'BUONO', label: 'Buono stato' },
  { value: 'ABITABILE', label: 'Abitabile' },
  { value: 'DA_RISTRUTTURARE', label: 'Da ristrutturare' },
];
const CONDITION_LABEL: Record<string, string> = Object.fromEntries(CONDITIONS.map((c) => [c.value, c.label]));

const FEATURES: { value: string; label: string; icon: LucideIcon }[] = [
  { value: 'hasElevator', label: 'Ascensore', icon: ArrowUpFromLine },
  { value: 'hasBalcony', label: 'Balcone', icon: Fence },
  { value: 'hasTerrace', label: 'Terrazzo', icon: Sun },
  { value: 'hasGarden', label: 'Giardino', icon: Flower2 },
  { value: 'hasGarage', label: 'Box auto', icon: Car },
];
const FEATURE_LABEL: Record<string, string> = Object.fromEntries(FEATURES.map((c) => [c.value, c.label]));

const PRICE_PRESETS: { label: string; min: string; max: string }[] = [
  { label: 'Fino a 150.000', min: '', max: '150000' },
  { label: '150 – 300.000', min: '150000', max: '300000' },
  { label: '300 – 500.000', min: '300000', max: '500000' },
  { label: '500.000 – 1 mln', min: '500000', max: '1000000' },
  { label: 'Oltre 1 mln', min: '1000000', max: '' },
];
const SQM_PRESETS: { label: string; min: string; max: string }[] = [
  { label: 'Fino a 50', min: '', max: '50' },
  { label: '50 – 80', min: '50', max: '80' },
  { label: '80 – 120', min: '80', max: '120' },
  { label: '120 – 200', min: '120', max: '200' },
  { label: 'Oltre 200', min: '200', max: '' },
];
const SCORE_OPTIONS = [
  { value: '', label: 'Tutti', hint: 'ogni score' },
  { value: '50', label: '50+', hint: 'in linea' },
  { value: '60', label: '60+', hint: 'buoni' },
  { value: '75', label: '75+', hint: 'top' },
];

const SORT_OPTIONS = [
  { value: 'score_desc', label: 'Migliori affari' },
  { value: 'recent', label: 'Più recenti' },
  { value: 'price_asc', label: 'Prezzo più basso' },
  { value: 'price_desc', label: 'Prezzo più alto' },
  { value: 'sqm_asc', label: '€/mq più basso' },
  { value: 'surface_desc', label: 'Più grandi' },
  { value: 'zone_asc', label: 'Più sotto la media zona' },
  { value: 'auction_soon', label: 'Asta più vicina' },
  { value: 'auction_discount', label: 'Asta: ribasso maggiore' },
  { value: 'zone_desc', label: 'Più sopra la media zona' },
];

const eur = (v: string) => `€${Number(v).toLocaleString('it-IT')}`;

/* ------------------------------------------------------------------ */
/* Filtri attivi (pillole rimovibili)                                   */
/* ------------------------------------------------------------------ */

interface ActiveChip {
  key: string;
  label: string;
  clear: (f: FilterState) => FilterState;
}

export function activeChips(f: FilterState): ActiveChip[] {
  const chips: ActiveChip[] = [];
  if (f.q.trim()) chips.push({ key: 'q', label: `“${f.q.trim()}”`, clear: (s) => ({ ...s, q: '' }) });
  if (f.minScore) chips.push({ key: 'score', label: `Score ${f.minScore}+`, clear: (s) => ({ ...s, minScore: '' }) });
  if (f.regione) chips.push({ key: 'regione', label: f.regione, clear: (s) => ({ ...s, regione: '', provincia: '', comune: '' }) });
  if (f.provincia) chips.push({ key: 'provincia', label: `Provincia ${f.provincia}`, clear: (s) => ({ ...s, provincia: '', comune: '' }) });
  if (f.comune) chips.push({ key: 'comune', label: f.comune, clear: (s) => ({ ...s, comune: '' }) });
  if (f.quartiere) chips.push({ key: 'zona', label: `Zona ${f.quartiere}`, clear: (s) => ({ ...s, quartiere: '' }) });
  for (const code of (f.omiZone || '').split(',').filter(Boolean))
    chips.push({ key: `omi-${code}`, label: `Zona OMI ${code}`, clear: (s) => ({ ...s, omiZone: (s.omiZone || '').split(',').filter((x) => x && x !== code).join(',') }) });
  if (f.municipio) chips.push({ key: 'mun', label: f.municipio, clear: (s) => ({ ...s, municipio: '' }) });
  for (const t of f.propertyTypes)
    chips.push({ key: `t-${t}`, label: TYPE_LABEL[t] || t, clear: (s) => ({ ...s, propertyTypes: s.propertyTypes.filter((x) => x !== t) }) });
  if (f.minPrice || f.maxPrice)
    chips.push({
      key: 'price',
      label: f.minPrice && f.maxPrice ? `${eur(f.minPrice)} – ${eur(f.maxPrice)}` : f.minPrice ? `Da ${eur(f.minPrice)}` : `Fino a ${eur(f.maxPrice)}`,
      clear: (s) => ({ ...s, minPrice: '', maxPrice: '' }),
    });
  if (f.maxPriceSqm) chips.push({ key: 'ppsqm', label: `Max ${eur(f.maxPriceSqm)}/mq`, clear: (s) => ({ ...s, maxPriceSqm: '' }) });
  if (f.minSqm || f.maxSqm)
    chips.push({
      key: 'sqm',
      label: f.minSqm && f.maxSqm ? `${f.minSqm} – ${f.maxSqm} mq` : f.minSqm ? `Da ${f.minSqm} mq` : `Fino a ${f.maxSqm} mq`,
      clear: (s) => ({ ...s, minSqm: '', maxSqm: '' }),
    });
  if (f.minRooms) chips.push({ key: 'rooms', label: `${f.minRooms}+ locali`, clear: (s) => ({ ...s, minRooms: '' }) });
  for (const x of f.features)
    chips.push({ key: `f-${x}`, label: FEATURE_LABEL[x] || x, clear: (s) => ({ ...s, features: s.features.filter((y) => y !== x) }) });
  for (const c of f.conditions)
    chips.push({ key: `c-${c}`, label: CONDITION_LABEL[c] || c, clear: (s) => ({ ...s, conditions: s.conditions.filter((y) => y !== c) }) });
  if (f.longOnMarket) chips.push({ key: 'long', label: 'Online da 90+ giorni', clear: (s) => ({ ...s, longOnMarket: false }) });
  if (f.contract && f.contract !== 'VENDITA') chips.push({ key: 'contract', label: f.contract === 'AFFITTO' ? 'Locazioni' : 'Vendite e locazioni', clear: (s) => ({ ...s, contract: 'VENDITA' }) });
  const CALLS: Record<string, string> = { DA_CONTATTARE: 'Da contattare', NON_RISPONDE: 'Non rispondono', INTERESSATO: 'Interessati', DUE: 'Da richiamare oggi' };
  if (f.callStatus) chips.push({ key: 'call', label: CALLS[f.callStatus] || f.callStatus, clear: (s) => ({ ...s, callStatus: '' }) });
  const OCC: Record<string, string> = { LIBERO: 'Asta: libero', OCCUPATO_DEBITORE: 'Occupato dal debitore', OCCUPATO_TERZI: 'Occupato da terzi', OCCUPATO_ANY: 'Occupato' };
  if (f.view === 'auctions' && f.occupancy) chips.push({ key: 'occ', label: OCC[f.occupancy] || f.occupancy, clear: (s) => ({ ...s, occupancy: '' }) });
  if (f.view === 'auctions' && f.minRounds)
    chips.push({
      key: 'rounds',
      label: f.minRounds === 'NONE' ? 'Mai andate deserte' : `Deserte ${f.minRounds}+ ${f.minRounds === '1' ? 'volta' : 'volte'}`,
      clear: (s) => ({ ...s, minRounds: '' }),
    });
  if (f.view === 'auctions' && f.minReduction) chips.push({ key: 'reduction', label: `Ribasso ≥ ${f.minReduction}%`, clear: (s) => ({ ...s, minReduction: '' }) });
  if (f.view === 'auctions' && f.auctionWithin) chips.push({ key: 'within', label: `Asta entro ${f.auctionWithin} giorni`, clear: (s) => ({ ...s, auctionWithin: '' }) });
  if (f.withPhone) chips.push({ key: 'phone', label: 'Con telefono', clear: (s) => ({ ...s, withPhone: false }) });
  if (f.bnb) chips.push({ key: 'bnb', label: 'Possibili B&B', clear: (s) => ({ ...s, bnb: false }) });
  if (f.agenzia?.trim()) chips.push({ key: 'agenzia', label: `Agenzia: ${f.agenzia.trim()}`, clear: (s) => ({ ...s, agenzia: '' }) });
  if (f.advertiser) chips.push({ key: 'adv', label: f.advertiser === 'PRIVATO' ? 'Solo privati' : 'Solo agenzie', clear: (s) => ({ ...s, advertiser: '' }) });
  return chips;
}

export function ActiveFilterChips({ filters, onChange }: { filters: FilterState; onChange: (f: FilterState) => void }) {
  const chips = activeChips(filters);
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((c) => (
        <button
          key={c.key}
          onClick={() => onChange(c.clear(filters))}
          className="group inline-flex items-center gap-1 rounded-full bg-[#0B192C] py-1 pl-3 pr-1.5 text-xs font-semibold text-white transition hover:bg-teal-700"
          title="Rimuovi filtro"
        >
          {c.label}
          <span className="grid h-4 w-4 place-items-center rounded-full bg-white/15 group-hover:bg-white/25">
            <X className="h-3 w-3" />
          </span>
        </button>
      ))}
      <button
        onClick={() => onChange({ ...EMPTY_FILTERS, view: filters.view, sortBy: filters.sortBy })}
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-slate-500 hover:text-rose-600"
      >
        <RotateCcw className="h-3 w-3" /> Azzera tutto
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Barra di ricerca + viste rapide                                      */
/* ------------------------------------------------------------------ */

export type FacetCounts = Partial<Record<QuickView, number>>;

const VIEWS: { value: QuickView; label: string; hint: string; icon: LucideIcon }[] = [
  { value: 'all', label: 'Tutti', hint: 'mercato + aste', icon: LayoutGrid },
  { value: 'market', label: 'Mercato libero', hint: 'agenzie e costruttori', icon: Home },
  { value: 'auctions', label: 'Aste giudiziarie', hint: 'con perizia e avviso', icon: Gavel },
  { value: 'preauctions', label: 'Preaste', hint: 'prima dell’asta, saldo e stralcio', icon: Hourglass },
  { value: 'bareownership', label: 'Nuda proprietà', hint: 'con usufrutto, prezzo ridotto', icon: KeyRound },
  { value: 'reduced', label: 'Ribassati', hint: 'prezzo sceso', icon: TrendingDown },
  { value: 'new', label: 'Nuovi', hint: 'ultimi 7 giorni', icon: Sparkles },
  { value: 'favorites', label: 'Salvati', hint: 'i tuoi preferiti', icon: Bookmark },
];

/** Campo "scrivi cosa cerchi": invia la frase con Invio o con il pulsante. */
function NaturalInput({ value, onSubmit }: { value: string; onSubmit: (text: string) => void }) {
  const [draft, setDraft] = useState(value);
  return (
    <form
      className="relative flex-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(draft.trim());
      }}
    >
      <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-teal-300" />
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Scrivi cosa cerchi: “trilocale a Monteverde sotto 350k con balcone”, “villa in Garfagnana”…"
        className="w-full rounded-2xl border border-white/10 bg-white/10 py-3.5 pl-12 pr-28 text-[15px] font-medium text-white placeholder:text-slate-400 backdrop-blur focus:border-teal-400 focus:bg-white/15 focus:outline-none"
      />
      {draft && (
        <button
          type="button"
          onClick={() => {
            setDraft('');
            onSubmit('');
          }}
          className="absolute right-20 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-300 hover:bg-white/10"
          title="Cancella"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      <button type="submit" disabled={!draft.trim()} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-teal-500 px-3 py-2 text-xs font-bold text-white hover:bg-teal-400 disabled:opacity-40">
        Cerca
      </button>
    </form>
  );
}

export function SearchHero({
  filters,
  onChange,
  counts,
  actions,
  natural,
}: {
  filters: FilterState;
  onChange: (f: FilterState) => void;
  counts: FacetCounts;
  actions?: ReactNode;
  /** campo di ricerca a parole: la frase si invia con Invio (come in "Cerca a parole") */
  natural?: { value: string; onSubmit: (text: string) => void };
}) {
  return (
    <div className="vh-hero relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 shadow-lg sm:p-6">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-teal-500/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />

      <div className="relative flex flex-col gap-3 lg:flex-row lg:items-center">
        {natural ? (
          <NaturalInput key={natural.value} value={natural.value} onSubmit={natural.onSubmit} />
        ) : (
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-teal-300" />
          <input
            value={filters.q}
            onChange={(e) => onChange({ ...filters, q: e.target.value })}
            placeholder="Cerca zona, via, comune o parola chiave: “Prati”, “terrazzo”, “Ostia”…"
            className="w-full rounded-2xl border border-white/10 bg-white/10 py-3.5 pl-12 pr-10 text-[15px] font-medium text-white placeholder:text-slate-400 backdrop-blur focus:border-teal-400 focus:bg-white/15 focus:outline-none"
          />
          {filters.q && (
            <button
              onClick={() => onChange({ ...filters, q: '' })}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-300 hover:bg-white/10"
              title="Cancella"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        )}
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>

      <div className="relative mt-4 flex flex-wrap items-center gap-2">
        <Segmented
          value={filters.contract}
          onChange={(v) => onChange({ ...filters, contract: v })}
          options={[
            ['VENDITA', 'Vendita'],
            ['AFFITTO', 'Locazione'],
            ['ALL', 'Tutti'],
          ]}
        />
        <Segmented
          value={filters.advertiser}
          onChange={(v) => onChange({ ...filters, advertiser: v })}
          options={[
            ['', 'Agenzie e privati'],
            ['AGENZIA', 'Agenzie'],
            ['PRIVATO', 'Privati'],
          ]}
        />
        <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-white/10">
          <input
            type="checkbox"
            checked={Boolean(filters.withPhone)}
            onChange={(e) => onChange({ ...filters, withPhone: e.target.checked })}
            className="h-4 w-4 accent-teal-500"
          />
          Con telefono
        </label>
        <label
          className="inline-flex cursor-pointer select-none items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-white/10"
          title="Solo gli immobili per cui B&B / affitto breve rende più dell'affitto lungo (adatti o da valutare): stima a regole su zona turistica, taglio e affitti della zona"
        >
          <input type="checkbox" checked={Boolean(filters.bnb)} onChange={(e) => onChange({ ...filters, bnb: e.target.checked })} className="h-4 w-4 accent-teal-500" />
          Possibili B&amp;B
        </label>
      </div>

      <div className="relative -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
        {VIEWS.map((v) => {
          const active = filters.view === v.value;
          const n = counts[v.value];
          return (
            <button
              key={v.value}
              onClick={() => onChange({ ...filters, view: v.value })}
              className={`group flex shrink-0 items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                active
                  ? 'border-teal-400 bg-teal-500 text-white shadow-[0_8px_24px_-8px_rgba(20,184,166,0.8)]'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:border-white/25 hover:bg-white/10'
              }`}
            >
              <span className={`grid h-8 w-8 place-items-center rounded-xl ${active ? 'bg-white/20' : 'bg-white/10 text-teal-300'}`}>
                <v.icon className="h-4 w-4" />
              </span>
              <span>
                <span className="flex items-center gap-1.5 text-sm font-bold leading-tight">
                  {v.label}
                  {n !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        active ? 'bg-white text-teal-700' : 'bg-white/15 text-white'
                      }`}
                    >
                      {n.toLocaleString('it-IT')}
                    </span>
                  )}
                </span>
                <span className={`block text-[11px] leading-tight ${active ? 'text-teal-50' : 'text-slate-400'}`}>{v.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {filters.advertiser === 'PRIVATO' && (
        <div className="relative mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-violet-300">Chiamate</span>
          <Segmented
            value={filters.callStatus || ''}
            onChange={(v) => onChange({ ...filters, callStatus: v })}
            options={[
              ['', 'Tutti i privati'],
              ['DA_CONTATTARE', 'Da contattare'],
              ['NON_RISPONDE', 'Non rispondono'],
              ['INTERESSATO', 'Interessati'],
              ['DUE', 'Da richiamare oggi'],
            ]}
          />
        </div>
      )}

      {filters.view === 'auctions' && (
        <div className="relative mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-amber-300">Aste</span>
          <Segmented
            value={filters.occupancy || ''}
            onChange={(v) => onChange({ ...filters, occupancy: v })}
            options={[
              ['', 'Qualsiasi occupazione'],
              ['LIBERO', 'Libero'],
              ['OCCUPATO_DEBITORE', 'Occupato dal debitore'],
              ['OCCUPATO_TERZI', 'Occupato da terzi'],
            ]}
          />
          <Segmented
            value={filters.minRounds || ''}
            onChange={(v) => onChange({ ...filters, minRounds: v })}
            options={[
              ['', 'Andate deserte: tutte'],
              ['NONE', 'Mai deserte'],
              ['1', 'Deserte 1+ volte'],
              ['2', '2+ volte'],
              ['3', '3+ volte'],
            ]}
          />
          <Segmented
            value={filters.minReduction || ''}
            onChange={(v) => onChange({ ...filters, minReduction: v })}
            options={[
              ['', 'Qualsiasi ribasso'],
              ['25', 'Ribasso ≥ 25%'],
              ['50', 'Ribasso ≥ 50%'],
            ]}
          />
          <Segmented
            value={filters.auctionWithin || ''}
            onChange={(v) => onChange({ ...filters, auctionWithin: v })}
            options={[
              ['', 'Qualsiasi data'],
              ['7', 'Entro 7 giorni'],
              ['30', 'Entro 30 giorni'],
            ]}
          />
        </div>
      )}
    </div>
  );
}

function Segmented({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="inline-flex rounded-xl border border-white/10 bg-white/5 p-1">
      {options.map(([v, label]) => (
        <button
          key={v || 'all'}
          onClick={() => onChange(v)}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${value === v ? 'bg-white text-[#0B192C] shadow-sm' : 'text-slate-300 hover:text-white'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function SortSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1.5 pl-3 pr-1.5 text-xs text-slate-500 shadow-xs">
      Ordina per
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-bold text-[#0B192C] focus:outline-none"
      >
        {SORT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Pannello filtri                                                      */
/* ------------------------------------------------------------------ */

function Section({
  icon: Icon,
  title,
  hint,
  active,
  defaultOpen = true,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  active?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-slate-100 last:border-0">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 px-4 py-3.5 text-left">
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${active ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[13px] font-bold text-[#0B192C]">
            {title}
            {active ? (
              <span className="rounded-full bg-teal-600 px-1.5 text-[10px] font-bold leading-4 text-white">{active}</span>
            ) : null}
          </span>
          {hint && <span className="block truncate text-[11px] text-slate-500">{hint}</span>}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-2.5 px-4 pb-4">{children}</div>}
    </section>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
        active
          ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
          : 'border-slate-200 bg-white text-slate-700 hover:border-teal-500 hover:text-teal-700'
      }`}
    >
      {active && <Check className="h-3 w-3" />}
      {children}
    </button>
  );
}

/** Campo numerico con separatore delle migliaia. */
function NumberField({
  value,
  onChange,
  placeholder,
  suffix,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  suffix: string;
}) {
  return (
    <label className="relative block">
      <input
        inputMode="numeric"
        value={value ? Number(value).toLocaleString('it-IT') : ''}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 9))}
        placeholder={placeholder}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-9 text-sm font-semibold text-[#0B192C] placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>
    </label>
  );
}

/** Selezione zona con ricerca testuale. */
function ZoneCombobox({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { name: string; count?: number }[];
  onChange: (v: string) => void;
}) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const matches = useMemo(() => {
    const t = text.trim().toLowerCase();
    const list = t ? options.filter((o) => o.name.toLowerCase().includes(t)) : options;
    return list.slice(0, 40);
  }, [text, options]);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-teal-600 bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800">
        <span className="truncate">{value}</span>
        <button onClick={() => onChange('')} title="Rimuovi zona" className="rounded-full p-0.5 hover:bg-teal-100">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 150);
        }}
        placeholder="Scrivi una zona: Prati, Eur, Ostia…"
        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-sm placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
      />
      {open && (
        <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {matches.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-500">Nessuna zona trovata</p>
          ) : (
            matches.map((o) => (
              <button
                key={o.name}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(o.name);
                  setText('');
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-teal-50 hover:text-teal-800"
              >
                {o.name}
                {o.count !== undefined && <span className="text-[11px] tabular-nums text-slate-400">{o.count}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** Zone OMI di Roma, a scelta multipla con ricerca per codice o nome. */
function OmiZonePicker({ value, options, onChange }: { value: string; options: OmiZoneOption[]; onChange: (v: string) => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => (value ? value.split(',').filter(Boolean) : []), [value]);
  const matches = useMemo(() => {
    const t = text.trim().toLowerCase();
    const list = t ? options.filter((o) => o.code.toLowerCase().startsWith(t) || o.name.toLowerCase().includes(t)) : options;
    // tutte le zone (Roma ne ha circa 230): la lista scorre
    return list.filter((o) => !selected.includes(o.code));
  }, [text, options, selected]);
  const name = (code: string) => options.find((o) => o.code === code)?.name || '';
  const toggle = (code: string) => onChange((selected.includes(code) ? selected.filter((x) => x !== code) : [...selected, code]).join(','));
  return (
    <div className="space-y-1.5">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selected.map((code) => (
            <span key={code} className="inline-flex max-w-full items-center gap-1 rounded-lg border border-teal-600 bg-teal-50 px-2 py-1 text-[11px] font-bold text-teal-800">
              <span className="truncate">
                {code}
                {name(code) ? ` · ${name(code)}` : ''}
              </span>
              <button onClick={() => toggle(code)} title="Togli zona" className="rounded-full p-0.5 hover:bg-teal-100">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={selected.length ? 'Aggiungi un’altra zona OMI…' : 'Zona OMI: codice o nome (B14, Garbatella…)'}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-sm placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
        />
        {open && (
          <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
            {matches.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500">Nessuna zona OMI trovata</p>
            ) : (
              matches.map((o) => (
                <button
                  key={o.code}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    toggle(o.code);
                    setText('');
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-teal-50 hover:text-teal-800"
                >
                  <span className="min-w-0 truncate">
                    <b className="tabular-nums">{o.code}</b> · {o.name}
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{o.count}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export interface OmiZoneOption {
  code: string;
  name: string;
  count: number;
}

export interface FilterOptions {
  /** zone OMI di Roma con il numero di immobili */
  omiZones?: OmiZoneOption[];
  zones: { name: string; count?: number }[];
  comuni: { name: string; count: number; regione?: string; provincia?: string }[];
  regioni?: { name: string; province: string[] }[];
  municipi: string[];
}

export function FilterPanel({
  filters,
  onChange,
  options,
}: {
  filters: FilterState;
  onChange: (f: FilterState) => void;
  options: FilterOptions;
}) {
  const set = (patch: Partial<FilterState>) => onChange({ ...filters, ...patch });
  const toggle = (key: 'propertyTypes' | 'conditions' | 'features', v: string) =>
    set({ [key]: filters[key].includes(v) ? filters[key].filter((x) => x !== v) : [...filters[key], v] } as Partial<FilterState>);

  const pricePreset = PRICE_PRESETS.find((p) => p.min === filters.minPrice && p.max === filters.maxPrice);
  const sqmPreset = SQM_PRESETS.find((p) => p.min === filters.minSqm && p.max === filters.maxSqm);

  return (
    <div>
      <Section icon={Radar} title="Qualità dell’affare" hint="Opportunity Score: prezzo rispetto alla zona" active={filters.minScore ? 1 : 0}>
        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-100 p-1">
          {SCORE_OPTIONS.map((o) => {
            const active = filters.minScore === o.value;
            return (
              <button
                key={o.value}
                onClick={() => set({ minScore: o.value })}
                className={`rounded-xl px-1 py-1.5 text-center transition ${
                  active ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className="block text-sm font-bold">{o.label}</span>
                <span className="block text-[10px]">{o.hint}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section
        icon={MapPin}
        title="Dove"
        hint="Regione, provincia, comune e zone OMI"
        active={[filters.regione, filters.provincia, filters.comune, filters.quartiere, filters.municipio, filters.omiZone].filter(Boolean).length}
      >
        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={filters.regione || ''}
            onChange={(e) => set({ regione: e.target.value, provincia: '', comune: '', ...(e.target.value && e.target.value !== 'Lazio' ? { quartiere: '', municipio: '' } : {}) })}
            className={`w-full rounded-xl border px-2.5 py-2 text-sm focus:border-teal-600 focus:outline-none ${
              filters.regione ? 'border-teal-600 bg-teal-50 font-bold text-teal-800' : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <option value="">Tutte le regioni</option>
            {(options.regioni || []).map((r) => (
              <option key={r.name} value={r.name}>
                {r.name}
              </option>
            ))}
          </select>
          <select
            value={filters.provincia || ''}
            disabled={!filters.regione}
            onChange={(e) => set({ provincia: e.target.value, comune: '' })}
            className={`w-full rounded-xl border px-2.5 py-2 text-sm focus:border-teal-600 focus:outline-none disabled:opacity-50 ${
              filters.provincia ? 'border-teal-600 bg-teal-50 font-bold text-teal-800' : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <option value="">{filters.regione ? 'Tutte le province' : 'Provincia'}</option>
            {(options.regioni || []).find((r) => r.name === filters.regione)?.province.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <select
          value={filters.comune}
          onChange={(e) => set({ comune: e.target.value, ...(e.target.value && e.target.value.toLowerCase() !== 'roma' ? { municipio: '' } : {}) })}
          className={`w-full rounded-xl border px-3 py-2 text-sm focus:border-teal-600 focus:outline-none ${
            filters.comune ? 'border-teal-600 bg-teal-50 font-bold text-teal-800' : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          <option value="">{filters.provincia ? `Tutti i comuni (${filters.provincia})` : filters.regione ? `Tutti i comuni (${filters.regione})` : 'Tutti i comuni'}</option>
          {options.comuni
            .filter((c) => (!filters.regione || c.regione === filters.regione) && (!filters.provincia || c.provincia === filters.provincia))
            .map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.count})
              </option>
            ))}
        </select>
        {/* zone OMI di Roma, anche più di una; il quartiere resta solo se arriva da un link */}
        <OmiZonePicker value={filters.omiZone || ''} options={options.omiZones || []} onChange={(v) => set({ omiZone: v })} />
        {filters.quartiere && <ZoneCombobox value={filters.quartiere} options={options.zones} onChange={(v) => set({ quartiere: v })} />}
        <Link href="/immobili/da-assegnare" className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 hover:bg-amber-100">
          <span>Immobili senza quartiere</span>
          <span className="font-bold">assegnali →</span>
        </Link>
      </Section>

      <Section icon={Building2} title="Tipo di immobile" hint="Puoi sceglierne più di uno" active={filters.propertyTypes.length}>
        <div className="grid grid-cols-2 gap-1.5">
          {PROPERTY_TYPES.map((t) => {
            const active = filters.propertyTypes.includes(t.value);
            return (
              <button
                key={t.value}
                onClick={() => toggle('propertyTypes', t.value)}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition ${
                  active
                    ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-500 hover:text-teal-700'
                }`}
              >
                <t.icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-teal-600'}`} />
                {t.label}
              </button>
            );
          })}
        </div>
      </Section>

      <Section
        icon={Euro}
        title="Prezzo"
        hint="Fascia di prezzo richiesto"
        active={[filters.minPrice || filters.maxPrice, filters.maxPriceSqm].filter(Boolean).length}
      >
        <div className="flex flex-wrap gap-1.5">
          {PRICE_PRESETS.map((p) => (
            <Chip
              key={p.label}
              active={pricePreset === p}
              onClick={() => set(pricePreset === p ? { minPrice: '', maxPrice: '' } : { minPrice: p.min, maxPrice: p.max })}
            >
              {p.label}
            </Chip>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumberField value={filters.minPrice} onChange={(v) => set({ minPrice: v })} placeholder="Da" suffix="€" />
          <NumberField value={filters.maxPrice} onChange={(v) => set({ maxPrice: v })} placeholder="A" suffix="€" />
        </div>
        <NumberField value={filters.maxPriceSqm} onChange={(v) => set({ maxPriceSqm: v })} placeholder="Prezzo massimo al mq" suffix="€/mq" />
      </Section>

      <Section icon={Ruler} title="Superficie" hint="Metri quadri" active={filters.minSqm || filters.maxSqm ? 1 : 0}>
        <div className="flex flex-wrap gap-1.5">
          {SQM_PRESETS.map((p) => (
            <Chip
              key={p.label}
              active={sqmPreset === p}
              onClick={() => set(sqmPreset === p ? { minSqm: '', maxSqm: '' } : { minSqm: p.min, maxSqm: p.max })}
            >
              {p.label} mq
            </Chip>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumberField value={filters.minSqm} onChange={(v) => set({ minSqm: v })} placeholder="Da" suffix="mq" />
          <NumberField value={filters.maxSqm} onChange={(v) => set({ maxSqm: v })} placeholder="A" suffix="mq" />
        </div>
      </Section>

      <Section icon={BedDouble} title="Locali" hint="Numero minimo di locali" active={filters.minRooms ? 1 : 0}>
        <div className="grid grid-cols-5 gap-1.5">
          {['1', '2', '3', '4', '5'].map((n) => {
            const active = filters.minRooms === n;
            return (
              <button
                key={n}
                onClick={() => set({ minRooms: active ? '' : n })}
                className={`rounded-xl border py-2 text-sm font-bold transition ${
                  active ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-teal-500'
                }`}
              >
                {n}+
              </button>
            );
          })}
        </div>
      </Section>

      <Section icon={Sun} title="Caratteristiche" hint="Deve avere…" active={filters.features.length} defaultOpen={false}>
        <div className="flex flex-wrap gap-1.5">
          {FEATURES.map((x) => (
            <Chip key={x.value} active={filters.features.includes(x.value)} onClick={() => toggle('features', x.value)}>
              <x.icon className="h-3.5 w-3.5" />
              {x.label}
            </Chip>
          ))}
        </div>
        <p className="text-[11px] leading-snug text-slate-500">
          Non tutte le fonti dichiarano le dotazioni: questi filtri possono escludere immobili che le hanno ma non le indicano.
        </p>
      </Section>

      <Section icon={Home} title="Stato dell’immobile" hint="Condizioni dichiarate" active={filters.conditions.length} defaultOpen={false}>
        <div className="flex flex-wrap gap-1.5">
          {CONDITIONS.map((c) => (
            <Chip key={c.value} active={filters.conditions.includes(c.value)} onClick={() => toggle('conditions', c.value)}>
              {c.label}
            </Chip>
          ))}
        </div>
      </Section>

      <Section icon={Clock} title="Tempo sul mercato" hint="Margine di trattativa" active={filters.longOnMarket ? 1 : 0} defaultOpen={false}>
        <button
          onClick={() => set({ longOnMarket: !filters.longOnMarket })}
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left"
        >
          <span>
            <span className="block text-xs font-bold text-[#0B192C]">Online da più di 90 giorni</span>
            <span className="block text-[11px] text-slate-500">Venditori spesso più disponibili a trattare</span>
          </span>
          <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${filters.longOnMarket ? 'bg-teal-600' : 'bg-slate-300'}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${filters.longOnMarket ? 'left-[18px]' : 'left-0.5'}`} />
          </span>
        </button>
      </Section>
    </div>
  );
}
