import type { NormalizedPropertyInput } from './types';
import { gunzipSync } from 'zlib';
import { ANTI_BOT_MARKERS, PRIVATE_HOST_REGEX, extractPropertiesFromBody, lastExtractionNote } from './url-parser';
import { ROMA_PROVINCE_COMUNI, ROMA_ZONE } from './listing-extract';

/**
 * Web crawler conforme per siti di agenzie / costruttori che consentono l'accesso automatico.
 *
 * Regole:
 * - Solo domini presenti in SCRAPER_ALLOWED_DOMAINS (approvazione amministratore).
 * - Grandi portali (Immobiliare, Idealista, ...) esclusi: usare le API partner. Siti con termini d'uso
 *   restrittivi inclusi su decisione dell'amministratore generano un avviso.
 * - Rispetta robots.txt (Allow/Disallow, Crawl-delay) e applica un ritardo minimo tra le richieste.
 * - Si interrompe su HTTP 401/403/429/503 o su CAPTCHA/anti-bot: nessun aggiramento.
 * - Non scarica immagini né dati personali: estrae solo dati strutturati dell'immobile.
 */

export const CRAWLER_USER_AGENT =
  'vHouse-RealEstate-Intelligence/1.0 (+crawler conforme robots.txt)';

const BLOCKED_PORTAL_DOMAINS = [
  'immobiliare.it',
  'idealista.it',
  'idealista.com',
  'casa.it',
  'wikicasa.it',
  'subito.it',
  'trovacasa.it',
  'bakeca.it',
  // Protetto da challenge Cloudflare: nessun aggiramento
  'tempocasa.it',
];

/**
 * Domini i cui termini d'uso limitano l'estrazione automatica o l'uso professionale dei dati
 * (verificati il 30/11/2026). Non sono bloccati: l'amministratore ha scelto di includerli,
 * ma il risultato riporta un avviso.
 */
const TOS_RESTRICTED_DOMAINS: Record<string, string> = {
  'engelvoelkers.com':
    "I termini d'uso di Engel & Völkers vietano la lettura/estrazione automatizzata dei contenuti.",
  'quimmo.it':
    "I termini d'uso di Quimmo (Abilio) vietano la riproduzione anche parziale del sito senza autorizzazione scritta (verificati il 03/12/2026).",
  'astegiudiziarie.it':
    "Le condizioni generali di Astegiudiziarie.it consentono la consultazione solo per uso personale e vietano la connessione con bot o script per il prelievo massivo della documentazione (verificate il 05/12/2026).",
  'abilio.com':
    "I termini d'uso di Abilio (stesso gruppo di Quimmo) vietano la riproduzione anche parziale del sito senza autorizzazione scritta (verificati il 04/12/2026).",
  'immobildream.it':
    "Le condizioni d'uso di Immobildream vietano l'uso dei dati degli immobili per finalità professionali.",
};

// Sotto-sitemap che contengono schede immobile
const LISTING_SITEMAP_RE =
  /(propert|immobil|annunc|listing|classified|residenzial|commercial|constructionsite|cantier|rem_property|dynamic-properties|\/properties\/|(?<![a-z])(beni|lotti|aste)(?![a-z]))/i;
// Sotto-sitemap di tassonomie / contenuti editoriali
// (i token corti valgono solo come parole: "tag" sì in post_tag, no in "SchedeDettagliate")
const TAXONOMY_SITEMAP_RE =
  /((?<![a-z])(type|city|area|zona|tag|seo|state|event|users|faq|news|blog)(?![a-z])|feature|tipolog|citta|status|quartier|categor|agent|agenz|author|attachment|evidenza|etichetta|contratto|country|post-sitemap|page-sitemap|pages-sitemap|guide|landing|service|matterport|presentation|placename|booking|turistic|elementor|ricerch|search|corporate|lavoraconnoi)/i;

const LISTING_URL_HINTS =
  /(immobil|annunc|vendita|vendesi|propert|appartament|villa|villin|attico|bilocale|trilocale|quadrilocale|monolocale|cantiere|listing|expose|scheda|dettaglio|\/aste?\/|vendita-asta|avviso|\/case\/|\/casa\/)/i;

const NON_LISTING_URL_RE =
  /(\/(blog|news|notizie|guida|guide|magazine|articol|categor|category|tag|autore|author|faq|chi-siamo|contatt|lavora|servizi|valutazion|mutu|franchising|vicinanze|allegati|market-report|resources|press|agenzi[ae]?-immobiliar|agenzi[ae]?)\b|\/agenzia-immobiliare-|\/\d{4}\/\d{2}\/|\?(s|p|page)=)/i;

const RENTAL_URL_RE = /(affitt|locazion|\/rent\b|for-rent|\/affitto)/i;

// Varianti in lingua straniera della stessa scheda
const FOREIGN_LANG_URL_RE =
  /(\/(en|es|de|fr|ru|zh|pt|nl|ar|gb)(\/|$)|-(en|es|de|fr|ru|gb|us)\.html?$|[?&](lang|lingua)=(en|es|de|fr)|\/(for-sale|to-rent|venta|zu-verkaufen)-)/i;

const SKIP_URL_REGEX =
  /\.(jpe?g|png|gif|webp|svg|pdf|zip|mp4|css|js|ico|woff2?|xml|gz)(\?|$)|\/(wp-admin|wp-json|wp-content|feed|login|account|carrello|cart|privacy|cookie)(\/|$)/i;

const MIN_DELAY_MS = 2000;
const MAX_DELAY_MS = 15000;
const HARD_MAX_PAGES = 100;
const MAX_SUB_SITEMAPS = 6;

export interface CrawlOptions {
  maxPages?: number;
  /** 'terreni': priorità a schede e sitemap di terreni, lotti e aree edificabili */
  focus?: 'terreni';
  /** schede già in archivio e viste di recente: in fondo alla coda, così ogni giro trova prima gli annunci nuovi */
  recentlySeen?: Set<string>;
}

/** Chiave di confronto di un URL di scheda (senza protocollo, www, slash finale e frammento). */
export function urlKey(u: string): string {
  return u.replace(/^https?:\/\/(www\.)?/i, '').replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase();
}

const LAND_URL_RE = /terren|agricol|edificabil|appezzament|\blott[oi]\b/i;

export interface CrawlPageLog {
  url: string;
  status: number | null;
  itemsFound: number;
  note?: string;
}

export interface CrawlResult {
  blocked: boolean;
  reason?: string;
  warnings: string[];
  items: NormalizedPropertyInput[];
  pagesVisited: number;
  pagesDiscovered: number;
  crawlDelayMs: number;
  pages: CrawlPageLog[];
}

export function hostMatches(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/^www\./, '');
  const d = domain.toLowerCase().trim().replace(/^www\./, '');
  return h === d || h.endsWith(`.${d}`);
}

/**
 * Domini verificati il 04/12/2026 (robots.txt senza divieti, nessun anti-bot, schede pubbliche leggibili),
 * approvati in aggiunta a SCRAPER_ALLOWED_DOMAINS.
 */
export const VERIFIED_DOMAINS = [
  // aste giudiziarie e vendite da procedure
  'reteaste.it', 'abilio.com', 'astebook.it',
  // portali e reti di agenzie
  'case24.it', 'tecnorete.it', 'casadaprivato.it', 'toscano.it', 'gabetti.it', 'italy-sothebysrealty.com', 'homepanda.it',
  'dove.it', 'casavo.com', 'rexer.it', 'caasa.it',
  // immobili di proprietà di banche (REO)
  'proprieta.intesasanpaolo.com',
  // immobili da crediti deteriorati (servicer e ReoCo): BlinkS RE di Prelios
  'blinksre.prelios.com',
  // agenzie romane
  'stimacasa.it', 'qualityimmobiliare.it', 'dominvestonline.it', 'homeplacegroup.it', 'mondore.it',
];

export function getAllowedDomains(): string[] {
  const env = (process.env.SCRAPER_ALLOWED_DOMAINS || '')
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
  return [...new Set([...env, ...VERIFIED_DOMAINS])];
}

export interface RobotsRules {
  rules: { allow: boolean; path: string }[];
  crawlDelayMs: number;
  sitemaps: string[];
}

export function parseRobots(text: string): RobotsRules {
  const groups: { agents: string[]; lines: string[] }[] = [];
  const sitemaps: string[] = [];
  let current: { agents: string[]; lines: string[] } | null = null;
  let lastWasAgent = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (key === 'sitemap') {
      sitemaps.push(value);
      continue;
    }
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], lines: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      if (current) current.lines.push(`${key}:${value}`);
      lastWasAgent = false;
    }
  }

  // Gruppo specifico per il nostro UA, altrimenti '*'
  const ours =
    groups.find((g) => g.agents.some((a) => a !== '*' && 'vhouse-realestate-intelligence'.includes(a))) ||
    groups.find((g) => g.agents.includes('*'));

  const rules: RobotsRules['rules'] = [];
  let crawlDelayMs = 0;
  for (const l of ours?.lines || []) {
    const [key, ...rest] = l.split(':');
    const value = rest.join(':').trim();
    if (key === 'disallow' && value) rules.push({ allow: false, path: value });
    else if (key === 'allow' && value) rules.push({ allow: true, path: value });
    else if (key === 'crawl-delay') {
      const secs = Number(value);
      if (Number.isFinite(secs) && secs > 0) crawlDelayMs = secs * 1000;
    }
  }
  return { rules, crawlDelayMs, sitemaps };
}

function robotsPatternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(
    '^' + body.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (anchored ? '$' : '')
  );
  return regex.test(path);
}

export function isPathAllowed(rules: RobotsRules['rules'], url: URL): boolean {
  const path = url.pathname + url.search;
  let best: { allow: boolean; path: string } | null = null;
  for (const r of rules) {
    if (robotsPatternMatches(r.path, path)) {
      if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) {
        best = r;
      }
    }
  }
  return best ? best.allow : true;
}

// Pagine di challenge vere e proprie (Cloudflare, DataDome...): stop immediato.
const CHALLENGE_MARKERS = [
  'cf-challenge',
  'datadome',
  'verify you are human',
  'attention required! | cloudflare',
  '<title>just a moment...</title>',
];

/**
 * Un widget reCAPTCHA in un modulo contatti non è un blocco: lo consideriamo tale solo se la
 * pagina è una challenge esplicita oppure è quasi vuota tranne il CAPTCHA.
 */
export function isBotChallengePage(body: string): boolean {
  const lower = body.toLowerCase();
  if (CHALLENGE_MARKERS.some((m) => lower.includes(m))) return true;
  const hasWidget = ANTI_BOT_MARKERS.some((m) => lower.includes(m));
  if (!hasWidget) return false;
  const visibleText = lower
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  return visibleText.length < 1500;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function politeFetch(url: string, accept: string, timeoutMs = 15000) {
  return fetch(url, {
    headers: { 'User-Agent': CRAWLER_USER_AGENT, Accept: accept },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow',
  });
}

/** Legge una sitemap, anche compressa (.xml.gz). */
async function fetchSitemap(url: string): Promise<string[] | null> {
  // sitemap grandi (decine di migliaia di URL): timeout più lungo
  const r = await politeFetch(url, 'application/xml, text/xml, application/gzip', 45000);
  if (!r.ok) return null;
  let buf = Buffer.from(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  const xml = buf.toString('utf8');
  return Array.from(xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\s\]]+)\s*(?:\]\]>)?\s*<\/loc>/gi)).map((m) =>
    m[1].replace(/&amp;/g, '&')
  );
}

export function isSitemapUrl(u: string): boolean {
  try {
    return /\.xml(\.gz)?(\?|$)/i.test(u) || /\/sitemaps?\//i.test(u) || /sitemap/i.test(new URL(u).pathname);
  } catch {
    return false;
  }
}

export function rankSubSitemaps(subs: string[], focus?: CrawlOptions['focus']): string[] {
  const score = (u: string) =>
    (LISTING_SITEMAP_RE.test(u) ? 2 : 0) - (TAXONOMY_SITEMAP_RE.test(u) ? 3 : 0) + (focus === 'terreni' && LAND_URL_RE.test(u) ? 5 : 0);
  return subs
    .map((u) => ({ u, s: score(u) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.u);
}

function extractLinks(html: string, base: URL, sameSite: (host: string) => boolean): string[] {
  const out = new Set<string>();
  // link nei dati strutturati (es. JSON-LD ItemList delle pagine di ricerca)
  const ldUrls = Array.from(html.matchAll(/"(?:url|@id|item)"\s*:\s*"(https?:\\?\/\\?\/[^"#]+)/g)).map((m) => [
    '',
    m[1].replace(/\\\//g, '/'),
  ]);
  // percorsi relativi nei dati JSON delle app (es. Next.js: "/it/it/exposes/<id>")
  const jsonPaths = Array.from(html.matchAll(/"(\/[a-z0-9][^"\s<>{}]{4,200})"/gi))
    .map((m) => m[1].replace(/\\\//g, '/'))
    .filter((p) => LISTING_URL_HINTS.test(p) && !SKIP_URL_REGEX.test(p))
    .map((p) => ['', p]);
  for (const m of [...html.matchAll(/<a\s[^>]*href=["']([^"'#]+)["']/gi), ...ldUrls, ...jsonPaths]) {
    try {
      const u = new URL(m[1].replace(/&amp;/g, '&'), base);
      if ((u.host === base.host || sameSite(u.hostname)) && ['http:', 'https:'].includes(u.protocol)) {
        u.hash = '';
        out.add(u.toString());
      }
    } catch {
      // ignore
    }
  }
  return Array.from(out);
}

function normalizeSlug(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '-')
    .replace(/\s+/g, '-');
}
const PROVINCE_SLUG_RES = ROMA_PROVINCE_COMUNI.map(
  (c) => new RegExp(`(^|[/_.-])${normalizeSlug(c)}([/_.-]|$)`)
);

function isRomaAreaUrl(u: string): boolean {
  let path: string;
  try {
    path = normalizeSlug(decodeURIComponent(new URL(u).pathname));
  } catch {
    return false;
  }
  // "via-roma", "piazza-roma": nomi di strada in altri comuni
  path = path.replace(/(via|viale|piazza|piazzale|corso|largo|vicolo)-(roma|[a-z]+-roma)\b/g, '$1-x');
  return PROVINCE_SLUG_RES.some((re) => re.test(path));
}

const ROMA_ZONE_SLUG_RES = ROMA_ZONE.filter((z) => z.length > 4).map(
  (z) => new RegExp(`(^|[/_.-])${normalizeSlug(z)}([/_.-]|$)`)
);

/** Roma città (es. /roma/roma/, /comune-roma/, o una zona nota): priorità rispetto ai piccoli comuni. */
function isRomaCityUrl(u: string): boolean {
  let path: string;
  try {
    path = normalizeSlug(decodeURIComponent(new URL(u).pathname));
  } catch {
    return false;
  }
  return /(^|[/_-])roma[/_-](.*[/_-])?roma([/_.-]|$)|comune-roma([/_.-]|$)/.test(path) || ROMA_ZONE_SLUG_RES.some((re) => re.test(path));
}

/** Punteggio di un URL candidato: più alto = visitato prima. null = da scartare. */
export function scoreUrl(u: string, fromListingSitemap: boolean): number | null {
  let url: URL;
  try {
    url = new URL(u);
  } catch {
    return null;
  }
  const path = url.pathname + url.search;
  if (SKIP_URL_REGEX.test(path) || FOREIGN_LANG_URL_RE.test(path)) return null;
  let s = 0;
  // affitti: si leggono anche loro, ma dopo le vendite (le pagine per sito sono limitate)
  if (RENTAL_URL_RE.test(path)) s -= 3;
  if (fromListingSitemap) s += 4;
  if (LISTING_URL_HINTS.test(path)) s += 2;
  if (NON_LISTING_URL_RE.test(path)) s -= 6;
  // schede singole: slug lungo o ID numerico
  const segments = url.pathname.split('/').filter(Boolean);
  const last = segments[segments.length - 1] || '';
  if (/\d{2,}/.test(last) || (last.match(/-/g) || []).length >= 2) s += 2;
  if (segments.length <= 1 && !/\d/.test(last)) s -= 2;
  // pagine di categoria/paginazione (es. /vendita-case-roma/, ?pag=2)
  if (/^(vendita|case|appartamenti|ville|immobili|annunci|nuove-costruzioni)(-[a-z]+){0,3}$/.test(last) && !/\d/.test(last)) s -= 5;
  if (/[?&](pag|page|paged|pagina|p)=\d+|\/page\/\d+/.test(path)) s -= 6;
  if (isRomaAreaUrl(u)) s += 3;
  if (isRomaCityUrl(u)) s += 2;
  return s;
}

export async function crawlAuthorizedSite(rawUrl: string, options: CrawlOptions = {}): Promise<CrawlResult> {
  const maxPages = Math.min(Math.max(options.maxPages ?? 25, 1), HARD_MAX_PAGES);
  const warnings: string[] = [];
  const empty = (reason: string): CrawlResult => ({
    blocked: true,
    reason,
    warnings,
    items: [],
    pagesVisited: 0,
    pagesDiscovered: 0,
    crawlDelayMs: 0,
    pages: [],
  });

  let seed: URL;
  try {
    seed = new URL(rawUrl);
  } catch {
    return empty('URL non valido.');
  }
  if (!['http:', 'https:'].includes(seed.protocol) || PRIVATE_HOST_REGEX.test(seed.hostname)) {
    return empty('Protocollo o host non consentito.');
  }

  if (BLOCKED_PORTAL_DOMAINS.some((d) => hostMatches(seed.hostname, d))) {
    return empty(
      `${seed.hostname} è un portale che vieta l'estrazione automatica o è protetto da sistemi anti-bot. Usa l'integrazione tramite API/feed partner (vedi Monitoraggio Fonti).`
    );
  }

  const allowed = getAllowedDomains();
  const siteDomain = allowed.find((d) => hostMatches(seed.hostname, d));
  if (!siteDomain) {
    return empty(
      `Il dominio ${seed.hostname} non è approvato. Un amministratore deve aggiungerlo a SCRAPER_ALLOWED_DOMAINS nel file .env.`
    );
  }

  for (const [d, msg] of Object.entries(TOS_RESTRICTED_DOMAINS)) {
    if (hostMatches(seed.hostname, d)) warnings.push(`Attenzione: ${msg} Inclusione decisa dall'amministratore.`);
  }

  // Sottodomini dello stesso sito approvato (es. agenzie.remax.it): ognuno con il proprio robots.txt
  const sameSite = (host: string) => hostMatches(host, siteDomain);

  // robots.txt (cache per origine)
  const robotsCache = new Map<string, RobotsRules | 'DENY'>();
  const getRobots = async (origin: string): Promise<RobotsRules | 'DENY'> => {
    const cached = robotsCache.get(origin);
    if (cached) return cached;
    let rules: RobotsRules | 'DENY' = { rules: [], crawlDelayMs: 0, sitemaps: [] };
    try {
      const r = await politeFetch(`${origin}/robots.txt`, 'text/plain');
      if (r.status === 401 || r.status === 403) rules = 'DENY';
      else if (r.ok) rules = parseRobots(await r.text());
    } catch {
      // robots.txt assente/irraggiungibile: regole di default
    }
    robotsCache.set(origin, rules);
    return rules;
  };

  const seedRobots = await getRobots(seed.origin);
  if (seedRobots === 'DENY') {
    return empty('robots.txt ha restituito HTTP 401/403: accesso automatico non consentito.');
  }
  const robots = seedRobots;

  let crawlDelayMs = Math.min(Math.max(robots.crawlDelayMs, MIN_DELAY_MS), MAX_DELAY_MS);

  if (!isPathAllowed(robots.rules, seed)) {
    return empty('La pagina di partenza è bloccata da robots.txt.');
  }

  // Siti multi-paese/lingua (es. /it/it/...): si resta nel percorso della pagina di partenza
  const localePrefix = seed.pathname.match(/^\/[a-z]{2}(?:\/[a-z]{2})?(?=\/|$)/)?.[0];

  // Coda con priorità
  const queue: { url: string; score: number }[] = [];
  const seen = new Set<string>();
  const listPagePaths: string[] = [];
  const enqueue = (u: string, fromListingSitemap: boolean, bonus = 0) => {
    let url: URL;
    try {
      url = new URL(u);
    } catch {
      return;
    }
    url.hash = '';
    const key = url.toString();
    if (seen.has(key)) {
      // già in coda (es. dalla sitemap): se ora vale di più, si alza la priorità
      if (bonus > 0) {
        const queued = queue.find((q) => q.url === key);
        const s = scoreUrl(key, fromListingSitemap);
        if (queued && s !== null && s + bonus > queued.score) queued.score = s + bonus;
      }
      return;
    }
    if (url.host === seed.host) {
      if (!isPathAllowed(robots.rules, url)) return;
      if (localePrefix && !url.pathname.startsWith(localePrefix)) return;
    } else if (!sameSite(url.hostname)) {
      return; // i sottodomini vengono verificati sul loro robots.txt prima della visita
    }
    const s = scoreUrl(key, fromListingSitemap);
    if (s === null) return;
    seen.add(key);
    // modalità terreni: le schede di terreni passano davanti a tutto il resto
    const focusBonus = options.focus === 'terreni' ? (LAND_URL_RE.test(key) ? 12 : -3) : 0;
    const seenPenalty = options.recentlySeen?.has(urlKey(key)) ? -8 : 0;
    queue.push({ url: key, score: s + bonus + focusBonus + seenPenalty });
  };

  // 1) Sitemap: si scelgono le sotto-sitemap degli annunci
  let candidateSitemaps = robots.sitemaps;
  if (localePrefix) {
    const country = localePrefix.split('/')[1];
    const local = candidateSitemaps.filter((s) => s.includes(`/${country}/`));
    candidateSitemaps = local.length ? local : [`${seed.origin}/${country}/sitemap.xml`];
  }
  const rootSitemaps = candidateSitemaps.length ? candidateSitemaps.slice(0, 4) : [`${seed.origin}/sitemap.xml`];
  let subFetched = 0;
  for (const sm of rootSitemaps) {
    try {
      await sleep(crawlDelayMs);
      const locs = await fetchSitemap(sm);
      if (!locs) continue;
      const subs = locs.filter(isSitemapUrl);
      const pageLocs = locs.filter((l) => !isSitemapUrl(l));
      const rootIsListing = LISTING_SITEMAP_RE.test(sm) && !TAXONOMY_SITEMAP_RE.test(sm);
      for (const p of pageLocs) enqueue(p, rootIsListing);

      for (const sub of rankSubSitemaps(subs, options.focus)) {
        if (subFetched >= (options.focus ? MAX_SUB_SITEMAPS * 2 : MAX_SUB_SITEMAPS)) break;
        await sleep(crawlDelayMs);
        subFetched++;
        const subLocs = await fetchSitemap(sub).catch(() => null);
        for (const p of subLocs || []) if (!isSitemapUrl(p)) enqueue(p, true);
      }
    } catch {
      // sitemap non disponibile
    }
  }

  // 2) La pagina di partenza viene visitata per prima
  const seedKey = seed.toString();
  // partenza da una pagina di ricerca specifica (non la home): le sue schede e le sue pagine successive
  // passano davanti alla sitemap, così si importa proprio quella ricerca
  const pageBase = (u: URL) => u.pathname.replace(/\/page\/\d+\/?$/, '/').replace(/\/$/, '');
  const seedIsSearch = pageBase(seed) !== '' || seed.search.length > 1;
  const isSeedListing = (u: URL) =>
    seedIsSearch && u.host === seed.host && pageBase(u) === pageBase(seed) && [...seed.searchParams.keys()].every((k) => u.searchParams.has(k));
  const existing = queue.find((q) => q.url === seedKey);
  if (existing) existing.score = 1000;
  else {
    seen.add(seedKey);
    queue.push({ url: seedKey, score: 1000 });
  }

  const items: NormalizedPropertyInput[] = [];
  const itemKeys = new Set<string>();
  const pages: CrawlPageLog[] = [];
  let stopReason: string | undefined;
  let outOfArea = 0;

  while (queue.length && pages.length < maxPages) {
    queue.sort((a, b) => b.score - a.score);
    const { url } = queue.shift()!;

    // Sottodominio: verifica il suo robots.txt prima della visita
    const target = new URL(url);
    if (target.host !== seed.host) {
      const subRobots = await getRobots(target.origin);
      if (subRobots === 'DENY' || !isPathAllowed(subRobots.rules, target)) continue;
      crawlDelayMs = Math.min(Math.max(crawlDelayMs, subRobots.crawlDelayMs), MAX_DELAY_MS);
    }

    if (pages.length > 0) await sleep(crawlDelayMs);

    let res: Response;
    try {
      res = await politeFetch(url, 'text/html, application/json;q=0.9');
    } catch (e) {
      pages.push({ url, status: null, itemsFound: 0, note: e instanceof Error ? e.message : 'errore rete' });
      continue;
    }

    if ([401, 403, 429, 503].includes(res.status)) {
      pages.push({ url, status: res.status, itemsFound: 0, note: 'accesso limitato' });
      stopReason = `Il sito ha risposto HTTP ${res.status}: crawling interrotto (nessun aggiramento delle protezioni).`;
      break;
    }
    if (!res.ok) {
      pages.push({ url, status: res.status, itemsFound: 0 });
      continue;
    }

    const contentType = res.headers.get('content-type') || '';
    const body = await res.text();
    if (isBotChallengePage(body)) {
      pages.push({ url, status: res.status, itemsFound: 0, note: 'anti-bot/CAPTCHA' });
      stopReason = 'Rilevato CAPTCHA o protezione anti-bot: crawling interrotto.';
      break;
    }
    if (/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(body)) {
      pages.push({ url, status: res.status, itemsFound: 0, note: 'meta noindex' });
      continue;
    }

    const pageUrl = new URL(res.url || url);
    const found = extractPropertiesFromBody(body, contentType, pageUrl);
    let added = 0;
    let note = found.length === 0 ? lastExtractionNote : undefined;
    for (const it of found) {
      if (it.areaDetected === false) {
        outOfArea++;
        note = `fuori dalle aree coperte: ${it.title.slice(0, 50)}`;
        continue;
      }
      if (itemKeys.has(it.externalId)) continue;
      itemKeys.add(it.externalId);
      // foto: solo link alle immagini originali, mostrate con rimando all'annuncio
      items.push({ ...it, originalUrl: it.originalUrl || pageUrl.toString() });
      added++;
    }
    pages.push({ url, status: res.status, itemsFound: added, note });

    if (contentType.includes('html')) {
      // i link di una pagina elenco sono probabilmente schede: priorità più alta
      const lastSeg = pageUrl.pathname.split('/').filter(Boolean).pop() || '';
      const fromListPage =
        found.length === 0 &&
        (/^pagina elenco/.test(note || '') || (note === 'prezzo non trovato' && !/\d{3,}/.test(lastSeg)));
      if (fromListPage) listPagePaths.push(pageUrl.pathname.replace(/\/$/, ''));
      const onSeedListing = isSeedListing(pageUrl);
      for (const l of extractLinks(body, pageUrl, sameSite)) {
        if (onSeedListing && isSeedListing(new URL(l))) {
          enqueue(l, false, 14); // pagina successiva della stessa ricerca
          continue;
        }
        if (!LISTING_URL_HINTS.test(l) && !onSeedListing) continue;
        // bonus solo ai link con aspetto di scheda (ID numerico/uuid o slug lungo), non ad altri elenchi
        const linkLast = new URL(l).pathname.split('/').filter(Boolean).pop() || '';
        const looksLikeDetail = /\d{3,}/.test(linkLast) || (linkLast.match(/-/g) || []).length >= 3;
        let bonus = fromListPage && looksLikeDetail ? 5 : 0;
        if (onSeedListing && looksLikeDetail) bonus = 15;
        // sotto-elenchi (es. /roma/municipio-roma-i sotto /roma): niente bonus, priorità più bassa
        const lPath = new URL(l).pathname.replace(/\/$/, '');
        if (listPagePaths.some((p) => lPath.startsWith(`${p}/`) || lPath.startsWith(`${p}?`))) bonus = -4;
        enqueue(l, false, bonus);
      }
    }
  }

  if (outOfArea > 0) warnings.push(`${outOfArea} immobili scartati perché fuori dalle aree coperte (Lazio e regioni aperte).`);

  return {
    blocked: Boolean(stopReason) && items.length === 0,
    reason: stopReason,
    warnings,
    items,
    pagesVisited: pages.length,
    pagesDiscovered: seen.size,
    crawlDelayMs,
    pages,
  };
}
