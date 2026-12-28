import { cleanAdvertiserName } from './advertiser-name';
import crypto from 'node:crypto';
import type { PropertyCondition } from '@prisma/client';
import type { NormalizedPropertyInput } from './types';
import { cleanText, detectGeo, detectPropertyType } from './listing-extract';

/**
 * Righe di un elenco di annunci (es. export BetterPlace "Privati": Titolo, Bagni, Stanze, Portale,
 * Prezzo, Superficie, Conservazione, Nome/Telefono inserzionista, Altri numeri, Pubblicato, URL)
 * convertite negli immobili dell'importer.
 */
export interface ListingRow {
  title?: string;
  bathrooms?: string | number;
  rooms?: string | number;
  portal?: string;
  price?: string | number;
  surface?: string | number;
  condition?: string;
  advertiserName?: string;
  /** "Privato" / "Professionale" (agenzia); se manca l'elenco è di privati */
  advertiserType?: string;
  phone?: string;
  otherPhones?: string;
  publishedAt?: string;
  url?: string;
  /** data di ritiro dal portale (elenchi dei ritirati) */
  withdrawnAt?: string;
  /** codice dell'annuncio sul portale (dai link dell'elenco) */
  portalId?: string;
  /** foto di copertina (pagina dei risultati del portale salvata in Excel) */
  image?: string;
  // scheda completa dell'annuncio (dataset di uno scraper, es. Apify immobiliare-scraper, esportato dall'utente)
  /** tutte le foto, un link per riga */
  images?: string;
  description?: string;
  bedrooms?: string | number;
  latitude?: string | number;
  longitude?: string | number;
  /** posizione approssimata dal portale: si usa la zona, non il punto */
  approximate?: string;
  address?: string;
  floor?: string;
  energyClass?: string;
  /** dotazioni separate da virgola: elevator, balcony, terrace, garden, garage, parking */
  features?: string;
  /** zona del portale (es. "Olgiata", "La Storta") */
  zone?: string;
  /** "affitto" / "vendita" dichiarato nella scheda */
  contract?: string;
}

/** Foto della scheda completa: link https validi, senza doppioni, al massimo 60. */
export function rowImages(row: ListingRow): string[] {
  const list = String(row.images || '')
    .split(/\s+/)
    .map((u) => safeImageUrl(u))
    .filter((u): u is string => Boolean(u));
  return [...new Set(list)].slice(0, 60);
}

/** Link di una foto utilizzabile: https, non un link BetterPlace (contiene un accesso personale). */
export function safeImageUrl(raw?: string): string | undefined {
  const u = String(raw || '').trim();
  if (!/^https:\/\/[^\s"'<>]{8,500}$/i.test(u) || /betterplace/i.test(u)) return undefined;
  try {
    new URL(u);
    return u;
  } catch {
    return undefined;
  }
}

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

function condition(raw?: string): PropertyCondition | undefined {
  const s = (raw || '').toLowerCase();
  if (!s) return undefined;
  if (/nuov|costruzion/.test(s)) return 'NUOVA_COSTRUZIONE';
  if (/da ristrutturar|da rimodernar/.test(s)) return 'DA_RISTRUTTURARE';
  if (/ristrutturat/.test(s)) return 'RISTRUTTURATO';
  if (/ottim/.test(s)) return 'OTTIMO';
  if (/buon/.test(s)) return 'BUONO';
  if (/abitabil|discret/.test(s)) return 'ABITABILE';
  return undefined;
}

function parseDate(raw?: string): Date | undefined {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw || ''));
  if (iso) {
    const d = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 9));
    return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86400000 ? undefined : d;
  }
  const m = String(raw || '').match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (!m) return undefined;
  const y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
  const d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1]), 9));
  return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86400000 ? undefined : d;
}

/** Telefono in formato +39…, oppure undefined. */
function phone(raw?: string): string | undefined {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (!d) return undefined;
  if (d.startsWith('00')) d = `+${d.slice(2)}`;
  if (!d.startsWith('+')) d = `+39${d}`;
  return d.replace(/\D/g, '').length >= 8 ? d : undefined;
}

/** "Appartamento in vendita in Via Monte Urano" → "Via Monte Urano". */
function addressFromTitle(title: string): string | undefined {
  const m = title.match(/\bin\s+((?:via|viale|piazza|piazzale|largo|vicolo|corso|lungotevere|circonvallazione|borgo|salita|strada|località|loc\.)\s[^,]+)/i);
  return m ? m[1].trim().slice(0, 120) : undefined;
}

export function rowToProperty(row: ListingRow, contract: 'VENDITA' | 'AFFITTO'): { item?: NormalizedPropertyInput; skip?: string } {
  const title = cleanText(String(row.title || ''));
  const price = num(String(row.price ?? '').replace(/\/\s*mese.*$/i, ''));
  // superficie dal titolo quando manca la colonna ("Villa unifamiliare, ottimo stato, 210 m², Olgiata")
  const surface = num(row.surface) ?? num(/(\d{2,4})\s*(?:m²|mq|m2)(?![a-z0-9])/i.exec(String(row.title || ''))?.[1]);
  if (!title) return { skip: 'titolo mancante' };
  if (!price) return { skip: 'prezzo mancante' };
  if (!surface) return { skip: 'superficie mancante' };

  const t = title.toLowerCase();
  const declared = String(row.contract || '').toLowerCase();
  const contractType = /affitt/.test(declared) ? 'AFFITTO' : /vendit/.test(declared) ? 'VENDITA' : /\bin affitto\b|\baffitt/.test(t) ? 'AFFITTO' : /\bin vendita\b/.test(t) ? 'VENDITA' : contract;
  const geo = detectGeo(`${title} ${row.zone || ''}`.trim(), '');
  const mainPhone = phone(row.phone);
  const others = String(row.otherPhones || '').trim();
  const portal = String(row.portal || '').trim().toLowerCase() || undefined;
  const url = String(row.url || '').trim() || undefined;
  const withdrawnAt = parseDate(row.withdrawnAt);
  const portalId = String(row.portalId || '').replace(/\D/g, '') || undefined;
  const key = url || `${title}|${price}|${surface}|${mainPhone || ''}`;
  // gli elenchi dei ritirati non dicono chi pubblicava: agenzia (valore predefinito), non "privato"
  const gallery = rowImages(row);
  const image = gallery[0] ?? safeImageUrl(row.image);
  const fullDescription = cleanText(String(row.description || ''));
  const lat = num(row.latitude);
  const lon = num(row.longitude);
  const exact = lat && lon && !/^(1|true|si|sì)$/i.test(String(row.approximate || '').trim()) && lat > 35 && lat < 48 && lon > 6 && lon < 19;
  const feats = String(row.features || '').toLowerCase();
  // pagina dei risultati di un portale (ha la foto, non dice chi pubblica): quasi sempre agenzie
  const agency = (withdrawnAt || (image && !gallery.length)) && !row.advertiserType ? true : /profession|agenzi|agency|impresa|costrutt/i.test(String(row.advertiserType || ''));

  const contacts = [
    ...(mainPhone || row.advertiserName ? [{ role: agency ? 'Agenzia' : 'Privato', name: cleanAdvertiserName(cleanText(String(row.advertiserName || ''))), mobile: mainPhone }] : []),
    // altri numeri: "+390652456994 (A), +39333… (P)" (A = agenzia, P = privato)
    ...others
      .split(/[,;]\s*/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((x) => ({ role: /\(A\)/i.test(x) ? 'Altro numero (agenzia)' : 'Altro numero (privato)', mobile: phone(x.replace(/\(.*\)/, '')) }))
      .filter((c) => c.mobile),
  ];

  return {
    item: {
      externalId:
        withdrawnAt && portalId && portal
          ? `RIT-${portal}-${portalId}`
          : `${withdrawnAt ? 'RIT' : 'LIST'}-${crypto.createHash('sha1').update(key).digest('hex').slice(0, 20)}`,
      originalUrl: url,
      title: title.slice(0, 160),
      propertyType: detectPropertyType(title),
      price: Math.round(price),
      surfaceSqm: Math.round(surface),
      rooms: num(row.rooms) ? Math.round(num(row.rooms)!) : undefined,
      bathrooms: num(row.bathrooms) ? Math.round(num(row.bathrooms)!) : undefined,
      // stato dal titolo del portale ("Bilocale buono stato, primo piano")
      condition: condition(row.condition) ?? condition(/\b(?:ottimo|buono|discreto) stato|da ristrutturare|ristrutturato|nuova costruzione/i.exec(title)?.[0]),
      comune: geo.comune || 'Roma',
      quartiere: geo.quartiere,
      address: cleanText(String(row.address || '')).slice(0, 120) || addressFromTitle(title),
      ...(num(row.bedrooms) ? { bedrooms: Math.round(num(row.bedrooms)!) } : {}),
      ...(row.floor ? { floor: String(row.floor).slice(0, 30) } : {}),
      ...(/^[A-G][+1-4]*$/i.test(String(row.energyClass || '').trim()) ? { energyClass: String(row.energyClass).trim().toUpperCase() } : {}),
      ...(exact ? { latitude: lat, longitude: lon } : {}),
      ...(feats
        ? {
            hasElevator: /elevator/.test(feats) || undefined,
            hasBalcony: /balcony/.test(feats) || undefined,
            hasTerrace: /terrace/.test(feats) || undefined,
            hasGarden: /garden/.test(feats) || undefined,
            hasGarage: /garage/.test(feats) || undefined,
            hasParking: /parking/.test(feats) || undefined,
          }
        : {}),
      isAddressVerified: false,
      description: fullDescription.length > 40
        ? fullDescription.slice(0, 8000)
        : `${title}${portal ? `\nAnnuncio pubblicato su ${portal}` : ''}${contractType === 'AFFITTO' ? '\nCanone mensile' : ''}`,
      publishedAt: parseDate(row.publishedAt),
      isDemoData: false,
      contractType,
      advertiserType: agency ? 'AGENZIA' : 'PRIVATO',
      advertiserName: cleanAdvertiserName(cleanText(String(row.advertiserName || ''))),
      advertiserPhone: mainPhone,
      otherPhones: others || undefined,
      portal,
      contacts: contacts.length ? contacts : undefined,
      ...(withdrawnAt ? { withdrawnAt } : {}),
      ...(gallery.length ? { images: gallery } : image ? { images: [image] } : {}),
      areaDetected: true,
    },
  };
}

/** Riconoscimento delle colonne dall'intestazione del file. */
export const ROW_COLUMNS: { key: keyof ListingRow; re: RegExp }[] = [
  { key: 'title', re: /^titolo|^title/i },
  { key: 'bathrooms', re: /^bagni|bath/i },
  { key: 'rooms', re: /^stanze|^locali|^vani|rooms/i },
  { key: 'portal', re: /portale|portal/i },
  { key: 'price', re: /^prezzo|^price|canone/i },
  { key: 'surface', re: /^superficie|^mq|^m²|surface/i },
  { key: 'condition', re: /conservazione|stato/i },
  { key: 'advertiserName', re: /nome.*inserzionista|inserzionista.*nome|advertiser name/i },
  { key: 'advertiserType', re: /tipo.*inserzionista|advertiser type/i },
  { key: 'phone', re: /telefono.*inserzionista|^telefono|^phone/i },
  { key: 'otherPhones', re: /altri numeri/i },
  { key: 'publishedAt', re: /pubblicat|data/i },
  { key: 'url', re: /url.*portale|^url|link/i },
];
