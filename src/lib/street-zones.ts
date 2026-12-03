import fs from 'node:fs';
import path from 'node:path';
import { prisma } from './prisma';
import { splitAddress } from './deeds/normalize';

/**
 * Via → quartiere. Due fonti, la prima vince:
 *  1. assegnazioni fatte a mano (tabella street_zones, source MANUALE): valgono per tutti gli immobili sulla stessa via;
 *  2. strade OpenStreetMap (file src/data/roma-strade.json): per ogni via il quartiere col nome popolare più vicino.
 */

const STREET_RE =
  /\b(via|viale|v\.\s?le|piazza|p\.\s?zza|piazzale|largo|l\.\s?go|corso|c\.\s?so|vicolo|lungotevere|circonvallazione|borgo|salita|clivo|strada|passeggiata|galleria)\s+([^,;|()\n–—-]{3,60})/i;

/**
 * Via dal testo dell'annuncio (indirizzo o titolo): "Bilocale in Via del Casaletto 12, Roma" → "del casaletto".
 * truncated: il nome è tagliato dai puntini ("via Giuseppe.... Ottimo stato"), quindi è solo l'inizio della via.
 */
export function streetFromText(...texts: (string | null | undefined)[]): { street: string; truncated: boolean } | null {
  for (const t of texts) {
    if (!t) continue;
    const m = STREET_RE.exec(t);
    if (!m) continue;
    const cut = /\.{2,}|…/.exec(m[2]);
    const raw = cut ? m[2].slice(0, cut.index) : m[2];
    // "Via Mar della Cina a Roma", "Via Tuscolana zona Cinecittà": via senza le parole che la seguono
    const name = raw.replace(/\s+(zona|vicino|presso|nei pressi|angolo|ang\.|altezza|quartiere|in|a)\b.*$/i, '');
    const { street } = splitAddress(`${m[1]} ${name}`);
    if (street && street.length >= 3) return { street, truncated: !!cut };
  }
  return null;
}

/** Via completa dal testo dell'annuncio; null se manca o se il nome è troncato. */
export function streetKeyFromText(...texts: (string | null | undefined)[]): string | null {
  const s = streetFromText(...texts);
  return s && !s.truncated ? s.street : null;
}

let osmCache: Record<string, string> | null = null;
function osmStreets(): Record<string, string> {
  if (osmCache) return osmCache;
  try {
    const file = path.join(process.cwd(), 'src', 'data', 'roma-strade.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { streets: Record<string, string> };
    osmCache = data.streets || {};
  } catch {
    osmCache = {};
  }
  return osmCache;
}

export interface ZoneGuess {
  quartiere: string;
  source: 'MANUALE' | 'OSM';
  street: string;
}

/** Quartiere di una via, se noto. Le assegnazioni manuali vincono sui dati OSM. */
export async function zoneForStreet(street: string, manual?: Map<string, string>): Promise<ZoneGuess | null> {
  const m = manual ? manual.get(street) : (await prisma.streetZone.findUnique({ where: { street } }))?.quartiere;
  if (m) return { quartiere: m, source: 'MANUALE', street };
  const o = osmStreets()[street];
  return o ? { quartiere: o, source: 'OSM', street } : null;
}

/** Inizio di via troncato: vale solo se tutte le vie che cominciano così stanno nello stesso quartiere. */
export function zoneForStreetPrefix(prefix: string): string | null {
  const osm = osmStreets();
  let zone: string | null = null;
  for (const key in osm) {
    if (key !== prefix && !key.startsWith(prefix + ' ')) continue;
    if (zone && osm[key] !== zone) return null;
    zone = osm[key];
  }
  return zone;
}

/** Zona in anagrafica (Location) con lo stesso nome, per OMI e municipio. */
async function locationFor(quartiere: string) {
  return prisma.location.findFirst({ where: { name: { equals: quartiere, mode: 'insensitive' } }, select: { id: true, municipio: true } });
}

/**
 * Assegna il quartiere agli immobili di Roma che ne sono privi, partendo dalla via.
 * Restituisce quanti ne ha assegnati e quanti restano da assegnare a mano.
 */
export async function assignZonesFromStreets(onlyIds?: string[]): Promise<{ checked: number; assigned: number; noStreet: number; unknownStreet: number }> {
  const manual = new Map((await prisma.streetZone.findMany({ select: { street: true, quartiere: true } })).map((s) => [s.street, s.quartiere]));
  const props = await prisma.property.findMany({
    where: { comune: 'Roma', OR: [{ quartiere: null }, { quartiere: '' }], ...(onlyIds ? { id: { in: onlyIds } } : {}) },
    select: { id: true, address: true, title: true },
  });
  const out = { checked: props.length, assigned: 0, noStreet: 0, unknownStreet: 0 };
  const locCache = new Map<string, { id: string; municipio: string | null } | null>();
  for (const p of props) {
    const found = streetFromText(p.address, p.title);
    if (!found) {
      out.noStreet++;
      continue;
    }
    let g: ZoneGuess | null;
    if (found.truncated) {
      const z = zoneForStreetPrefix(found.street);
      g = z ? { quartiere: z, source: 'OSM', street: found.street } : null;
    } else {
      g = await zoneForStreet(found.street, manual);
    }
    if (!g) {
      out.unknownStreet++;
      continue;
    }
    if (!locCache.has(g.quartiere)) locCache.set(g.quartiere, await locationFor(g.quartiere));
    const loc = locCache.get(g.quartiere);
    await prisma.property.update({
      where: { id: p.id },
      data: {
        quartiere: g.quartiere,
        quartiereSource: g.source === 'MANUALE' ? 'MANUALE' : 'STRADA',
        ...(loc ? { locationId: loc.id, municipio: loc.municipio } : {}),
      },
    });
    out.assigned++;
  }
  return out;
}

/**
 * Assegnazione manuale del quartiere a un immobile: la via viene ricordata e, se richiesto,
 * il quartiere va anche agli altri immobili senza quartiere sulla stessa via.
 */
export async function setPropertyZone(propertyId: string, quartiere: string, userId: string, applyToStreet: boolean) {
  const p = await prisma.property.findUnique({ where: { id: propertyId }, select: { id: true, address: true, title: true } });
  if (!p) throw new Error('NOT_FOUND');
  const loc = await locationFor(quartiere);
  const zoneData = { quartiere, quartiereSource: 'MANUALE', ...(loc ? { locationId: loc.id, municipio: loc.municipio } : { locationId: null }) };
  await prisma.property.update({ where: { id: p.id }, data: zoneData });

  const street = streetKeyFromText(p.address, p.title);
  let others = 0;
  if (street) {
    await prisma.streetZone.upsert({
      where: { street },
      update: { quartiere, source: 'MANUALE', createdById: userId },
      create: { street, quartiere, source: 'MANUALE', createdById: userId },
    });
    if (applyToStreet) {
      const candidates = await prisma.property.findMany({
        where: { comune: 'Roma', id: { not: p.id }, OR: [{ quartiere: null }, { quartiere: '' }] },
        select: { id: true, address: true, title: true },
      });
      const same = candidates.filter((c) => streetKeyFromText(c.address, c.title) === street).map((c) => c.id);
      if (same.length) {
        const r = await prisma.property.updateMany({ where: { id: { in: same } }, data: zoneData });
        others = r.count;
      }
    }
  }
  return { street, others };
}
