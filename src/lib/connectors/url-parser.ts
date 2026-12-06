import { extractListingContacts } from './contact-extract';
import { AUCTION_HOST_RE, extractListingDocuments } from './document-extract';
import { extractListingImages } from './image-extract';
import { extractListingDetails } from './details-extract';
import { extractListingExtras } from './listing-extras';
import { extractAuctionDetails } from './auction-extract';
import type { NormalizedPropertyInput } from './types';
import type { PropertyType } from '@prisma/client';
import crypto from 'crypto';
import {
  decodeEntities,
  detectGeo,
  detectPropertyType,
  extractListingFromHtml,
  htmlToText,
  isRentalUrlOrTitle,
} from './listing-extract';

/** Motivo per cui l'ultima pagina HTML non ha prodotto una scheda (diagnostica crawler). */
export let lastExtractionNote: string | undefined;

function stableId(prefix: string, value: string): string {
  return `${prefix}-${crypto.createHash('sha1').update(value).digest('hex').slice(0, 16)}`;
}

export const PRIVATE_HOST_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|\[::1\])/i;

export const ANTI_BOT_MARKERS = [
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

  return { items: extractPropertiesFromBody(body, contentType, parsed) };
}

export function extractPropertiesFromBody(
  body: string,
  contentType: string,
  parsed: URL
): NormalizedPropertyInput[] {
  const items: NormalizedPropertyInput[] = [];
  lastExtractionNote = undefined;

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
            externalId: String(it.id || it.externalId || stableId(parsed.hostname, `${parsed.toString()}#${i}`)),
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
      return items;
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
          // affitto riconosciuto da indirizzo o titolo: il prezzo è il canone mensile
          const ldRent = isRentalUrlOrTitle(`${String(node.url || parsed.pathname)} ${title}`) || /\/\s*mese|al mese/i.test(String(node.offers?.priceSpecification?.unitText || ''));
          if (title && offerPrice > 0 && floorSize > 0 && (!ldRent || offerPrice <= 50000)) {
            const geo = detectGeo(`${title} ${String(node.url || parsed.pathname)}`, desc);
            items.push({
              contractType: ldRent ? 'AFFITTO' : 'VENDITA',
              externalId: String(node.sku || node.url || stableId(parsed.hostname, `${parsed.toString()}#${items.length}`)),
              originalUrl: node.url || parsed.toString(),
              title,
              propertyType: detectPropertyType(title),
              price: offerPrice,
              surfaceSqm: floorSize,
              comune: geo.comune || 'Roma',
              quartiere: geo.quartiere || detectQuartiere(`${title} ${desc}`),
              isAddressVerified: false,
              description: desc,
              isDemoData: false,
              areaDetected: geo.inArea,
            });
          }
        }
      }
    } catch {
      // ignore invalid JSON-LD block
    }
  }

  // 3. Scheda HTML senza dati strutturati: estrazione euristica dal testo
  if (items.length === 0 && /<h1|og:title/i.test(body)) {
    const res = extractListingFromHtml(body, parsed);
    if (res.ok) {
      const l = res.listing;
      items.push({
        externalId: stableId('URL', parsed.toString()),
        originalUrl: parsed.toString(),
        title: l.title,
        propertyType: l.propertyType,
        price: l.price,
        surfaceSqm: l.surfaceSqm,
        rooms: l.rooms,
        bathrooms: l.bathrooms,
        comune: l.comune || 'Roma',
        quartiere: l.quartiere,
        isAddressVerified: false,
        description: l.description,
        isDemoData: false,
        areaDetected: l.inRomaProvince,
        contractType: l.contractType ?? 'VENDITA',
      });
    } else {
      lastExtractionNote = res.reason;
    }
  }

  // 4. OpenGraph / Meta fallback (solo se titolo+descrizione contengono prezzo e mq)
  if (items.length === 0) {
    const ogTitle = decodeEntities(
      body.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] || ''
    );
    const ogDesc = decodeEntities(
      body.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        body.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        ''
    );
    const combined = `${ogTitle} ${ogDesc}`;
    const price = extractPrice(combined);
    const surfaceSqm = extractSurface(combined);

    if (ogTitle.trim() && price && surfaceSqm && !isRentalUrlOrTitle(`${parsed.pathname} ${combined}`)) {
      const geo = detectGeo(`${ogTitle} ${decodeURIComponent(parsed.pathname)}`, ogDesc);
      items.push({
        externalId: stableId('URL', parsed.toString()),
        originalUrl: parsed.toString(),
        title: ogTitle.trim().slice(0, 140),
        propertyType: detectPropertyType(ogTitle),
        price,
        surfaceSqm,
        comune: geo.comune || 'Roma',
        quartiere: geo.quartiere,
        isAddressVerified: false,
        description: ogDesc.trim() || ogTitle.trim(),
        isDemoData: false,
        areaDetected: geo.inArea,
      });
    }
  }

  // scheda singola HTML: contatti reali di chi pubblica l'annuncio
  if (items.length === 1 && !contentType.includes('json') && /<html|<body|<h1/i.test(body)) {
    try {
      const contacts = extractListingContacts(body, parsed, htmlToText(body));
      if (contacts.length) items[0].contacts = contacts;
    } catch {
      // contatti non estraibili: l'annuncio resta valido
    }
    try {
      // caratteristiche (locali, camere, bagni, piano, classe energetica, dotazioni): solo i campi mancanti
      const d = extractListingDetails(body, items[0].title);
      const it = items[0] as unknown as Record<string, unknown>;
      for (const [k, v] of Object.entries(d)) if (v !== undefined && (it[k] === undefined || it[k] === null)) it[k] = v;
    } catch {
      // caratteristiche non estraibili
    }
    try {
      const images = extractListingImages(body, parsed);
      if (images.length) items[0].images = images;
    } catch {
      // foto non estraibili
    }
    try {
      // mq accessori, spese condominiali, servizi e scritte dell'annuncio ("in trattativa", "venduto"…)
      const extras = extractListingExtras(body);
      if (extras) items[0].extras = extras;
    } catch {
      // extra non estraibili
    }
    // Quimmo e Abilio (stesso gruppo) pubblicano sia aste sia vendite dirette: le aste hanno il titolo che comincia con "Asta"
    if (/(^|\.)(quimmo\.it|abilio\.com)$/i.test(parsed.hostname)) {
      const t = items[0].title.replace(/^\[ASTA\]\s*/i, '');
      items[0].title = /^asta\b/i.test(t) ? `[ASTA] ${t.replace(/^asta\s+/i, '')}` : t;
    }
    if (AUCTION_HOST_RE.test(parsed.hostname) || items[0].title.startsWith('[ASTA]')) {
      try {
        const documents = extractListingDocuments(body, parsed);
        if (documents.length) items[0].documents = documents;
      } catch {
        // documenti non estraibili
      }
      try {
        const auction = extractAuctionDetails(body);
        if (auction) {
          items[0].auction = auction;
          // stato, piano e vani dichiarati nella perizia completano le caratteristiche mancanti
          const it = items[0] as unknown as Record<string, unknown>;
          if (auction.condition && (it.condition === undefined || it.condition === 'BUONO')) it.condition = auction.condition;
        }
      } catch {
        // dettagli d'asta non estraibili
      }
    }
  }

  // BlinkS RE (Prelios): immobili da crediti deteriorati venduti da servicer e ReoCo. Solo le schede (/re/<id>), non gli elenchi.
  if (/(^|\.)blinksre\.prelios\.com$/i.test(parsed.hostname)) {
    if (!/^\/re\/\d+\/?$/.test(parsed.pathname)) return [];
    for (const it of items) {
      if (!/^\[(ASTA|PREASTA)\]/.test(it.title)) it.title = `[PREASTA] ${it.title}`;
      if (!/IMMOBILE DA CREDITO/.test(it.description)) {
        it.description = `IMMOBILE DA CREDITO (NPL/UTP): in vendita tramite BlinkS RE di Prelios, per conto di servicer o ReoCo; spesso trattabile a saldo e stralcio. ${it.description}`;
      }
    }
  }

  return items;
}
