import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';

/**
 * Aggiornamento automatico del mercato degli affitti brevi dai dati aperti di Inside Airbnb (insideairbnb.com, CC BY 4.0).
 * Una volta a settimana controlla la pagina "Get the data": se per Roma, Firenze o Napoli c'è un'estrazione più recente
 * di quella salvata, scarica listings.csv.gz, calcola le statistiche per zona OMI (prezzo a notte, notti occupate e ricavi
 * per numero di camere) e le salva in MarketSnapshot("str-market"). Si tengono solo aggregati: nessun dato degli host.
 * I file vengono scaricati dal sito dei dati aperti, non da Airbnb.
 */

export const STR_MARKET_KEY = 'str-market';
/** annunci attivi singoli (solo posizione approssimata, camere, prezzo, notti): per le tariffe nei dintorni */
export const STR_POINTS_KEY = 'str-points';
const PAGE = 'https://insideairbnb.com/get-the-data/';
const CITIES: { city: string; path: string; cat: string | null }[] = [
  { city: 'Roma', path: 'italy/lazio/rome', cat: null },
  { city: 'Firenze', path: 'italy/toscana/florence', cat: 'D612' },
  { city: 'Napoli', path: 'italy/campania/naples', cat: 'F839' },
];
const UA = 'vHouse/1.0 (analisi di mercato; dati aperti Inside Airbnb)';

interface Row {
  lat: number;
  lon: number;
  zone: string | null;
  b: '1' | '2' | '3';
  price: number | null;
  occ: number;
  rev: number | null;
  active: boolean;
  lic: boolean;
}
type Zone = [code: string, bb: number[] | null | undefined, rings: [number, number][][]];

function pip(lon: number, lat: number, ring: [number, number][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}
function zoneOf(lon: number, lat: number, zones: Zone[]) {
  for (const [code, bb, rings] of zones) {
    if (bb && !(bb[0] <= lon && lon <= bb[2] && bb[1] <= lat && lat <= bb[3])) continue;
    if (rings.some((r) => pip(lon, lat, r))) return code;
  }
  return null;
}
const num = (s: string | undefined) => {
  const n = Number(String(s ?? '').replace(/[$,]/g, ''));
  return s && Number.isFinite(n) ? n : null;
};
const median = (v: number[]) => (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2);
const q = (v: number[], p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];

function stats(rows: Row[]) {
  const act = rows.filter((x) => x.active);
  const out: { n: number; nAll: number; licensedPct: number; b: Record<string, unknown> } = {
    n: act.length,
    nAll: rows.length,
    licensedPct: act.length ? Math.round((100 * act.filter((x) => x.lic).length) / act.length) : 0,
    b: {},
  };
  for (const b of ['1', '2', '3'] as const) {
    const g = act.filter((x) => x.b === b && x.price);
    if (g.length < 5) continue;
    const prices = g.map((x) => x.price!).sort((a, c) => a - c);
    const occ = g.map((x) => x.occ).sort((a, c) => a - c);
    const rev = g.map((x) => x.rev).filter((x): x is number => x !== null).sort((a, c) => a - c);
    out.b[b] = {
      n: g.length,
      price: Math.round(median(prices)),
      priceP25: Math.round(q(prices, 0.25)),
      priceP75: Math.round(q(prices, 0.75)),
      occNights: Math.round(median(occ)),
      occP75: Math.round(q(occ, 0.75)),
      rev: rev.length ? Math.round(median(rev)) : null,
      revP75: rev.length ? Math.round(q(rev, 0.75)) : null,
    };
  }
  return out;
}

/** Legge un CSV (anche con campi su più righe tra virgolette) riga per riga, da uno stream di testo. */
async function* csvRows(stream: AsyncIterable<Buffer | string>): AsyncGenerator<string[]> {
  let field = '';
  let row: string[] = [];
  let quoted = false;
  let pendingQuote = false;
  const decoder = new TextDecoder('utf-8');
  for await (const chunk of stream) {
    const text = typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (pendingQuote) {
          pendingQuote = false;
          if (ch === '"') {
            field += '"';
            continue;
          }
          quoted = false;
        } else if (ch === '"') {
          pendingQuote = true;
          continue;
        } else {
          field += ch;
          continue;
        }
      }
      if (ch === '"' && field === '') quoted = true;
      else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n') {
        row.push(field.replace(/\r$/, ''));
        yield row;
        row = [];
        field = '';
      } else field += ch;
    }
  }
  if (field || row.length) {
    row.push(field);
    yield row;
  }
}

async function cityZones(cat: string | null): Promise<Zone[]> {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const dir = path.join(process.cwd(), 'src', 'data');
  if (!cat) {
    const z = JSON.parse(fs.readFileSync(path.join(dir, 'roma-omi-zone.json'), 'utf8')) as { zones: { code: string; bbox?: number[]; rings?: [number, number][][] }[] };
    return z.zones.map((x) => [x.code, x.bbox, x.rings || []]);
  }
  const it = JSON.parse(fs.readFileSync(path.join(dir, 'italia-omi.json'), 'utf8')) as { comuni: Record<string, { z: { k: string; bb?: number[]; r?: [number, number][][] }[] }> };
  return (it.comuni[cat]?.z || []).map((x) => [x.k, x.bb, x.r || []]);
}

export async function buildCity(url: string, cat: string | null) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} su ${url}`);
  const zones = await cityZones(cat);
  const gunzip = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream).pipe(createGunzip());
  let header: string[] | null = null;
  const col: Record<string, number> = {};
  const rows: Row[] = [];
  let snapshot: string | null = null;
  for await (const r of csvRows(gunzip)) {
    if (!header) {
      header = r;
      header.forEach((h, i) => (col[h] = i));
      continue;
    }
    const g = (k: string) => r[col[k]];
    if (g('room_type') !== 'Entire home/apt') continue;
    snapshot ||= g('last_scraped') || null;
    const lat = Number(g('latitude'));
    const lon = Number(g('longitude'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const bd = num(g('bedrooms'));
    let price = num(g('price'));
    if (price !== null && (price < 15 || price > 2000)) price = null;
    rows.push({
      lat,
      lon,
      zone: zoneOf(lon, lat, zones),
      b: !bd || bd <= 1 ? '1' : bd === 2 ? '2' : '3',
      price,
      occ: num(g('estimated_occupancy_l365d')) || 0,
      rev: num(g('estimated_revenue_l365d')),
      active: (num(g('number_of_reviews_ltm')) || 0) >= 1,
      lic: Boolean((g('license') || '').trim()),
    });
  }
  const byZone = new Map<string, Row[]>();
  for (const r of rows) if (r.zone) (byZone.get(r.zone) || byZone.set(r.zone, []).get(r.zone)!).push(r);
  const zonesOut: Record<string, unknown> = {};
  for (const [z, v] of byZone) if (v.filter((x) => x.active).length >= 5) zonesOut[z] = stats(v);
  // [lat×1e4, lon×1e4, camere 1|2|3, prezzo a notte, notti occupate]: nessun identificativo, nessun dato dell'host
  const points = rows.filter((r) => r.active && r.price).map((r) => [Math.round(r.lat * 1e4), Math.round(r.lon * 1e4), Number(r.b), r.price!, Math.round(r.occ)]);
  return { snapshot, all: stats(rows), zones: zonesOut, homes: rows.length, points };
}

export interface StrMarketStatus {
  running: boolean;
  lastCheck?: string;
  lastResult?: string;
}
const g = globalThis as unknown as { __strMarket?: StrMarketStatus };
const status = (g.__strMarket ??= { running: false });
export const strMarketStatus = () => status;

/** Controlla Inside Airbnb e aggiorna le città con un'estrazione nuova. `force`: ricalcola comunque. */
export async function syncStrMarket(force = false): Promise<string> {
  if (status.running) return 'già in corso';
  status.running = true;
  try {
    const html = await fetch(PAGE, { headers: { 'User-Agent': UA } }).then((r) => (r.ok ? r.text() : ''));
    if (!html) throw new Error('pagina di Inside Airbnb non raggiungibile');
    const saved = await prisma.marketSnapshot.findUnique({ where: { key: STR_MARKET_KEY } });
    const data = ((saved?.data as Record<string, unknown>) || {}) as { source?: string; cities?: Record<string, { file?: string } & Record<string, unknown>> };
    const cities = { ...(data.cities || {}) };
    const savedPts = await prisma.marketSnapshot.findUnique({ where: { key: STR_POINTS_KEY } });
    const ptsData = ((savedPts?.data as Record<string, unknown>) || {}) as { cities?: Record<string, { file?: string } & Record<string, unknown>> };
    const ptsCities = { ...(ptsData.cities || {}) };
    const done: string[] = [];
    for (const c of CITIES) {
      const urls = [...html.matchAll(new RegExp(`https://data\\.insideairbnb\\.com/${c.path.replace(/\//g, '\\/')}/(\\d{4}-\\d{2}-\\d{2})/data/listings\\.csv\\.gz`, 'g'))]
        .map((m) => ({ url: m[0], date: m[1] }))
        .sort((a, b) => b.date.localeCompare(a.date));
      const latest = urls[0];
      if (!latest) continue;
      if (!force && cities[c.city]?.file === latest.url && ptsCities[c.city]?.file === latest.url) continue;
      const { points, ...built } = await buildCity(latest.url, c.cat);
      cities[c.city] = { ...built, file: latest.url, published: latest.date };
      ptsCities[c.city] = { snapshot: built.snapshot, file: latest.url, points };
      done.push(`${c.city} ${latest.date} (${built.homes} case, ${Object.keys(built.zones).length} zone)`);
    }
    const payload = { source: 'Inside Airbnb (insideairbnb.com), licenza CC BY 4.0', built: new Date().toISOString().slice(0, 10), cities };
    await prisma.marketSnapshot.upsert({
      where: { key: STR_MARKET_KEY },
      create: { key: STR_MARKET_KEY, data: payload as unknown as Prisma.InputJsonValue, source: 'insideairbnb', checkedAt: new Date() },
      update: { ...(done.length ? { data: payload as unknown as Prisma.InputJsonValue } : {}), checkedAt: new Date() },
    });
    if (done.length) {
      const pts = { source: payload.source, cities: ptsCities } as unknown as Prisma.InputJsonValue;
      await prisma.marketSnapshot.upsert({
        where: { key: STR_POINTS_KEY },
        create: { key: STR_POINTS_KEY, data: pts, source: 'insideairbnb', checkedAt: new Date() },
        update: { data: pts, checkedAt: new Date() },
      });
    }
    status.lastResult = done.length ? `aggiornati: ${done.join('; ')}` : 'nessuna estrazione nuova';
    return status.lastResult;
  } catch (err) {
    status.lastResult = `errore: ${err instanceof Error ? err.message : String(err)}`;
    throw err;
  } finally {
    status.running = false;
    status.lastCheck = new Date().toISOString();
  }
}

let started = false;
/** Controllo settimanale (il primo 10 minuti dopo l'avvio, se l'ultimo ha più di 7 giorni). */
export function startStrMarketScheduler() {
  if (started) return;
  started = true;
  const tick = async () => {
    try {
      const s = await prisma.marketSnapshot.findUnique({ where: { key: STR_MARKET_KEY }, select: { checkedAt: true } });
      if (s && Date.now() - s.checkedAt.getTime() < 7 * 86400000) return;
      console.log('[str-market]', await syncStrMarket());
    } catch (err) {
      console.error('[str-market] aggiornamento non riuscito:', err instanceof Error ? err.message : err);
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(tick, 6 * 3600 * 1000);
  }, 10 * 60 * 1000);
}
