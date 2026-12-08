import type { NotificationType } from '@prisma/client';

/**
 * Preferenze di notifica di ciascun utente (Impostazioni → Notifiche).
 * - types: quali tipi di notifica inviare su email e Telegram (nell'app restano comunque visibili);
 * - quiet: fascia oraria senza invii (le notifiche partono alla fine della fascia);
 * - newListings: filtri sui nuovi annunci arrivati dagli avvisi di Immobiliare.it (e degli altri portali).
 */
export interface NewListingFilters {
  enabled: boolean;
  regioni: string[];
  /** comuni o quartieri: basta che uno corrisponda */
  zone: string[];
  contract: 'VENDITA' | 'AFFITTO' | 'TUTTI';
  propertyTypes: string[];
  minPrice: number | null;
  maxPrice: number | null;
  minSqm: number | null;
  maxSqm: number | null;
  maxPriceSqm: number | null;
  minRooms: number | null;
  onlyPrivate: boolean;
  withPhone: boolean;
  excludeAuctions: boolean;
  /** sconto minimo rispetto al mercato della zona (%, es. 10 = almeno 10% sotto) */
  minDiscountPct: number | null;
}

export interface NotificationPrefs {
  types: Record<NotificationType, boolean>;
  quiet: { enabled: boolean; from: string; to: string };
  newListings: NewListingFilters;
}

export const NOTIFICATION_TYPES: { type: NotificationType; label: string; desc: string }[] = [
  { type: 'NUOVO_ANNUNCIO', label: 'Nuovi annunci', desc: 'Annunci da Immobiliare.it e ricerche salvate' },
  { type: 'RIBASSO_PREZZO', label: 'Ribassi di prezzo', desc: 'Immobili che hai seguito o assegnati a te' },
  { type: 'NUOVA_OPPORTUNITA', label: 'Nuove opportunità', desc: 'Immobili con Opportunity Score alto' },
  { type: 'POSSIBILE_BNB', label: 'Possibili B&B', desc: 'Nuovi immobili in vendita adatti ad affitto breve (rendono almeno il 30% più dell’affitto lungo)' },
  { type: 'ANNUNCIO_RIMOSSO', label: 'Annunci ritirati', desc: 'Immobili tolti dai portali' },
  { type: 'ANNUNCIO_RIPUBBLICATO', label: 'Annunci ripubblicati', desc: 'Immobili ritirati e rimessi online (spesso per risalire nelle liste)' },
  { type: 'NUOVO_CONTATTO', label: 'Nuovi contatti', desc: 'Contatti e richieste in arrivo' },
  { type: 'APPUNTAMENTO_IMMINENTE', label: 'Appuntamenti', desc: 'Promemoria degli appuntamenti in agenda' },
  { type: 'RICONTATTO', label: 'Richiami', desc: 'Contatti da richiamare' },
  { type: 'TRATTATIVA_FERMA', label: 'Trattative ferme', desc: 'Trattative senza novità da giorni' },
  { type: 'PROMEMORIA', label: 'Promemoria', desc: 'Richiami del giorno, atti abbinati, aggiornamenti' },
];

export const DEFAULT_NEW_LISTINGS: NewListingFilters = {
  enabled: true,
  regioni: [],
  zone: [],
  contract: 'VENDITA',
  propertyTypes: [],
  minPrice: null,
  maxPrice: null,
  minSqm: null,
  maxSqm: null,
  maxPriceSqm: null,
  minRooms: null,
  onlyPrivate: false,
  withPhone: false,
  excludeAuctions: false,
  minDiscountPct: null,
};

export function defaultPrefs(): NotificationPrefs {
  return {
    types: Object.fromEntries(NOTIFICATION_TYPES.map((t) => [t.type, true])) as Record<NotificationType, boolean>,
    quiet: { enabled: false, from: '21:00', to: '08:00' },
    newListings: { ...DEFAULT_NEW_LISTINGS },
  };
}

const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()).slice(0, 100) : []);
const hhmm = (v: unknown, d: string) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);

/** Preferenze salvate (JSON libero) completate con i valori predefiniti. */
export function readPrefs(raw: unknown): NotificationPrefs {
  const d = defaultPrefs();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const types = (r.types && typeof r.types === 'object' ? r.types : {}) as Record<string, unknown>;
  for (const t of NOTIFICATION_TYPES) if (typeof types[t.type] === 'boolean') d.types[t.type] = types[t.type] as boolean;
  const q = (r.quiet && typeof r.quiet === 'object' ? r.quiet : {}) as Record<string, unknown>;
  d.quiet = { enabled: q.enabled === true, from: hhmm(q.from, d.quiet.from), to: hhmm(q.to, d.quiet.to) };
  const n = (r.newListings && typeof r.newListings === 'object' ? r.newListings : {}) as Record<string, unknown>;
  d.newListings = {
    enabled: n.enabled !== false,
    regioni: strList(n.regioni),
    zone: strList(n.zone),
    contract: n.contract === 'AFFITTO' || n.contract === 'TUTTI' ? n.contract : 'VENDITA',
    propertyTypes: strList(n.propertyTypes),
    minPrice: numOrNull(n.minPrice),
    maxPrice: numOrNull(n.maxPrice),
    minSqm: numOrNull(n.minSqm),
    maxSqm: numOrNull(n.maxSqm),
    maxPriceSqm: numOrNull(n.maxPriceSqm),
    minRooms: numOrNull(n.minRooms),
    onlyPrivate: n.onlyPrivate === true,
    withPhone: n.withPhone === true,
    excludeAuctions: n.excludeAuctions === true,
    minDiscountPct: numOrNull(n.minDiscountPct),
  };
  return d;
}

export interface ListingForFilter {
  title: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number | null;
  rooms: number | null;
  propertyType: string;
  contractType: string;
  advertiserType: string;
  advertiserPhone: string | null;
  otherPhones: string | null;
  comune: string;
  quartiere: string | null;
  regione: string | null;
  zoneDeviationPct: number | null;
}

const low = (s: string | null | undefined) => (s || '').trim().toLowerCase();

/** Il nuovo annuncio supera i filtri dell'utente? */
export function matchesNewListing(f: NewListingFilters, p: ListingForFilter): boolean {
  if (!f.enabled) return false;
  if (f.contract !== 'TUTTI' && p.contractType !== f.contract) return false;
  if (f.regioni.length && !f.regioni.includes(p.regione || '')) return false;
  if (f.zone.length) {
    const z = f.zone.map(low);
    if (!z.includes(low(p.comune)) && !z.includes(low(p.quartiere))) return false;
  }
  if (f.propertyTypes.length && !f.propertyTypes.includes(p.propertyType)) return false;
  if (f.minPrice !== null && p.price < f.minPrice) return false;
  if (f.maxPrice !== null && p.price > f.maxPrice) return false;
  if (f.minSqm !== null && p.surfaceSqm < f.minSqm) return false;
  if (f.maxSqm !== null && p.surfaceSqm > f.maxSqm) return false;
  const ppsqm = p.pricePerSqm ?? (p.surfaceSqm > 0 ? p.price / p.surfaceSqm : null);
  if (f.maxPriceSqm !== null && (ppsqm === null || ppsqm > f.maxPriceSqm)) return false;
  if (f.minRooms !== null && (p.rooms ?? 0) < f.minRooms) return false;
  if (f.onlyPrivate && p.advertiserType !== 'PRIVATO') return false;
  if (f.withPhone && !p.advertiserPhone?.trim() && !p.otherPhones?.trim()) return false;
  if (f.excludeAuctions && p.title.startsWith('[ASTA]')) return false;
  // zoneDeviationPct negativo = sotto il mercato della zona; senza stima l'annuncio non passa il filtro
  if (f.minDiscountPct !== null && f.minDiscountPct > 0 && (p.zoneDeviationPct === null || -p.zoneDeviationPct < f.minDiscountPct)) return false;
  return true;
}

/** Ora corrente (Europe/Rome) dentro la fascia senza invii? La fascia può scavalcare la mezzanotte. */
export function inQuietHours(q: NotificationPrefs['quiet'], now = new Date()): boolean {
  if (!q.enabled || q.from === q.to) return false;
  const hm = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  return q.from < q.to ? hm >= q.from && hm < q.to : hm >= q.from || hm < q.to;
}
