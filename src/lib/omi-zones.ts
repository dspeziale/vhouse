import fs from 'node:fs';
import path from 'node:path';
import { prisma } from './prisma';
import { streetFromText } from './street-zones';
import { normText } from './deeds/normalize';
import { GEO_COMUNI, GEO_ZONE } from './connectors/geo-coords';

/**
 * Zone OMI di Roma (Agenzia delle Entrate, consultazione pubblica GEOPOI, semestre in `semester`):
 *  - src/data/roma-omi-zone.json: perimetri e quotazioni residenziali di ogni zona (B1, C27, D8…);
 *  - src/data/roma-omi-strade.json: via → zona OMI (tratti di strada OpenStreetMap dentro i perimetri, voto a maggioranza).
 * Zona di un immobile: dalle coordinate se la posizione è verificata, altrimenti dalla via nel testo dell'annuncio.
 */

export interface OmiQuoteRow {
  tipo: string;
  stato: string;
  min: number | null;
  max: number | null;
  sup: string;
  locMin: number | null;
  locMax: number | null;
}

export interface OmiZone {
  code: string;
  fascia: string;
  /** denominazione dell'Agenzia, es. "TRASTEVERE (VIA DELLA LUNGARA)" */
  name: string | null;
  /** quartiere toponomastico prevalente nella zona */
  quartiere: string | null;
  /** €/mq abitazioni civili, compravendita [min, max] */
  civili: [number, number] | null;
  /** tipologia abitativa della forchetta civili ("Abitazioni civili" o, se mancano, es. "Abitazioni di tipo economico") */
  residTipo: string | null;
  signorili: [number, number] | null;
  box: [number, number] | null;
  /** €/mq al mese abitazioni civili, locazione [min, max] */
  affittoCivili: [number, number] | null;
  rows: OmiQuoteRow[];
  bbox: [number, number, number, number];
  rings: [number, number][][];
}

interface OmiData {
  semester: string;
  source: string;
  zones: OmiZone[];
  streets: Record<string, string>;
  multi: Record<string, string[]>;
}

let cache: OmiData | null = null;
function data(): OmiData {
  if (cache) return cache;
  const dir = path.join(process.cwd(), 'src', 'data');
  try {
    const z = JSON.parse(fs.readFileSync(path.join(dir, 'roma-omi-zone.json'), 'utf8'));
    const s = JSON.parse(fs.readFileSync(path.join(dir, 'roma-omi-strade.json'), 'utf8'));
    cache = { semester: z.semester, source: z.source, zones: z.zones, streets: s.streets || {}, multi: s.multi || {} };
  } catch {
    cache = { semester: '', source: '', zones: [], streets: {}, multi: {} };
  }
  return cache;
}

export const omiSemester = () => data().semester;

export function getOmiZone(code: string | null | undefined): OmiZone | null {
  if (!code) return null;
  return data().zones.find((z) => z.code === code) ?? null;
}

/** Zone OMI il cui quartiere prevalente è quello indicato. */
export function omiZonesOfQuartiere(quartiere: string): OmiZone[] {
  const q = normText(quartiere);
  return data().zones.filter((z) => z.quartiere && normText(z.quartiere) === q);
}

function inRing(r: [number, number][], x: number, y: number) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Zona OMI che contiene il punto. Regola pari/dispari su tutti gli anelli: vale per i buchi e per le zone in più pezzi. */
export function omiZoneAt(lat: number, lon: number): string | null {
  for (const z of data().zones) {
    const [minx, miny, maxx, maxy] = z.bbox;
    if (lon < minx || lon > maxx || lat < miny || lat > maxy) continue;
    if (z.rings.reduce((c, r) => (inRing(r, lon, lat) ? !c : c), false)) return z.code;
  }
  return null;
}

/** Zona OMI di una via (chiave normalizzata, es. "della scala"); null se la via è sconosciuta o attraversa più zone. */
export function omiZoneForStreet(street: string): string | null {
  return data().streets[street] ?? null;
}

/** Zone attraversate da una via lunga (es. Via Merulana: B4, B18). */
export function omiZonesForStreet(street: string): string[] {
  const d = data();
  return d.streets[street] ? [d.streets[street]] : d.multi[street] || [];
}

export interface OmiGuess {
  code: string;
  source: 'COORDINATE' | 'STRADA';
}

/**
 * Coordinate messe dal sistema per la mappa (centroide di zona o comune con un piccolo scostamento, vedi geo-fallback):
 * non sono la posizione dell'immobile. Si riconoscono perché cadono a ridosso di un centroide.
 */
function isApproximatePosition(lat: number, lon: number): boolean {
  for (const [la, lo] of Object.values(GEO_ZONE)) if (Math.abs(lat - la) <= 0.0041 && Math.abs(lon - lo) <= 0.0053) return true;
  // Roma senza quartiere: scostamento ampio attorno al centro (si perdono anche alcune posizioni vere del centro storico, che però hanno quasi sempre la via)
  const [rla, rlo] = GEO_COMUNI['Roma'];
  if (Math.abs(lat - rla) <= 0.0301 && Math.abs(lon - rlo) <= 0.0391) return true;
  return false;
}

export function guessOmiZone(p: { comune: string; latitude: number | null; longitude: number | null; isAddressVerified: boolean; address: string | null; title: string; description?: string | null }): OmiGuess | null {
  if (p.comune !== 'Roma') return null;
  const hasPoint = p.latitude != null && p.longitude != null;
  // 1) posizione verificata
  if (hasPoint && p.isAddressVerified) {
    const code = omiZoneAt(p.latitude!, p.longitude!);
    if (code) return { code, source: 'COORDINATE' };
  }
  // 2) via nel testo dell'annuncio
  const s = streetFromText(p.address, p.title, p.description);
  if (s && !s.truncated) {
    const code = omiZoneForStreet(s.street);
    if (code) return { code, source: 'STRADA' };
  }
  // 3) coordinate pubblicate dall'annuncio (non quelle approssimative messe per la mappa)
  if (hasPoint && !isApproximatePosition(p.latitude!, p.longitude!)) {
    const code = omiZoneAt(p.latitude!, p.longitude!);
    if (code) return { code, source: 'COORDINATE' };
  }
  return null;
}

/** Zona OMI per gli immobili di Roma (tutti o solo quelli indicati). Aggiorna solo quando cambia. */
export async function assignOmiZones(onlyIds?: string[]): Promise<{ checked: number; assigned: number; changed: number; none: number }> {
  const props = await prisma.property.findMany({
    where: { comune: 'Roma', ...(onlyIds ? { id: { in: onlyIds } } : {}) },
    select: { id: true, comune: true, latitude: true, longitude: true, isAddressVerified: true, address: true, title: true, description: true, omiZone: true, omiZoneSource: true },
  });
  const out = { checked: props.length, assigned: 0, changed: 0, none: 0 };
  for (const p of props) {
    const g = guessOmiZone(p);
    if (!g) {
      out.none++;
      continue;
    }
    out.assigned++;
    if (g.code === p.omiZone && g.source === p.omiZoneSource) continue;
    await prisma.property.update({ where: { id: p.id }, data: { omiZone: g.code, omiZoneSource: g.source } });
    out.changed++;
  }
  return out;
}

/** Codice zona OMI scritto nelle note dell'atto ("… zona OMI B12 …"). */
export function omiZoneFromNotes(notes: string | null | undefined): string | null {
  const m = /zona OMI ([A-Z]\d{1,3})\b/.exec(notes || '');
  return m && getOmiZone(m[1]) ? m[1] : null;
}

/**
 * Atti con la zona OMI dichiarata (valori dichiarati AdE): zona OMI dalle note e quartiere dalla zona OMI
 * (più affidabile delle coordinate, che l'Agenzia mostra solo in modo indicativo).
 */
export async function assignDeedOmiZones(): Promise<{ checked: number; withZone: number; relocated: number }> {
  const deeds = await prisma.saleDeed.findMany({
    where: { notes: { contains: 'zona OMI' } },
    select: { id: true, notes: true, omiZone: true, zone: true, locationId: true },
  });
  const locations = await prisma.location.findMany({ where: { type: { in: ['QUARTIERE', 'ZONA_URBANISTICA'] } }, select: { id: true, name: true } });
  const byName = new Map(locations.map((l) => [normText(l.name), l.id]));
  const out = { checked: deeds.length, withZone: 0, relocated: 0 };
  for (const d of deeds) {
    const code = omiZoneFromNotes(d.notes);
    if (!code) continue;
    out.withZone++;
    const quartiere = getOmiZone(code)?.quartiere ?? null;
    const locationId = quartiere ? byName.get(normText(quartiere)) ?? null : null;
    const data: { omiZone?: string; zone?: string; locationId?: string } = {};
    if (d.omiZone !== code) data.omiZone = code;
    if (quartiere && locationId && d.locationId !== locationId) {
      data.zone = quartiere;
      data.locationId = locationId;
      out.relocated++;
    }
    if (Object.keys(data).length) await prisma.saleDeed.update({ where: { id: d.id }, data });
  }
  return out;
}
