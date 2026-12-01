import type { PropertyCondition } from '@prisma/client';
import { decodeEntities } from './listing-extract';

/**
 * Caratteristiche di una scheda: locali, camere, bagni, piano, classe energetica, stato e dotazioni.
 * Fonti in ordine di affidabilità: dati strutturati (JSON-LD), schede JSON incorporate (es. RE/MAX,
 * Tecnocasa), testo dell'annuncio vicino al titolo (non menu o filtri di ricerca del sito).
 */
export interface ListingDetails {
  rooms?: number;
  bedrooms?: number;
  bathrooms?: number;
  floor?: string;
  energyClass?: string;
  condition?: PropertyCondition;
  hasElevator?: boolean;
  hasBalcony?: boolean;
  hasTerrace?: boolean;
  hasGarden?: boolean;
  hasGarage?: boolean;
  hasParking?: boolean;
}

const int = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').match(/\d+(?:\.\d+)?/)?.[0]);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : undefined;
};

const FLOOR_WORDS: [RegExp, string][] = [
  [/seminterrat|interrat|s1\b/i, 'Seminterrato'],
  [/piano\s*terra|pianterreno|\bpt\b|\bterra\b/i, 'Terra'],
  [/rialzat/i, 'Rialzato'],
  [/ammezzat/i, 'Ammezzato'],
  [/ultimo/i, 'Ultimo'],
];

function normFloor(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  for (const [re, label] of FLOOR_WORDS) if (re.test(s)) return label;
  const n = s.match(/-?\d{1,2}/)?.[0];
  if (n !== undefined) return Number(n) === 0 ? 'Terra' : `${Number(n)}°`;
  const words: Record<string, number> = { primo: 1, secondo: 2, terzo: 3, quarto: 4, quinto: 5, sesto: 6, settimo: 7, ottavo: 8, nono: 9, decimo: 10 };
  const w = Object.keys(words).find((k) => new RegExp(`\\b${k}\\b`, 'i').test(s));
  return w ? `${words[w]}°` : undefined;
}

function normEnergy(raw: string | undefined | null): string | undefined {
  const m = String(raw ?? '').toUpperCase().match(/\b(A4|A3|A2|A1|A\+{1,4}|[A-G])\b/);
  return m ? m[1] : undefined;
}

function normCondition(raw: string): PropertyCondition | undefined {
  const s = raw.toLowerCase();
  if (/nuov[ao] costruzion|in costruzione|mai abitat|nuovo\b/.test(s)) return 'NUOVA_COSTRUZIONE';
  if (/da ristrutturar|da rimodernar|da riattar/.test(s)) return 'DA_RISTRUTTURARE';
  if (/ristrutturat|rinnovat/.test(s)) return 'RISTRUTTURATO';
  if (/ottim/.test(s)) return 'OTTIMO';
  if (/abitabil|discret/.test(s)) return 'ABITABILE';
  if (/buon/.test(s)) return 'BUONO';
  return undefined;
}

/** Riempie solo i campi ancora vuoti. */
function merge(into: ListingDetails, from: ListingDetails) {
  for (const [k, v] of Object.entries(from) as [keyof ListingDetails, never][]) {
    if (v !== undefined && into[k] === undefined) into[k] = v;
  }
}

function fromJsonLd(html: string): ListingDetails {
  const d: ListingDetails = {};
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const visit = (node: unknown, depth: number) => {
      if (!node || typeof node !== 'object' || depth > 6) return;
      if (Array.isArray(node)) return node.forEach((n) => visit(n, depth + 1));
      const o = node as Record<string, unknown>;
      merge(d, {
        rooms: int(o.numberOfRooms, 1, 30),
        bedrooms: int(o.numberOfBedrooms, 0, 20),
        bathrooms: int(o.numberOfBathroomsTotal ?? o.numberOfFullBathrooms ?? o.numberOfBathrooms, 1, 15),
        floor: normFloor(o.floorLevel as string),
      });
      const amenities = Array.isArray(o.amenityFeature) ? (o.amenityFeature as Record<string, unknown>[]) : [];
      for (const a of amenities) {
        const name = String(a?.name ?? '').toLowerCase();
        if (a?.value === false) continue;
        if (/ascensor/.test(name)) d.hasElevator ??= true;
        if (/balcon/.test(name)) d.hasBalcony ??= true;
        if (/terrazz/.test(name)) d.hasTerrace ??= true;
        if (/giardin/.test(name)) d.hasGarden ??= true;
        if (/box|garage|autorimess/.test(name)) d.hasGarage ??= true;
        if (/posto auto|parcheggi/.test(name)) d.hasParking ??= true;
        if (/classe energetica/.test(name)) d.energyClass ??= normEnergy(String(a?.value ?? ''));
        if (/stato|conservazione/.test(name)) d.condition ??= normCondition(String(a?.value ?? ''));
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') visit(v, depth + 1);
    };
    visit(data, 0);
  }
  return d;
}

/** Schede JSON incorporate (React/Vue): prima occorrenza delle chiavi note. */
function fromEmbeddedJson(html: string): ListingDetails {
  const s = html.replace(/&quot;/g, '"').replace(/\\"/g, '"');
  const num = (keys: string, min: number, max: number) => {
    const m = s.match(new RegExp(`"(?:${keys})"\\s*:\\s*"?(\\d{1,2})"?[,}]`, 'i'));
    return m ? int(m[1], min, max) : undefined;
  };
  const str = (keys: string) => s.match(new RegExp(`"(?:${keys})"\\s*:\\s*"([^"]{1,30})"`, 'i'))?.[1];
  const bool = (keys: string) => {
    const m = s.match(new RegExp(`"(?:${keys})"\\s*:\\s*(true|false|1|0|"s[iì]"|"no")`, 'i'));
    return m ? /true|1|s[iì]/i.test(m[1]) : undefined;
  };
  return {
    rooms: num('rooms|roomsNumber|numberOfRooms|locali|vani|rooms_number', 1, 30),
    bedrooms: num('bedrooms|bedroomsNumber|camere|bedrooms_number', 0, 20),
    bathrooms: num('bathrooms|bathroomsNumber|bagni|bathrooms_number', 1, 10),
    floor: normFloor(str('floor|floorLabel|piano|floor_label')),
    energyClass: normEnergy(str('energyClass|energy_class|classeEnergetica|energyRating|energy_label')),
    hasElevator: bool('elevator|hasElevator|ascensore|lift'),
    hasBalcony: bool('balcony|hasBalcony|balcone'),
    hasTerrace: bool('terrace|hasTerrace|terrazzo'),
    hasGarden: bool('garden|hasGarden|giardino'),
    hasGarage: bool('garage|hasGarage|box'),
  };
}

/** Testo della scheda: si parte dal titolo e si leggono le prime righe (non header, menu, filtri). */
function fromText(text: string, title: string): ListingDetails {
  const at = title ? text.toLowerCase().indexOf(title.toLowerCase().slice(0, 40)) : -1;
  const w = text.slice(Math.max(0, at), Math.max(0, at) + 4000);
  const n = (re: RegExp, min: number, max: number) => {
    const m = w.match(re);
    return m ? int(m[1] || m[2], min, max) : undefined;
  };
  const d: ListingDetails = {
    rooms: n(/(\d{1,2})\s*(?:locali|vani)\b|(?:locali|vani|n\.?\s*locali)\s*:?\s*(\d{1,2})\b/i, 1, 30),
    bedrooms: n(/(\d{1,2})\s*(?:camer[ae](?: da letto)?|stanz[ae] da letto)\b|(?:camere(?: da letto)?)\s*:?\s*(\d{1,2})\b/i, 0, 20),
    bathrooms: n(/(\d)\s*(?:bagn[oi]|servizi(?: igienici)?)\b|(?:bagni|servizi)\s*:?\s*(\d)\b/i, 1, 10),
  };
  const floorM = w.match(/\bpiano\s*:?\s*(terra|rialzato|ammezzato|seminterrato|interrato|ultimo|primo|secondo|terzo|quarto|quinto|sesto|settimo|ottavo|nono|decimo|-?\d{1,2})\b|\b(\d{1,2})\s*°\s*piano\b|\b(primo|secondo|terzo|quarto|quinto|sesto|settimo|ottavo|ultimo)\s+piano\b|\b(piano terra|piano rialzato)\b/i);
  if (floorM) d.floor = normFloor(floorM[1] || floorM[2] || floorM[3] || floorM[4]);
  const energyM = w.match(/classe\s*energetica\s*:?\s*(A4|A3|A2|A1|A\+{0,4}|[B-G])\b|\bAPE\s*:?\s*(A4|A3|A2|A1|[A-G])\b/i);
  if (energyM) d.energyClass = normEnergy(energyM[1] || energyM[2]);
  const condM = w.match(/(?:stato(?: dell['’]immobile| di conservazione| immobile)?|condizioni)\s*:?\s*([a-zà-ù ]{4,30})/i);
  if (condM) d.condition = normCondition(condM[1]);
  d.condition ??= /\bda ristrutturare\b/i.test(w) ? 'DA_RISTRUTTURARE' : /\bristrutturat[oa]\b/i.test(w) ? 'RISTRUTTURATO' : undefined;
  const yes = (word: RegExp, neg: RegExp) => (neg.test(w) ? false : word.test(w) ? true : undefined);
  d.hasElevator = yes(/\bascensore\b(?!\s*:?\s*no\b)/i, /\b(senza|privo di|no)\s+ascensore\b|ascensore\s*:?\s*no\b/i);
  d.hasBalcony = yes(/\bbalcon[ei]\b(?!\s*:?\s*no\b)/i, /\bsenza\s+balcon/i);
  d.hasTerrace = yes(/\bterrazz[oi]\b(?!\s*:?\s*no\b)/i, /\bsenza\s+terrazz/i);
  d.hasGarden = yes(/\bgiardin[oi]\b(?!\s*:?\s*no\b)/i, /\bsenza\s+giardin/i);
  d.hasGarage = yes(/\b(box(?: auto)?|garage|autorimessa)\b(?!\s*:?\s*no\b)/i, /\bsenza\s+(box|garage)/i);
  d.hasParking = yes(/\bpost[oi] auto\b(?!\s*:?\s*no\b)/i, /\bsenza\s+posto auto/i);
  return d;
}

export function extractListingDetails(html: string, title: string, plainText?: string): ListingDetails {
  const d: ListingDetails = {};
  merge(d, fromJsonLd(html));
  const text =
    plainText ??
    decodeEntities(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<header[\s\S]*?<\/header>|<footer[\s\S]*?<\/footer>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  merge(d, fromText(text, title));
  // il JSON incorporato può contenere anche annunci "simili": vale solo per i campi ancora vuoti
  merge(d, fromEmbeddedJson(html));
  // coerenza: le camere non superano i locali
  if (d.rooms !== undefined && d.bedrooms !== undefined && d.bedrooms > d.rooms) d.bedrooms = undefined;
  return d;
}
