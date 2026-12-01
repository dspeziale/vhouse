import { prisma } from './prisma';
import data from '@/data/roma-zone.json';

/**
 * Zone toponomastiche di Roma Capitale (rioni R., quartieri Q., suburbi S., zone dell'Agro Z.)
 * con i CAP degli indirizzi che vi ricadono. Fonte: OpenStreetMap contributors (ODbL), vedi `source` nel file.
 */
export interface RomaZone {
  code: string;
  name: string;
  officialName: string;
  kind: string | null;
  municipio: string | null;
  cap: string | null;
  postalCodes: string[];
  latitude: number;
  longitude: number;
}

export const ROMA_ZONES = data.zones as RomaZone[];
export const ROMA_ZONES_SOURCE = data.source;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

/** Nome univoco: i suburbi omonimi di un quartiere (es. Tor di Quinto) prendono il suffisso. */
function displayName(z: RomaZone, taken: Map<string, string>): string {
  const k = norm(z.name);
  const owner = taken.get(k);
  if (!owner || owner === z.code) return z.name;
  return `${z.name} (${(z.kind || 'zona').toLowerCase()})`;
}

export interface ZoneImportResult {
  zones: number;
  created: number;
  updated: number;
  propertiesLinked: number;
}

/**
 * Carica o aggiorna le zone come Location di tipo QUARTIERE. Una zona già presente con lo stesso codice
 * o lo stesso nome viene aggiornata (CAP, codice, municipio e coordinate solo se mancanti), mai duplicata.
 * Poi collega alla zona gli immobili senza zona che riportano quel nome di quartiere.
 */
export async function importRomaZones(): Promise<ZoneImportResult> {
  const existing = await prisma.location.findMany({
    where: { municipality: 'Roma', type: { in: ['QUARTIERE', 'ZONA_URBANISTICA'] } },
    select: { id: true, name: true, slug: true, toponymCode: true, municipio: true, latitude: true, longitude: true },
  });
  const byCode = new Map(existing.filter((l) => l.toponymCode).map((l) => [l.toponymCode!, l]));
  const byName = new Map(existing.map((l) => [norm(l.name), l]));

  // il nome "pieno" va al rione/quartiere, i suburbi e le zone omonime prendono il suffisso
  const priority = (z: RomaZone) => 'RQSZ'.indexOf(z.code[0]);
  const taken = new Map<string, string>();
  for (const z of [...ROMA_ZONES].sort((a, b) => priority(a) - priority(b))) {
    if (!taken.has(norm(z.name))) taken.set(norm(z.name), z.code);
  }

  const result: ZoneImportResult = { zones: ROMA_ZONES.length, created: 0, updated: 0, propertiesLinked: 0 };
  const used = new Set<string>();
  for (const z of ROMA_ZONES) {
    const name = displayName(z, taken);
    let loc = byCode.get(z.code);
    if (!loc) {
      const candidate = byName.get(norm(name));
      if (candidate && !used.has(candidate.id) && (!candidate.toponymCode || candidate.toponymCode === z.code)) loc = candidate;
    }
    const common = { toponymCode: z.code, postalCodes: z.postalCodes, cap: z.cap };
    if (loc) {
      used.add(loc.id);
      await prisma.location.update({
        where: { id: loc.id },
        data: {
          ...common,
          municipio: loc.municipio || z.municipio,
          latitude: loc.latitude ?? z.latitude,
          longitude: loc.longitude ?? z.longitude,
        },
      });
      result.updated++;
    } else {
      const created = await prisma.location.create({
        data: {
          ...common,
          name,
          slug: `roma-${z.code.toLowerCase().replace(/\./g, '-')}`,
          type: 'QUARTIERE',
          municipality: 'Roma',
          municipio: z.municipio,
          latitude: z.latitude,
          longitude: z.longitude,
        },
        select: { id: true },
      });
      used.add(created.id);
      result.created++;
    }
  }

  // immobili senza zona collegata ma con il nome del quartiere
  const zonesNow = await prisma.location.findMany({ where: { toponymCode: { not: null } }, select: { id: true, name: true } });
  for (const l of zonesNow) {
    const r = await prisma.property.updateMany({
      where: { locationId: null, quartiere: { equals: l.name, mode: 'insensitive' } },
      data: { locationId: l.id },
    });
    result.propertiesLinked += r.count;
  }
  return result;
}

/** Zona di Roma dal CAP: quella in cui il CAP è il principale, altrimenti la prima che lo contiene. */
export function zonesForPostalCode(cap: string): RomaZone[] {
  const hits = ROMA_ZONES.filter((z) => z.postalCodes.includes(cap));
  return hits.sort((a, b) => Number(b.cap === cap) - Number(a.cap === cap));
}
