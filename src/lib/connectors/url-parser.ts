import type { NormalizedPropertyInput } from './types';
import type { PropertyType } from '@prisma/client';

const PRIVATE_HOST_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|\[::1\])/i;

const ANTI_BOT_MARKERS = [
  'cf-turnstile',
  'cf-challenge',
  'g-recaptcha',
  'h-captcha',
  'datadome',
  'verify you are human',
  'attention required! | cloudflare',
];

const ROME_QUARTIERI = [
  'Centro Storico',
  'Prati',
  'Parioli',
  'Trieste',
  'Salario',
  'Flaminio',
  'Monteverde',
  'Trastevere',
  'EUR',
  'Garbatella',
  'Ostiense',
  'San Giovanni',
  'Appio Latino',
  'Tuscolano',
  'Pigneto',
  'San Lorenzo',
  'Tiburtina',
  'Montesacro',
  'Talenti',
  'Fleming',
  'Cassia',
  'Balduina',
  'Aurelio',
  'Boccea',
  'Laurentina',
  'Cinecittà',
  'Tor Bella Monaca',
  'Ostia',
  'Acilia',
  'Frascati',
  'Fiumicino',
];

function detectQuartiere(text: string): string | undefined {
  const lower = text.toLowerCase();
  return ROME_QUARTIERI.find((q) => lower.includes(q.toLowerCase()));
}

function extractPrice(text: string): number | null {
  const match = text.replace(/\./g, '').match(/(?:€|eur)\s*(\d{5,7})|(\d{5,7})\s*(?:€|eur)/i);
  if (match) {
    const val = Number(match[1] || match[2]);
    if (val >= 20000 && val <= 20000000) return val;
  }
  return null;
}

function extractSurface(text: string): number | null {
  const match = text.match(/(\d{2,4})\s*(?:mq|m²|m2)/i);
  if (match) {
    const val = Number(match[1]);
    if (val >= 15 && val <= 5000) return val;
  }
  return null;
}

async function isAllowedByRobots(targetUrl: URL): Promise<boolean> {
  try {
    const robotsUrl = `${targetUrl.origin}/robots.txt`;
    const res = await fetch(robotsUrl, {
      headers: { 'User-Agent': 'vHouse-RealEstate-Intelligence/1.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return true;
    const text = await res.text();
    const lines = text.split(/\r?\n/);
    let inStarBlock = false;
    for (const raw of lines) {
      const line = raw.split('#')[0].trim();
      if (!line) continue;
      if (/^user-agent:\s*\*/i.test(line)) {
        inStarBlock = true;
      } else if (/^user-agent:/i.test(line)) {
        inStarBlock = false;
      } else if (inStarBlock && /^disallow:\s*(.+)/i.test(line)) {
        const disallowed = line.replace(/^disallow:\s*/i, '').trim();
        if (disallowed === '/' || (disallowed && targetUrl.pathname.startsWith(disallowed))) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return true;
  }
}

export interface UrlParseResult {
  blocked?: boolean;
  reason?: string;
  items: NormalizedPropertyInput[];
}

export async function parseAuthorizedUrl(rawUrl: string): Promise<UrlParseResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { blocked: true, reason: 'URL non valido.', items: [] };
  }

  if (!['http:', 'https:'].includes(parsed.protocol) || PRIVATE_HOST_REGEX.test(parsed.hostname)) {
    return { blocked: true, reason: 'Protocollo o host non consentito.', items: [] };
  }

  const robotsOk = await isAllowedByRobots(parsed);
  if (!robotsOk) {
    return {
      blocked: true,
      reason: 'Accesso non consentito da robots.txt del sito di destinazione.',
      items: [],
    };
  }

  const res = await fetch(parsed.toString(), {
    headers: {
      'User-Agent': 'vHouse-RealEstate-Intelligence/1.0 (+authorized-feed-reader)',
      Accept: 'application/json, application/xml, text/xml, text/html;q=0.9',
    },
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 401 || res.status === 403 || res.status === 429 || res.status === 503) {
    return {
      blocked: true,
      reason: `Il sito ha restituito HTTP ${res.status} (accesso limitato o protetto). Non è consentito aggirare protezioni.`,
      items: [],
    };
  }

  if (!res.ok) {
    return {
      blocked: true,
      reason: `Errore HTTP ${res.status} durante la lettura dell'URL.`,
      items: [],
    };
  }

  const contentType = res.headers.get('content-type') || '';
  const body = await res.text();
  const bodyLower = body.toLowerCase();

  if (ANTI_BOT_MARKERS.some((m) => bodyLower.includes(m))) {
    return {
      blocked: true,
      reason: 'Rilevata protezione anti-bot o CAPTCHA sulla pagina. Acquisizione interrotta.',
      items: [],
    };
  }

  const items: NormalizedPropertyInput[] = [];

  // 1. JSON feed
  if (contentType.includes('application/json') || body.trim().startsWith('{') || body.trim().startsWith('[')) {
    try {
      const json = JSON.parse(body);
      const arr = Array.isArray(json) ? json : json.items || json.properties || json.listings || [];
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        const price = Number(it.price || it.prezzo || 0);
        const surfaceSqm = Number(it.surfaceSqm || it.superficie || it.mq || 0);
        const title = String(it.title || it.titolo || '').trim();
        if (title && price > 0 && surfaceSqm > 0) {
          items.push({
            externalId: String(it.id || it.externalId || `${parsed.hostname}-${i}-${Date.now()}`),
            originalUrl: it.url || it.originalUrl || parsed.toString(),
            title,
            propertyType: (String(it.propertyType || 'APPARTAMENTO').toUpperCase() as PropertyType) || 'APPARTAMENTO',
            price,
            surfaceSqm,
            comune: it.comune || 'Roma',
            quartiere: it.quartiere || detectQuartiere(`${title} ${it.description || ''}`),
            isAddressVerified: Boolean(it.quartiere),
            description: String(it.description || it.descrizione || title),
            isDemoData: false,
          });
        }
      }
      return { items };
    } catch {
      // fall through
    }
  }

  // 2. HTML JSON-LD (Schema.org)
  const ldMatches = body.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of ldMatches) {
    try {
      const data = JSON.parse(m[1].trim());
      const nodes = Array.isArray(data) ? data : data['@graph'] ? data['@graph'] : [data];
      for (const node of nodes) {
        const typeStr = String(node['@type'] || '');
        if (/RealEstateListing|Apartment|House|SingleFamilyResidence|Residence|Product|Offer/i.test(typeStr)) {
          const title = String(node.name || node.headline || '').trim();
          const desc = String(node.description || title);
          const offerPrice = Number(node.offers?.price || node.price || extractPrice(`${title} ${desc}`) || 0);
          const floorSize = Number(node.floorSize?.value || extractSurface(`${title} ${desc}`) || 0);
          if (title && offerPrice > 0 && floorSize > 0) {
            items.push({
              externalId: String(node.sku || node.url || `${parsed.hostname}-${items.length}-${Date.now()}`),
              originalUrl: node.url || parsed.toString(),
              title,
              propertyType: 'APPARTAMENTO',
              price: offerPrice,
              surfaceSqm: floorSize,
              comune: 'Roma',
              quartiere: detectQuartiere(`${title} ${desc}`),
              isAddressVerified: false,
              description: desc,
              isDemoData: false,
            });
          }
        }
      }
    } catch {
      // ignore invalid JSON-LD block
    }
  }

  // 3. OpenGraph / Meta fallback for a single authorized listing page
  if (items.length === 0) {
    const ogTitle =
      body.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      body.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ||
      '';
    const ogDesc =
      body.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      body.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      '';

    const combined = `${ogTitle} ${ogDesc}`;
    const price = extractPrice(combined) || extractPrice(body.slice(0, 15000));
    const surfaceSqm = extractSurface(combined) || extractSurface(body.slice(0, 15000));

    if (ogTitle.trim() && price && surfaceSqm) {
      items.push({
        externalId: `URL-${Buffer.from(parsed.toString()).toString('base64').slice(0, 20)}`,
        originalUrl: parsed.toString(),
        title: ogTitle.trim().slice(0, 140),
        propertyType: 'APPARTAMENTO',
        price,
        surfaceSqm,
        comune: 'Roma',
        quartiere: detectQuartiere(combined),
        isAddressVerified: false,
        description: ogDesc.trim() || ogTitle.trim(),
        isDemoData: false,
      });
    }
  }

  return { items };
}
