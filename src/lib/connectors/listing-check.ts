import type { NormalizedPropertyInput } from './types';
import { extractPropertiesFromBody, lastExtractionNote } from './url-parser';
import { extractListingContacts, type ListingContact } from './contact-extract';
import { htmlToText } from './listing-extract';
import { statusFromLabels } from './listing-extras';
import { AUCTION_HOST_RE, extractListingDocuments, type ListingDocument } from './document-extract';
import { extractListingImages } from './image-extract';
import {
  isBotChallengePage,
  isPathAllowed,
  parseRobots,
  politeFetch,
  type RobotsRules,
} from './web-crawler';

/**
 * Verifica puntuale di un annuncio già importato: serve all'aggiornamento periodico per capire
 * se un immobile non più incontrato dal crawler è stato ritirato/venduto o è ancora online.
 * Rispetta robots.txt e un intervallo minimo tra richieste allo stesso sito.
 */
export type ListingCheckStatus = 'ACTIVE' | 'GONE' | 'SOLD' | 'UNKNOWN';

export interface ListingCheckResult {
  status: ListingCheckStatus;
  reason: string;
  /** annuncio ancora online: dati aggiornati (prezzo ecc.) da reimportare */
  items?: NormalizedPropertyInput[];
  /** contatti presenti nella pagina (anche se la scheda non è più estraibile) */
  contacts?: ListingContact[];
  documents?: ListingDocument[];
  images?: string[];
}

const MIN_DELAY_MS = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function samePath(a: URL, b: URL): boolean {
  const norm = (u: URL) => u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '').toLowerCase();
  return norm(a) === norm(b);
}

export class ListingChecker {
  private robots = new Map<string, RobotsRules | 'DENY'>();
  private lastHit = new Map<string, number>();

  private async getRobots(origin: string): Promise<RobotsRules | 'DENY'> {
    const cached = this.robots.get(origin);
    if (cached) return cached;
    let rules: RobotsRules | 'DENY' = { rules: [], crawlDelayMs: 0, sitemaps: [] };
    try {
      const r = await politeFetch(`${origin}/robots.txt`, 'text/plain');
      if (r.status === 401 || r.status === 403) rules = 'DENY';
      else if (r.ok) rules = parseRobots(await r.text());
    } catch {
      // robots.txt irraggiungibile: regole di default
    }
    this.robots.set(origin, rules);
    return rules;
  }

  async check(rawUrl: string): Promise<ListingCheckResult> {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      return { status: 'UNKNOWN', reason: 'URL non valido' };
    }
    const robots = await this.getRobots(url.origin);
    if (robots === 'DENY' || !isPathAllowed(robots.rules, url)) {
      return { status: 'UNKNOWN', reason: 'non consentito da robots.txt' };
    }

    // cortesia: almeno 2s (o il Crawl-delay del sito) tra richieste alla stessa origine
    const delay = Math.min(Math.max(MIN_DELAY_MS, robots.crawlDelayMs), 15000);
    const wait = (this.lastHit.get(url.origin) || 0) + delay - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastHit.set(url.origin, Date.now());

    let res: Response;
    try {
      res = await politeFetch(url.toString(), 'text/html,application/xhtml+xml');
    } catch (err) {
      return { status: 'UNKNOWN', reason: `errore di rete: ${err instanceof Error ? err.message : String(err)}` };
    }

    if (res.status === 404 || res.status === 410) return { status: 'GONE', reason: `HTTP ${res.status}` };
    if (!res.ok) return { status: 'UNKNOWN', reason: `HTTP ${res.status}` };

    const finalUrl = new URL(res.url || url.toString());
    // annuncio rimosso: molti siti reindirizzano alla home o all'elenco
    if (!samePath(url, finalUrl)) {
      return { status: 'GONE', reason: `reindirizzato a ${finalUrl.pathname}` };
    }

    const body = await res.text();
    if (isBotChallengePage(body)) return { status: 'UNKNOWN', reason: 'protezione anti-bot' };

    const contentType = res.headers.get('content-type') || 'text/html';
    const items = extractPropertiesFromBody(body, contentType, finalUrl);
    const note = lastExtractionNote || '';
    let contacts: ListingContact[] | undefined;
    try {
      contacts = items[0]?.contacts ?? extractListingContacts(body, finalUrl, htmlToText(body));
    } catch {
      contacts = undefined;
    }
    let documents: ListingDocument[] | undefined;
    if (AUCTION_HOST_RE.test(finalUrl.hostname)) {
      try {
        documents = items[0]?.documents ?? extractListingDocuments(body, finalUrl);
      } catch {
        documents = undefined;
      }
    }
    let images: string[] | undefined;
    try {
      images = items[0]?.images ?? extractListingImages(body, finalUrl);
    } catch {
      images = undefined;
    }
    // scritta "venduto" / "just sold" (o "affittato" per gli affitti) sulla scheda ancora online
    const labelStatus = statusFromLabels(items[0]?.extras?.labels);
    if (labelStatus === 'SOLD' || (labelStatus === 'RENTED' && items[0]?.contractType === 'AFFITTO')) {
      return { status: 'SOLD', reason: `scritta "${labelStatus === 'SOLD' ? 'venduto' : 'affittato'}" sulla scheda` };
    }
    if (items.length > 0) return { status: 'ACTIVE', reason: 'online', items, contacts, documents, images };

    if (/vendut/i.test(note)) return { status: 'SOLD', reason: 'segnato come venduto' };
    // pagina raggiungibile ma senza più i dati dell'immobile: non si deduce nulla
    return { status: 'UNKNOWN', reason: note || 'dati non estraibili', contacts, documents, images };
  }
}
