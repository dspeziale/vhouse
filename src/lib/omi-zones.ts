import fs from 'node:fs';
import path from 'node:path';
import { prisma } from './prisma';
import { streetFromText } from './street-zones';
import { normText } from './deeds/normalize';
import { GEO_COMUNI, GEO_ZONE, GEO_ZONE_LEGACY } from './connectors/geo-coords';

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

/** Codice zona OMI → denominazione leggibile (per le schede immobile). */
export function omiZoneLabels(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const z of data().zones) out[z.code] = (z.name || z.quartiere || '').replace(/\s+/g, ' ').trim();
  return out;
}

export function getOmiZone(code: string | null | undefined): OmiZone | null {
  if (!code) return null;
  return data().zones.find((z) => z.code === code) ?? null;
}

/** Zone OMI di Roma che toccano il riquadro [minLon, minLat, maxLon, maxLat] (poligoni sulla mappa). */
export function omiZonesInBBox(bb: [number, number, number, number]): OmiZone[] {
  return data().zones.filter((z) => z.rings.length && !(z.bbox[2] < bb[0] || z.bbox[0] > bb[2] || z.bbox[3] < bb[1] || z.bbox[1] > bb[3]));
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
  /** LOCALITA: dal nome di località citato nell'annuncio (indicativa) */
  source: 'COORDINATE' | 'STRADA' | 'LOCALITA';
}

/** Testo dall'indirizzo della pagina dell'annuncio, solo per i siti che vi scrivono via o zona ("…-in-via-palermo-a-roma.html"). */
const SLUG_HOSTS = /(^|\.)(subito\.it|casadaprivato\.it|ioaffitto\.it|mioaffitto\.it|bakeca\.it|tecnocasa\.it|residenze\.com)$/i;
export function urlSlugText(urls: (string | null | undefined)[]): string {
  const parts: string[] = [];
  for (const u of urls) {
    if (!u) continue;
    try {
      const url = new URL(u);
      if (!SLUG_HOSTS.test(url.hostname)) continue;
      parts.push(decodeURIComponent(url.pathname).replace(/\.html?$/i, '').replace(/[-_/]+/g, ' ').replace(/\b\d{5,}\b/g, ' ').replace(/\s+/g, ' ').trim());
    } catch {
      // link non valido
    }
  }
  return parts.join(' . ');
}

/**
 * Nomi di località che portano a una sola zona OMI:
 *  - denominazioni delle zone OMI ("TORRE MAURA (…)" → E3), solo se il nome indica una zona sola e non è anche il nome di una via;
 *  - località OpenStreetMap (quartieri, borgate, frazioni) → zona OMI del punto.
 */
const LOCALITY_STOP = new Set(['roma', 'centro', 'zona', 'villa', 'parco', 'monte', 'ponte', 'porta', 'torre', 'santa', 'casal', 'borgo', 'centro storico']);
let localityCache: Map<string, string> | null = null;
const kmBetween = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 83);
function localities(): Map<string, string> {
  if (localityCache) return localityCache;
  const d = data();
  const usable = (n: string) => n.length >= 5 && !LOCALITY_STOP.has(n) && !d.streets[n] && !d.multi[n];
  // "La Giustiniana" vale anche come "Giustiniana"
  const variants = (n: string) => {
    const bare = n.replace(/^(la|il|lo|le|gli|i|l) /, '');
    return bare !== n && usable(bare) ? [n, bare] : [n];
  };
  // 1) denominazioni delle zone OMI: "CASAL BERTONE-PORTONACCIO" → "casal bertone", "portonaccio"
  const fromZones = new Map<string, Set<string>>();
  for (const z of d.zones) {
    if (!z.name) continue;
    for (const part of z.name.split('(')[0].split(/\s*-\s*| E |\//)) {
      const n0 = normText(part);
      if (usable(n0)) for (const n of variants(n0)) (fromZones.get(n) || fromZones.set(n, new Set()).get(n)!).add(z.code);
    }
  }
  // 2) località OpenStreetMap: valgono solo per i nomi che non sono già una zona OMI, e non se c'è un quartiere di Roma
  //    con lo stesso nome lontano dal punto (il "Portonaccio" di Veio non è il Portonaccio di Roma)
  const romaZone = new Map(Object.entries(GEO_ZONE).map(([k, v]) => [normText(k), v]));
  const fromPlaces = new Map<string, Set<string>>();
  try {
    const pl = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'roma-localita.json'), 'utf8')) as { places: [string, number, number][] };
    for (const [name, lat, lon] of pl.places) {
      const n0 = normText(name);
      if (!usable(n0)) continue;
      const code = omiZoneAt(lat, lon);
      if (!code) continue;
      for (const n of variants(n0)) {
        if (fromZones.has(n)) continue;
        const rz = romaZone.get(n);
        if (rz && kmBetween(rz, [lat, lon]) > 3) continue;
        (fromPlaces.get(n) || fromPlaces.set(n, new Set()).get(n)!).add(code);
      }
    }
  } catch {
    // file assente: solo i nomi delle zone OMI
  }
  localityCache = new Map(
    [...fromZones, ...fromPlaces].filter(([, set]) => set.size === 1).map(([n, set]) => [n, [...set][0]] as [string, string])
  );
  return localityCache;
}

/** Centro approssimativo di una zona OMI di Roma (dal riquadro). */
export function zoneCenter(code: string): [number, number] | null {
  const z = getOmiZone(code);
  const b = z?.bbox;
  if (!b || b.length < 4) return null;
  // riquadro [minLon, minLat, maxLon, maxLat]
  return [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2];
}

/** La zona trovata dal nome di località è coerente con il quartiere dell'annuncio? (entro 5 km dal suo centro) */
function nearQuartiere(code: string, quartiere: string | null | undefined): boolean {
  if (!quartiere) return true;
  const q = GEO_ZONE[quartiere] || Object.entries(GEO_ZONE).find(([k]) => normText(k) === normText(quartiere))?.[1];
  const c = zoneCenter(code);
  return !q || !c || kmBetween(q, c) <= 5;
}

/** Zone OMI delle località citate nel testo (in ordine di apparizione, senza ripetizioni). */
function localityZonesIn(text: string | null | undefined): string[] {
  if (!text) return [];
  const t = ` ${normText(text)} `;
  const hits: { pos: number; code: string }[] = [];
  for (const [name, code] of localities()) {
    const pos = t.indexOf(` ${name} `);
    if (pos >= 0) hits.push({ pos, code });
  }
  return [...new Set(hits.sort((a, b) => a.pos - b.pos).map((h) => h.code))];
}

/**
 * Coordinate messe dal sistema per la mappa (centroide di zona o comune con un piccolo scostamento, vedi geo-fallback):
 * non sono la posizione dell'immobile. Si riconoscono perché cadono a ridosso di un centroide.
 */
export function isApproximatePosition(lat: number, lon: number): boolean {
  for (const [la, lo] of [...Object.values(GEO_ZONE), ...Object.values(GEO_ZONE_LEGACY)]) if (Math.abs(lat - la) <= 0.0041 && Math.abs(lon - lo) <= 0.0053) return true;
  // Roma senza quartiere: scostamento ampio attorno al centro (si perdono anche alcune posizioni vere del centro storico, che però hanno quasi sempre la via)
  const [rla, rlo] = GEO_COMUNI['Roma'];
  if (Math.abs(lat - rla) <= 0.0301 && Math.abs(lon - rlo) <= 0.0391) return true;
  return false;
}

export function guessOmiZone(p: {
  comune: string;
  latitude: number | null;
  longitude: number | null;
  isAddressVerified: boolean;
  /** posizione dal civico dell'annuncio (geocode.ts): affidabile come una verificata */
  geoPrecision?: string | null;
  address: string | null;
  title: string;
  description?: string | null;
  quartiere?: string | null;
  urls?: (string | null)[];
}): OmiGuess | null {
  if (p.comune !== 'Roma') return null;
  const hasPoint = p.latitude != null && p.longitude != null;
  // 1) posizione verificata
  if (hasPoint && (p.isAddressVerified || p.geoPrecision === 'CIVICO' || p.geoPrecision === 'CIVICO_VICINO' || p.geoPrecision === 'MANUALE')) {
    const code = omiZoneAt(p.latitude!, p.longitude!);
    if (code) return { code, source: 'COORDINATE' };
  }
  // 2) via nell'annuncio (indirizzo, titolo, descrizione, link della pagina)
  const slug = urlSlugText(p.urls || []);
  const s = streetFromText(p.address, p.title, [p.description, slug].filter(Boolean).join(' . '));
  if (s && !s.truncated) {
    const code = omiZoneForStreet(s.street);
    if (code) return { code, source: 'STRADA' };
  }
  // 3) coordinate pubblicate dall'annuncio (non quelle approssimative messe per la mappa)
  if (hasPoint && !isApproximatePosition(p.latitude!, p.longitude!)) {
    const code = omiZoneAt(p.latitude!, p.longitude!);
    if (code) return { code, source: 'COORDINATE' };
  }
  // 4) località citata: prima nel titolo, poi nel quartiere dell'annuncio, poi in descrizione e link (lì solo se tutte le località indicano la stessa zona)
  // (scartando le zone lontane dal quartiere dell'annuncio: un nome di località omonimo altrove porterebbe fuori strada)
  const near = (codes: string[]) => codes.filter((c) => nearQuartiere(c, p.quartiere));
  const titleZones = localityZonesIn(p.title);
  const inTitle = near(titleZones);
  if (inTitle.length) return { code: inTitle[0], source: 'LOCALITA' };
  // una sola località nel titolo vale anche se il quartiere dato dal portale è lontano (spesso è sbagliato: "Largo Olgiata – Mazzini")
  if (titleZones.length === 1) return { code: titleZones[0], source: 'LOCALITA' };
  const inQuartiere = near(localityZonesIn(p.quartiere));
  if (inQuartiere.length === 1) return { code: inQuartiere[0], source: 'LOCALITA' };
  const inText = near(localityZonesIn(`${p.description || ''} . ${slug}`));
  if (inText.length === 1) return { code: inText[0], source: 'LOCALITA' };
  return null;
}

/** Zona OMI per gli immobili di Roma (tutti o solo quelli indicati). Aggiorna solo quando cambia. */
export async function assignOmiZones(onlyIds?: string[]): Promise<{ checked: number; assigned: number; changed: number; none: number; quartieri: number }> {
  const props = await prisma.property.findMany({
    where: { comune: 'Roma', ...(onlyIds ? { id: { in: onlyIds } } : {}) },
    select: {
      id: true,
      comune: true,
      latitude: true,
      longitude: true,
      isAddressVerified: true,
      geoPrecision: true,
      address: true,
      title: true,
      description: true,
      quartiere: true,
      omiZone: true,
      omiZoneSource: true,
      listings: { select: { originalUrl: true } },
    },
  });
  const out = { checked: props.length, assigned: 0, changed: 0, none: 0, quartieri: 0 };
  const locations = await prisma.location.findMany({ where: { type: { in: ['QUARTIERE', 'ZONA_URBANISTICA'] } }, select: { id: true, name: true, municipio: true } });
  const locByName = new Map(locations.map((l) => [normText(l.name), l]));
  for (const p of props) {
    const g = guessOmiZone({ ...p, urls: p.listings.map((l) => l.originalUrl) });
    if (!g) {
      out.none++;
      // la zona era stata dedotta da un nome di località che ora non regge più (es. località omonima lontana): meglio nessuna zona che una sbagliata
      if (p.omiZone && p.omiZoneSource === 'LOCALITA') {
        await prisma.property.update({ where: { id: p.id }, data: { omiZone: null, omiZoneSource: null } });
        out.changed++;
      }
      continue;
    }
    out.assigned++;
    // senza quartiere: quello prevalente della zona OMI (resta modificabile a mano)
    const zq = !p.quartiere ? getOmiZone(g.code)?.quartiere : null;
    const loc = zq ? locByName.get(normText(zq)) : undefined;
    if (g.code === p.omiZone && g.source === p.omiZoneSource && !zq) continue;
    await prisma.property.update({
      where: { id: p.id },
      data: {
        omiZone: g.code,
        omiZoneSource: g.source,
        ...(zq ? { quartiere: zq, quartiereSource: 'ZONA_OMI', ...(loc ? { locationId: loc.id, municipio: loc.municipio } : {}) } : {}),
      },
    });
    if (zq) out.quartieri++;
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
