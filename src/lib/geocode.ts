import fs from 'node:fs';
import path from 'node:path';
import { normText, splitAddress } from './deeds/normalize';
import { GEO_ZONE } from './connectors/geo-coords';

/**
 * Posizione dall'indirizzo scritto nell'annuncio (Roma): via e civico letti da indirizzo, titolo e descrizione,
 * cercati nell'elenco di vie e civici di OpenStreetMap (src/data/roma-civici.json, scripts/build-roma-civici.ts).
 * Nessun servizio esterno: tutto in locale.
 *
 *  - CIVICO: il civico esiste in OSM → punto esatto del portone
 *  - CIVICO_VICINO: il civico manca, si usa il più vicino sulla stessa via (stesso lato se possibile)
 *  - VIA: solo la via → il tratto della via più vicino alla zona dell'annuncio
 *
 * È la via dichiarata dall'inserzionista: isAddressVerified resta false.
 */

export type GeoPrecision = 'CIVICO' | 'CIVICO_VICINO' | 'VIA';
export interface GeoResult {
  lat: number;
  lon: number;
  precision: GeoPrecision;
  street: string;
  civic: string | null;
  from: 'INDIRIZZO' | 'TITOLO' | 'DESCRIZIONE';
}

type Pt = [number, number];
interface CiviciFile {
  /** via → "civico:lat:lon|…" (lat = 41 + n/1e5, lon = 12 + n/1e5) */
  civici: Record<string, string>;
  /** via → "lat:lon|…" */
  streets: Record<string, string>;
}
let data: CiviciFile | null = null;
function load(): CiviciFile {
  if (data) return data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'roma-civici.json'), 'utf8')) as CiviciFile;
  } catch {
    data = { civici: {}, streets: {} };
  }
  return data;
}
const dec = (a: string, b: string): Pt => [Math.round((41 + Number(a) / 1e5) * 1e5) / 1e5, Math.round((12 + Number(b) / 1e5) * 1e5) / 1e5];
// decodifica solo delle vie richieste (il file intero resta come testo)
const civCache = new Map<string, Record<string, Pt> | null>();
const strCache = new Map<string, Pt[]>();
function civiciOf(street: string): Record<string, Pt> | null {
  if (civCache.has(street)) return civCache.get(street)!;
  const raw = load().civici[street];
  let out: Record<string, Pt> | null = null;
  if (raw) {
    out = {};
    for (const item of raw.split('|')) {
      const [n, a, b] = item.split(':');
      out[n] = dec(a, b);
    }
  }
  if (civCache.size > 5000) civCache.clear();
  civCache.set(street, out);
  return out;
}
function streetPoints(street: string): Pt[] {
  const hit = strCache.get(street);
  if (hit) return hit;
  const raw = load().streets[street];
  const pts = raw ? raw.split('|').map((x) => dec(...(x.split(':') as [string, string]))) : [];
  if (strCache.size > 5000) strCache.clear();
  strCache.set(street, pts);
  return pts;
}
export function hasCiviciData(): boolean {
  return Object.keys(load().streets).length > 0;
}
const known = (k: string) => {
  const d = load();
  return Boolean(d.civici[k] || d.streets[k]);
};

const TYPES =
  'circonvallazione|lungotevere|passeggiata|piazzale|vicoletto|vicolo|piazza|viale|largo|corso|strada|salita|clivo|borgo|galleria|via|v\\.\\s?le|p\\.\\s?zza|p\\.\\s?za|p\\.\\s?le|l\\.\\s?go|c\\.\\s?so';
const ADDR_G = new RegExp(`\\b(${TYPES})\\s+([^;|()\\n]{2,90})`, 'gi');
// parole prima della via che indicano un riferimento vicino, non l'indirizzo dell'immobile
const NEAR = /(vicin[oaie]|pochi passi|passi da|adiacent|pressi|nelle vicinanze|fermata|metro|stazione|di fronte|angolo|parallela|traversa d|a \d+\s*(m|metri|min|minuti)\b|raggiungibile|servit[oa] da|collegat[oa]|dista|distanza|fronte|accanto|dietro|altezza)[^.]{0,25}$/i;
// dopo il numero: misure, prezzi, piani… (non è un civico)
const NOT_CIVIC = /^\s*(mq|m2|m²|metri|mt|euro|€|%|anni|km|minuti|min|piano|°|ª|º|locali|vani|camere|bagni|posti)/i;

interface Cand {
  street: string;
  civic: string | null;
  near: boolean;
  from: GeoResult['from'];
  order: number;
}

const ROMAN: Record<string, string> = {
  i: 'primo', ii: 'secondo', iii: 'terzo', iv: 'quarto', v: 'quinto', vi: 'sesto', vii: 'settimo', viii: 'ottavo', ix: 'nono', x: 'decimo',
  xi: 'undicesimo', xii: 'dodicesimo', xiii: 'tredicesimo', xiv: 'quattordicesimo', xv: 'quindicesimo', xvi: 'sedicesimo', xvii: 'diciassettesimo',
  xviii: 'diciottesimo', xix: 'diciannovesimo', xx: 'ventesimo', xxi: 'ventunesimo', xxiii: 'ventitreesimo',
};
const ROMAN_BACK = Object.fromEntries(Object.entries(ROMAN).map(([k, v]) => [v, k]));
let byFirst: Map<string, string[]> | null = null;
let byLast: Map<string, string[]> | null = null;
function indexes() {
  if (byFirst && byLast) return { byFirst, byLast };
  byFirst = new Map();
  byLast = new Map();
  const d = load();
  for (const k of new Set([...Object.keys(d.civici), ...Object.keys(d.streets)])) {
    const w = k.split(' ');
    (byFirst.get(w[0]) || byFirst.set(w[0], []).get(w[0])!).push(k);
    (byLast.get(w[w.length - 1]) || byLast.set(w[w.length - 1], []).get(w[w.length - 1])!).push(k);
  }
  return { byFirst, byLast };
}
/**
 * Forme alternative di una via non trovata: "innocenzo xi" ↔ "innocenzo undicesimo"; nome troncato dal portale
 * ("Carlo Pirzio....") se una sola via comincia così; solo il cognome ("via Cimarosa") se una sola via finisce così.
 */
function aliasOf(street: string, opt: { truncated: boolean; proper: boolean }): string | null {
  const w = street.split(' ');
  const swapped = w.map((x) => ROMAN[x] || ROMAN_BACK[x] || x).join(' ');
  if (swapped !== street && known(swapped)) return swapped;
  const { byFirst, byLast } = indexes();
  if (opt.truncated && street.length >= 6) {
    const hits = (byFirst.get(w[0]) || []).filter((k) => k.startsWith(street + ' '));
    if (hits.length === 1) return hits[0];
  }
  if (opt.proper && !opt.truncated && street.length >= 5) {
    const hits = (byLast.get(w[w.length - 1]) || []).filter((k) => k.endsWith(' ' + street));
    if (hits.length === 1) return hits[0];
  }
  return null;
}

/** Vie (e civici) di Roma citate nel testo, nell'ordine in cui compaiono. */
function candidatesIn(text: string, from: GeoResult['from'], base: number): Cand[] {
  const out: Cand[] = [];
  ADDR_G.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ADDR_G.exec(text))) {
    const rest = m[2];
    // nome troncato dal portale ("via Giuseppe.... Ottimo stato"): niente
    const words = rest.split(/\s+/);
    let found: { street: string; used: number; civic: string | null } | null = null;
    // 1) nome esatto, dal più lungo al più corto; 2) forme alternative (numeri romani, nome parziale)
    for (const pass of [1, 2]) {
      for (let n = Math.min(8, words.length); n >= 1 && !found; n--) {
        const rawPiece = words.slice(0, n).join(' ');
        const truncated = /\.{2,}|…/.test(rawPiece);
        if (truncated && (pass === 1 || !/^[^.…]+(\.{2,}|…)$/.test(rawPiece))) continue;
        const piece = rawPiece.replace(/(\.{2,}|…)$/, '').replace(/[,.:]+$/, '');
        // splitAddress separa anche il civico: "Cassia 1219" → via "cassia", civico "1219"
        const sa = splitAddress(`${m[1]} ${piece}`);
        if (!sa.street || sa.street.length < 3) continue;
        let key: string | null = known(sa.street) ? sa.street : null;
        if (!key && pass === 2) key = aliasOf(sa.street, { truncated, proper: /^[A-ZÀ-Ý]/.test(piece) });
        if (key) found = { street: key, used: n, civic: sa.civic && /^\d{1,4}[a-z]?$/.test(sa.civic) && !NOT_CIVIC.test(words.slice(n).join(' ')) ? sa.civic : null };
      }
      if (found) break;
    }
    if (!found) continue;
    // civico subito dopo il nome: ", 12", " 12/A", " n. 12", " civico 12"
    const after = words.slice(found.used).join(' ');
    const c = /^[\s,]*(?:n\.?\s*|n°\s*|nr\.?\s*|civico\s*)?(\d{1,4})\s*(?:\/?\s*([a-z])\b)?/i.exec(after);
    const civic = found.civic || (c && !NOT_CIVIC.test(after.slice(c[0].length)) && Number(c[1]) > 0 ? `${c[1]}${(c[2] || '').toLowerCase()}` : null);
    const before = text.slice(Math.max(0, m.index - 60), m.index);
    out.push({ street: found.street, civic, near: NEAR.test(before), from, order: base + m.index });
  }
  return out;
}

const km = (a: Pt, b: Pt) => {
  const dy = (a[0] - b[0]) * 111.32;
  const dx = (a[1] - b[1]) * 111.32 * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(dx, dy);
};

const zoneByNorm = new Map(Object.entries(GEO_ZONE).map(([k, v]) => [normText(k), v]));
/** Zona scritta nel titolo dei portali: "Trilocale via X 12, Mazzini - Delle Vittorie, Roma" → centro di Mazzini. */
function titleZone(title: string): Pt | null {
  const parts = title.split(',').map((s) => s.trim());
  if (parts.length < 3) return null;
  for (const seg of parts.slice(1, -1).reverse()) {
    for (const name of seg.split(/\s+-\s+|\//)) {
      const c = zoneByNorm.get(normText(name));
      if (c) return c;
    }
  }
  return null;
}

/**
 * Civico mancante in OSM: si stima tra i due civici noti più vicini della stessa via (stesso lato se possibile),
 * in proporzione al numero; se ce n'è uno solo vicino, quello.
 */
function nearestCivic(map: Record<string, Pt>, civic: string): Pt | null {
  const n = parseInt(civic, 10);
  if (!n) return null;
  const nums = Object.entries(map)
    .map(([k, p]) => ({ v: parseInt(k, 10), p }))
    .filter((x) => x.v > 0);
  for (const sameSide of [true, false]) {
    const list = nums.filter((x) => !sameSide || x.v % 2 === n % 2);
    let lo: { v: number; p: Pt } | null = null;
    let hi: { v: number; p: Pt } | null = null;
    for (const x of list) {
      if (x.v <= n && (!lo || x.v > lo.v)) lo = x;
      if (x.v >= n && (!hi || x.v < hi.v)) hi = x;
    }
    if (lo && hi && hi.v - lo.v <= 120) {
      if (hi.v === lo.v) return lo.p;
      const t = (n - lo.v) / (hi.v - lo.v);
      return [lo.p[0] + (hi.p[0] - lo.p[0]) * t, lo.p[1] + (hi.p[1] - lo.p[1]) * t];
    }
    const one = [lo, hi].filter(Boolean).sort((a, b) => Math.abs(a!.v - n) - Math.abs(b!.v - n))[0];
    if (one && Math.abs(one.v - n) <= (sameSide ? 30 : 12)) return one.p;
  }
  return null;
}

function nearestPoint(pts: Pt[], anchor: Pt | null): Pt {
  if (!anchor) {
    // senza riferimenti: il punto mediano della via
    const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return s[Math.floor(s.length / 2)];
  }
  return pts.reduce((best, p) => (km(p, anchor) < km(best, anchor) ? p : best), pts[0]);
}

/**
 * Posizione dell'immobile dalla via scritta nell'annuncio. anchor: centro della zona dell'annuncio (quartiere o zona OMI),
 * serve a scegliere il tratto giusto delle vie lunghe e a scartare vie omonime lontane.
 */
export function geocodeListing(p: { address?: string | null; title: string; description?: string | null; anchor?: Pt | null }): GeoResult | null {
  if (!hasCiviciData()) return null;
  const desc = (p.description || '').replace(/annuncio ricevuto con l'avviso email[\s\S]*$/i, '');
  const cands = [
    ...(p.address ? candidatesIn(p.address, 'INDIRIZZO', 0) : []),
    ...candidatesIn(p.title, 'TITOLO', 10_000),
    ...candidatesIn(desc, 'DESCRIZIONE', 20_000),
  ];
  if (!cands.length) return null;
  // stessa via con e senza civico (es. indirizzo "via Cassia" e titolo "via Cassia, 1219"): il civico vale per tutte
  for (const c of cands) if (!c.civic) c.civic = cands.find((x) => x.street === c.street && x.civic)?.civic || null;
  const anchor = titleZone(p.title) || p.anchor || null;

  // ordine di fiducia: indirizzo e titolo prima della descrizione; nella descrizione prima le vie con civico;
  // le vie citate come riferimento ("a due passi da via…") solo se non c'è altro
  const rank = (c: Cand) => (c.near ? 100 : 0) + (c.from === 'DESCRIZIONE' ? (c.civic ? 10 : 20) : 0) + c.order / 1e6;
  const sorted = [...cands].sort((a, b) => rank(a) - rank(b));

  for (const c of sorted) {
    const civMap = civiciOf(c.street);
    const sp = streetPoints(c.street);
    const pts = sp.length ? sp : civMap ? Object.values(civMap) : [];
    if (!pts.length) continue;
    let res: GeoResult | null = null;
    if (c.civic && civMap) {
      const exact = civMap[c.civic] || civMap[String(parseInt(c.civic, 10))];
      if (exact) res = { lat: exact[0], lon: exact[1], precision: 'CIVICO', street: c.street, civic: c.civic, from: c.from };
      else {
        const nb = nearestCivic(civMap, c.civic);
        if (nb) res = { lat: nb[0], lon: nb[1], precision: 'CIVICO_VICINO', street: c.street, civic: c.civic, from: c.from };
      }
    }
    // via omonima lontana dalla zona dell'annuncio: si ripiega sul tratto più vicino alla zona
    if (res && anchor && km([res.lat, res.lon], anchor) > 6) {
      const np = nearestPoint(pts, anchor);
      if (km(np, anchor) < km([res.lat, res.lon], anchor) - 2) res = null;
    }
    if (!res) {
      const np = nearestPoint(pts, anchor);
      // un riferimento citato ("vicino a via…") lontano dalla zona non dice dove sta l'immobile
      if (c.near && anchor && km(np, anchor) > 1.5) continue;
      // la sola via, lontana più di 8 km dalla zona dell'annuncio: probabilmente un'altra via omonima o un errore
      if (c.from === 'DESCRIZIONE' && anchor && km(np, anchor) > 8) continue;
      res = { lat: np[0], lon: np[1], precision: 'VIA', street: c.street, civic: c.civic, from: c.from };
    }
    return res;
  }
  return null;
}
