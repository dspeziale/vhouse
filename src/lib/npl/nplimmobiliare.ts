import { prisma } from '@/lib/prisma';
import { CRAWLER_USER_AGENT } from '@/lib/connectors/web-crawler';
import { PROVINCE_BY_REGIONE } from '@/lib/geo/regioni';

/**
 * Immobili a garanzia di crediti deteriorati da NPL Immobiliare (nplimmobiliare.it).
 *
 * Inclusione decisa dall'amministratore il 05/12/2026: i termini d'uso del sito vietano l'estrazione automatizzata.
 * Si leggono solo le schede pubbliche (/immobile/<id>, consentite da robots.txt) e i dati strutturati in chiaro:
 * tipologia, comune, provincia, prezzo, categoria del credito, disponibilità. Niente login, niente contenuti riservati.
 * Richieste lente (2 s); ci si ferma su 403/429/5xx o su pagine anti-bot.
 */

const BASE = 'https://nplimmobiliare.it';
const DELAY_MS = 2000;
export const NPL_TOS_WARNING =
  "I termini d'uso di NPL Immobiliare vietano l'estrazione automatizzata dei contenuti: fonte inclusa su decisione dell'amministratore (05/12/2026).";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
class StopError extends Error {}

async function get(url: string): Promise<string> {
  const r = await fetch(url, { headers: { 'User-Agent': CRAWLER_USER_AGENT, Accept: 'text/html,application/xml' }, signal: AbortSignal.timeout(30000), redirect: 'follow' });
  if (r.status === 403 || r.status === 429 || r.status >= 500) throw new StopError(`NPL Immobiliare: HTTP ${r.status}`);
  if (!r.ok) return '';
  const text = await r.text();
  if (/cf-challenge|cf-turnstile|g-recaptcha|h-captcha|verify you are human|just a moment\.\.\./i.test(text.slice(0, 20000)) && !/"@type":"Product"/.test(text)) {
    throw new StopError('NPL Immobiliare: pagina anti-bot');
  }
  return text;
}

/** province coperte: Roma e le province delle regioni aperte */
const AREA_PROVINCES = new Set(['RM', ...Object.entries(PROVINCE_BY_REGIONE).filter(([r]) => r !== 'Lazio').flatMap(([, p]) => p)]);
const REGION_OF = new Map<string, string>([['RM', 'Lazio'], ...Object.entries(PROVINCE_BY_REGIONE).flatMap(([r, ps]) => ps.map((p) => [p, r] as [string, string]))]);

export interface ParsedNpl {
  title: string;
  propertyType?: string;
  creditCategory?: string;
  comune?: string;
  provincia?: string;
  price?: number;
  available: boolean;
  imageUrl?: string;
}

export function parseNplPage(html: string): ParsedNpl | null {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const d = JSON.parse(m[1]);
      if (d['@type'] !== 'Product') continue;
      const addr = d.areaServed?.address || {};
      const desc = String(d.description || '');
      return {
        title: String(d.name || '').slice(0, 200),
        propertyType: d.category ? String(d.category) : undefined,
        creditCategory: desc.match(/·\s*([A-ZÀ-Ú][A-ZÀ-Ú /_-]{2,40})\s*$/)?.[1]?.trim(),
        comune: addr.addressLocality ? String(addr.addressLocality) : undefined,
        provincia: addr.addressRegion ? String(addr.addressRegion).toUpperCase() : undefined,
        price: Number(d.offers?.price) > 0 ? Math.round(Number(d.offers.price)) : undefined,
        available: !/SoldOut|Discontinued|OutOfStock/i.test(String(d.offers?.availability || '')),
        imageUrl: typeof d.image === 'string' ? d.image : undefined,
      };
    } catch {
      // JSON-LD non valido: si passa al successivo
    }
  }
  return null;
}

/** annuncio già in vHouse con lo stesso comune e prezzo (±2%) */
async function findMatch(comune?: string, price?: number): Promise<string | null> {
  if (!comune || !price) return null;
  const p = await prisma.property.findFirst({
    where: { comune: { equals: comune, mode: 'insensitive' }, price: { gte: Math.round(price * 0.98), lte: Math.round(price * 1.02) }, status: { in: ['ACTIVE', 'PRICE_REDUCED'] } },
    select: { id: true },
    orderBy: { createdAt: 'desc' },
  });
  return p?.id ?? null;
}

const state = globalThis as unknown as { __nplSync?: boolean };

export interface NplSyncResult {
  checked: number;
  created: number;
  updated: number;
  inArea: number;
  remaining: number;
  stopped?: string;
}

/**
 * Legge le schede nuove della sitemap (poi ricontrolla le più vecchie della nostra area per prezzo e disponibilità),
 * fino a maxPages richieste per giro.
 */
export async function syncNplAssets(opts: { maxPages?: number; onProgress?: (s: string) => void } = {}): Promise<NplSyncResult> {
  const result: NplSyncResult = { checked: 0, created: 0, updated: 0, inArea: 0, remaining: 0 };
  if (state.__nplSync) return { ...result, stopped: 'Lettura di NPL Immobiliare già in corso' };
  state.__nplSync = true;
  const maxPages = opts.maxPages ?? 300;
  try {
    const xml = await get(`${BASE}/sitemap-immobili.xml`);
    const ids = [...new Set([...xml.matchAll(/\/immobile\/(\d+)/g)].map((m) => Number(m[1])))];
    const known = new Map((await prisma.nplAsset.findMany({ select: { extId: true, inArea: true, lastSeenAt: true } })).map((a) => [a.extId, a]));
    const fresh = ids.filter((id) => !known.has(id)).sort((a, b) => b - a);
    // ricontrollo: schede della nostra area non viste da più di 7 giorni, le più vecchie prima
    const weekAgo = Date.now() - 7 * 86400000;
    const recheck = [...known.values()].filter((a) => a.inArea && +a.lastSeenAt < weekAgo && ids.includes(a.extId)).sort((a, b) => +a.lastSeenAt - +b.lastSeenAt).map((a) => a.extId);
    // non più in sitemap: non disponibili
    const gone = [...known.keys()].filter((id) => !ids.includes(id));
    if (gone.length) await prisma.nplAsset.updateMany({ where: { extId: { in: gone }, available: true }, data: { available: false } });
    const todo = [...fresh, ...recheck];
    result.remaining = todo.length;
    for (const id of todo.slice(0, maxPages)) {
      opts.onProgress?.(`NPL Immobiliare: scheda ${result.checked + 1}/${Math.min(todo.length, maxPages)}`);
      const url = `${BASE}/immobile/${id}`;
      const html = await get(url);
      await sleep(DELAY_MS);
      result.checked++;
      result.remaining--;
      const p = parseNplPage(html);
      if (!p) continue;
      const inArea = Boolean(p.provincia && AREA_PROVINCES.has(p.provincia));
      const matchedPropertyId = inArea ? await findMatch(p.comune, p.price) : null;
      const data = {
        url,
        title: p.title,
        propertyType: p.propertyType,
        creditCategory: p.creditCategory,
        comune: p.comune,
        provincia: p.provincia,
        regione: p.provincia ? REGION_OF.get(p.provincia) : undefined,
        inArea,
        price: p.price,
        available: p.available,
        imageUrl: p.imageUrl,
        matchedPropertyId,
        lastSeenAt: new Date(),
      };
      if (known.has(id)) {
        await prisma.nplAsset.update({ where: { extId: id }, data });
        result.updated++;
      } else {
        await prisma.nplAsset.create({ data: { extId: id, ...data } });
        result.created++;
      }
      if (inArea) result.inArea++;
    }
  } catch (err) {
    result.stopped = err instanceof Error ? err.message : String(err);
  } finally {
    state.__nplSync = false;
  }
  return result;
}
