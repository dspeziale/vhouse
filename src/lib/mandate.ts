import { prisma } from '@/lib/prisma';
import { isJunkAdvertiserName } from '@/lib/connectors/advertiser-name';

/**
 * Chi vende gli immobili in pubblicità (idea di Vito, 28/12):
 * - PRIVATO: lo pubblica solo il proprietario;
 * - ESCLUSIVA: lo pubblica una sola agenzia (incarico in esclusiva a un concorrente);
 * - SEMI_ESCLUSIVA: lo pubblicano due o più agenzie diverse.
 * "Anche il proprietario" quando, oltre all'agenzia, c'è anche un annuncio del privato.
 *
 * Lo stesso immobile si riconosce in due modi:
 * 1. annunci già uniti dall'app nello stesso immobile (stessa impronta: zona, prezzo, superficie…);
 * 2. "gemelli": immobili separati con caratteristiche quasi identiche (stessa zona OMI e contratto, superficie entro 3 m²,
 *    stessi locali, prezzo entro l'8%, vicini sulla mappa o nella stessa via) pubblicati da inserzionisti diversi.
 * Le foto non si confrontano (servirebbe scaricarle): un gemello è "probabile", con i motivi scritti.
 */
export type Mandate = 'PRIVATO' | 'ESCLUSIVA' | 'SEMI_ESCLUSIVA';

export interface MandateGroup {
  mandate: Mandate;
  alsoPrivate: boolean;
  agencies: string[];
  /** immobili del gruppo (il primo è il più recente) */
  properties: {
    id: string;
    title: string;
    price: number;
    surfaceSqm: number;
    rooms: number | null;
    quartiere: string | null;
    omiZone: string | null;
    advertiserType: string;
    advertiserName: string | null;
    image: string | null;
    publishedAt: string;
    daysOnMarket: number;
  }[];
  contractType: string;
  /** perché si pensa che siano lo stesso immobile */
  reasons: string[];
  /** l'immobile dice "in esclusiva" nell'annuncio */
  declaredExclusive: boolean;
}

const ACTIVE = ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] as const;
const PORTALS = /(^|\.)(immobiliare|idealista|casa|subito|wikicasa|bakeca|trovacasa|tecnocasa|astegiudiziarie|asteannunci|pvp\.giustizia|portaleaste|google|facebook)\./i;

/** Chiave dell'agenzia: nome ripulito (senza "srl", "immobiliare", "agenzia"…), altrimenti telefono, altrimenti sito. */
export function agencyKey(name: string | null | undefined, phone?: string | null, url?: string | null): string | null {
  if (!isJunkAdvertiserName(name)) {
    const n = String(name)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/\b(s\.?r\.?l\.?s?|s\.?a\.?s\.?|s\.?n\.?c\.?|s\.?p\.?a\.?|immobiliare|immobiliari|agenzia|real estate|group|gruppo|studio|di)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (n.length >= 3) return `n:${n}`;
  }
  const digits = String(phone || '').replace(/\D/g, '').replace(/^(0039|39)(?=3|0)/, '');
  if (digits.length >= 8) return `t:${digits}`;
  try {
    const host = url ? new URL(url).hostname.replace(/^www\./, '') : '';
    if (host && !PORTALS.test(`.${host}`)) return `s:${host}`;
  } catch {
    /* link non valido */
  }
  return null;
}

interface Row {
  id: string;
  title: string;
  price: number;
  surfaceSqm: number;
  rooms: number | null;
  floor: string | null;
  address: string | null;
  quartiere: string | null;
  omiZone: string | null;
  latitude: number | null;
  longitude: number | null;
  contractType: string;
  advertiserType: string;
  advertiserName: string | null;
  advertiserPhone: string | null;
  images: string[];
  publishedAt: Date;
  daysOnMarket: number;
  listingExtras: unknown;
  listings: { originalUrl: string | null; contacts: unknown; isActive: boolean }[];
}

/**
 * Agenzie e presenza del privato di un immobile, dai suoi annunci uniti.
 * Ogni annuncio conta per una sola agenzia: il contatto "Agenzia" dell'annuncio, altrimenti il sito dell'agenzia
 * da cui viene. Gli agenti (persone) non sono agenzie diverse: sono della stessa agenzia dell'annuncio.
 */
function sides(p: Row): { agencies: Map<string, string>; privateSide: boolean } {
  const agencies = new Map<string, string>();
  let privateSide = p.advertiserType === 'PRIVATO';
  for (const l of p.listings) {
    if (!l.isActive) continue;
    const contacts = Array.isArray(l.contacts) ? (l.contacts as { role?: string; name?: string; mobile?: string; phone?: string }[]) : [];
    if (contacts.some((c) => String(c.role || '').toLowerCase() === 'privato')) privateSide = true;
    const ag = contacts.find((c) => /^agenzia/i.test(String(c.role || '')) && !isJunkAdvertiserName(c.name));
    const k = ag ? agencyKey(ag.name, null, null) : agencyKey(null, null, l.originalUrl);
    if (k && !agencies.has(k)) agencies.set(k, ag?.name || k.slice(2));
  }
  // nessun annuncio dice l'agenzia: vale l'inserzionista dell'immobile
  if (!agencies.size && p.advertiserType !== 'PRIVATO') {
    const k = agencyKey(p.advertiserName, p.advertiserPhone, null);
    if (k) agencies.set(k, p.advertiserName || k.slice(2));
  }
  return { agencies, privateSide };
}

const street = (a: string | null) =>
  (a || '')
    .toLowerCase()
    .replace(/,.*$/, '')
    .replace(/[^a-zà-ù ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function distM(a: Row, b: Row): number | null {
  if (a.latitude == null || a.longitude == null || b.latitude == null || b.longitude == null) return null;
  const dy = (a.latitude - b.latitude) * 111_320;
  const dx = (a.longitude - b.longitude) * 111_320 * Math.cos((a.latitude * Math.PI) / 180);
  return Math.sqrt(dx * dx + dy * dy);
}

/** Motivi per cui due immobili sembrano lo stesso, oppure null. */
function twinReasons(a: Row, b: Row): string[] | null {
  if (a.contractType !== b.contractType || !a.omiZone || a.omiZone !== b.omiZone) return null;
  if (Math.abs(a.surfaceSqm - b.surfaceSqm) > 3) return null;
  if (a.rooms == null || b.rooms == null || a.rooms !== b.rooms) return null;
  if (Math.abs(a.price - b.price) / Math.max(a.price, b.price) > 0.08) return null;
  if (a.floor && b.floor && a.floor.trim().toLowerCase() !== b.floor.trim().toLowerCase()) return null;
  const d = distM(a, b);
  const sameStreet = street(a.address).length > 4 && street(a.address) === street(b.address);
  if (d != null && d > 400 && !sameStreet) return null;
  if (d == null && !sameStreet) return null;
  const r = [`stessa zona OMI ${a.omiZone}`, a.surfaceSqm === b.surfaceSqm ? `stessa superficie (${a.surfaceSqm} m²)` : `superficie quasi uguale (${a.surfaceSqm} e ${b.surfaceSqm} m²)`, `${a.rooms} locali`];
  r.push(a.price === b.price ? 'stesso prezzo' : 'prezzo entro l’8%');
  if (sameStreet) r.push('stessa via');
  else if (d != null) r.push(`a ${Math.round(d)} m sulla mappa`);
  return r;
}

let cache: { at: number; key: string; groups: MandateGroup[]; unreliable: number } | null = null;

/** Più agenzie di così sullo stesso immobile = annunci diversi uniti per errore: il gruppo non si classifica. */
const MAX_AGENCIES = 6;

/** Immobili esclusi nell'ultimo calcolo perché uniscono annunci di troppe agenzie (da verificare). */
export function lastUnreliableCount(): number {
  return cache?.unreliable ?? 0;
}

/** Gruppi di immobili attivi con il loro tipo di incarico. Tenuto in memoria 30 minuti. */
export async function mandateGroups(opts: { contract?: 'VENDITA' | 'AFFITTO'; force?: boolean } = {}): Promise<MandateGroup[]> {
  const key = opts.contract || 'ALL';
  if (!opts.force && cache && cache.key === key && Date.now() - cache.at < 30 * 60000) return cache.groups;
  const rows = (await prisma.property.findMany({
    where: { status: { in: [...ACTIVE] }, isDemoData: false, ...(opts.contract ? { contractType: opts.contract } : {}), auctionDate: null, NOT: { title: { startsWith: '[ASTA]' } } },
    select: {
      id: true, title: true, price: true, surfaceSqm: true, rooms: true, floor: true, address: true, quartiere: true, omiZone: true,
      latitude: true, longitude: true, contractType: true, advertiserType: true, advertiserName: true, advertiserPhone: true,
      images: true, publishedAt: true, daysOnMarket: true, listingExtras: true,
      listings: { select: { originalUrl: true, contacts: true, isActive: true } },
    },
  })) as unknown as Row[];

  // gemelli: si confrontano solo immobili con stesso contratto, zona OMI e locali, ordinati per superficie
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const r = find(p);
    parent.set(x, r);
    return r;
  };
  const reasons = new Map<string, string[]>();
  const side = new Map(rows.map((r) => [r.id, sides(r)]));
  const buckets = new Map<string, Row[]>();
  for (const r of rows) {
    if (!r.omiZone || r.rooms == null) continue;
    const k = `${r.contractType}|${r.omiZone}|${r.rooms}`;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(r);
  }
  for (const list of buckets.values()) {
    list.sort((a, b) => a.surfaceSqm - b.surfaceSqm);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length && list[j].surfaceSqm - list[i].surfaceSqm <= 3; j++) {
        const a = list[i];
        const b = list[j];
        // stesso inserzionista: sono due immobili simili della stessa agenzia, non lo stesso immobile
        const sa = side.get(a.id)!;
        const sb = side.get(b.id)!;
        const sameAdvertiser =
          (a.advertiserType === 'PRIVATO' && b.advertiserType === 'PRIVATO' && (a.advertiserPhone || '') === (b.advertiserPhone || '')) ||
          [...sa.agencies.keys()].some((k) => sb.agencies.has(k));
        if (sameAdvertiser) continue;
        const r = twinReasons(a, b);
        if (!r) continue;
        const ra = find(a.id);
        const rb = find(b.id);
        if (ra !== rb) parent.set(ra, rb);
        reasons.set(find(a.id), r);
      }
    }
  }

  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const k = find(r.id);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  const out: MandateGroup[] = [];
  let unreliable = 0;
  for (const [root, list] of groups) {
    const agencies = new Map<string, string>();
    let privateSide = false;
    for (const r of list) {
      const s = side.get(r.id)!;
      for (const [k, v] of s.agencies) if (!agencies.has(k)) agencies.set(k, v);
      privateSide ||= s.privateSide;
    }
    if (agencies.size > MAX_AGENCIES) {
      unreliable += list.length;
      continue;
    }
    // agenzia senza nome né telefono: conta comunque come una agenzia
    const agencyCount = agencies.size || (list.some((r) => r.advertiserType !== 'PRIVATO') ? 1 : 0);
    const mandate: Mandate = agencyCount === 0 ? 'PRIVATO' : agencyCount === 1 ? 'ESCLUSIVA' : 'SEMI_ESCLUSIVA';
    list.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
    out.push({
      mandate,
      alsoPrivate: mandate !== 'PRIVATO' && privateSide,
      agencies: [...agencies.values()],
      contractType: list[0].contractType,
      reasons: list.length > 1 ? reasons.get(root) || reasons.get(find(list[0].id)) || [] : list[0].listings.filter((l) => l.isActive).length > 1 ? ['annunci uniti dall’app nello stesso immobile'] : [],
      declaredExclusive: list.some((r) => {
        const labels = (r.listingExtras as { labels?: string[] } | null)?.labels || [];
        return labels.some((l) => /esclusiv/i.test(l));
      }),
      properties: list.map((r) => ({
        id: r.id,
        title: r.title,
        price: r.price,
        surfaceSqm: r.surfaceSqm,
        rooms: r.rooms,
        quartiere: r.quartiere,
        omiZone: r.omiZone,
        advertiserType: r.advertiserType,
        advertiserName: r.advertiserName,
        image: r.images[0] || null,
        publishedAt: r.publishedAt.toISOString(),
        daysOnMarket: r.daysOnMarket,
      })),
    });
  }
  cache = { at: Date.now(), key, groups: out, unreliable };
  return out;
}

/** Tipo di incarico per immobile (id → gruppo). */
export async function mandateByProperty(contract?: 'VENDITA' | 'AFFITTO'): Promise<Map<string, MandateGroup>> {
  const m = new Map<string, MandateGroup>();
  for (const g of await mandateGroups({ contract })) for (const p of g.properties) m.set(p.id, g);
  return m;
}
