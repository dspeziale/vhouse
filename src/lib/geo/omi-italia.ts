import fs from 'node:fs';
import path from 'node:path';
import { extraComune } from './regioni';

/**
 * Zone OMI dei comuni della provincia di Roma (esclusa Roma città) e di Toscana, Umbria, Abruzzo e Campania (Agenzia delle Entrate, consultazione pubblica GEOPOI):
 * src/data/italia-omi.json, per codice catastale, con perimetri semplificati e quotazioni residenziali.
 * Letto dal disco alla prima richiesta (solo lato server).
 */
export interface ItaliaOmiZone {
  k: string;
  f: string;
  n: string | null;
  /** €/mq compravendita abitazioni civili (o, se mancano, di tipo economico) */
  civ: [number, number] | null;
  t: string | null;
  sig: [number, number] | null;
  vil: [number, number] | null;
  /** €/mq al mese, locazione */
  aff: [number, number] | null;
  bb: [number, number, number, number] | null;
  r: [number, number][][];
}

interface ItaliaOmiData {
  semester: string;
  comuni: Record<string, { n: string; p: string; z: ItaliaOmiZone[] }>;
}

let cache: ItaliaOmiData | null = null;
function data(): ItaliaOmiData {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'italia-omi.json'), 'utf8')) as ItaliaOmiData;
  } catch {
    cache = { semester: '', comuni: {} };
  }
  return cache;
}

export const italiaOmiSemester = () => data().semester;

// comuni della provincia di Roma (fuori dall'elenco delle regioni aperte): per nome, dai dati OMI stessi
let rmIndex: Map<string, string> | null = null;
function provinciaRomaCat(comune: string): string | undefined {
  if (!rmIndex) {
    rmIndex = new Map();
    for (const [cat, c] of Object.entries(data().comuni)) if (c.p === 'RM') rmIndex.set(c.n.toLowerCase(), cat);
  }
  return rmIndex.get(comune.toLowerCase());
}

/** Zone OMI dei comuni (fuori Roma) che toccano il riquadro [minLon, minLat, maxLon, maxLat] (poligoni sulla mappa). */
export function italiaOmiZonesInBBox(bb: [number, number, number, number], limit = 4000): { comune: string; zone: ItaliaOmiZone }[] {
  const out: { comune: string; zone: ItaliaOmiZone }[] = [];
  for (const c of Object.values(data().comuni)) {
    for (const z of c.z) {
      if (!z.bb || !z.r.length) continue;
      if (z.bb[2] < bb[0] || z.bb[0] > bb[2] || z.bb[3] < bb[1] || z.bb[1] > bb[3]) continue;
      out.push({ comune: c.n, zone: z });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export function italiaOmiZones(comune: string | null | undefined): ItaliaOmiZone[] {
  if (!comune) return [];
  const cat = extraComune(comune)?.codiceCatastale ?? provinciaRomaCat(comune);
  return cat ? data().comuni[cat]?.z ?? [] : [];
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

/** Zona OMI del comune che contiene il punto. */
export function italiaOmiZoneAt(comune: string, lat: number, lon: number): ItaliaOmiZone | null {
  for (const z of italiaOmiZones(comune)) {
    if (!z.bb) continue;
    const [minx, miny, maxx, maxy] = z.bb;
    if (lon < minx || lon > maxx || lat < miny || lat > maxy) continue;
    if (z.r.reduce((c, r) => (inRing(r, lon, lat) ? !c : c), false)) return z;
  }
  return null;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Zona OMI la cui denominazione cita la località (es. quartiere "Rifredi" → zona "RIFREDI - CAREGGI"); solo se è una sola. */
export function italiaOmiZoneByLocality(comune: string, locality: string | null | undefined): ItaliaOmiZone | null {
  if (!locality) return null;
  const l = norm(locality);
  if (l.length < 4 || l === norm(comune)) return null;
  const hits = italiaOmiZones(comune).filter((z) => z.civ && z.n && ` ${norm(z.n)} `.includes(` ${l} `));
  return hits.length === 1 ? hits[0] : null;
}

export interface ItaliaOmiBand {
  band: [number, number];
  tipo: string;
  /** zona precisa o mediana delle zone del comune */
  scope: 'zona' | 'comune';
  zone: { code: string; name: string | null } | null;
  rentBand: [number, number] | null;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Forchetta OMI residenziale per un immobile delle regioni aperte:
 * 1) zona dalla posizione verificata; 2) zona citata dal quartiere dell'annuncio;
 * 3) mediana delle zone centrali e semicentrali (B, C) del comune, o di tutte se mancano.
 */
export function italiaOmiBand(p: {
  comune: string | null | undefined;
  quartiere?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  isAddressVerified?: boolean | null;
  propertyType?: string | null;
}): ItaliaOmiBand | null {
  if (!p.comune) return null;
  const zones = italiaOmiZones(p.comune);
  if (!zones.length) return null;
  const villa = p.propertyType === 'VILLA' || p.propertyType === 'VILLINO';
  const pick = (z: ItaliaOmiZone): ItaliaOmiBand | null => {
    const b = villa && z.vil ? z.vil : z.civ;
    return b ? { band: b, tipo: villa && z.vil ? 'Ville e villini' : z.t || 'Abitazioni civili', scope: 'zona', zone: { code: z.k, name: z.n }, rentBand: z.aff } : null;
  };
  if (p.isAddressVerified && p.latitude != null && p.longitude != null) {
    const z = italiaOmiZoneAt(p.comune, p.latitude, p.longitude);
    const b = z && pick(z);
    if (b) return b;
  }
  const byName = italiaOmiZoneByLocality(p.comune, p.quartiere);
  const b = byName && pick(byName);
  if (b) return b;
  const withBand = zones.filter((z) => (villa && z.vil) || z.civ);
  const central = withBand.filter((z) => z.f === 'B' || z.f === 'C');
  const use = central.length ? central : withBand;
  if (!use.length) return null;
  const bands = use.map((z) => (villa && z.vil ? z.vil : z.civ!) as [number, number]);
  const rents = use.map((z) => z.aff).filter((x): x is [number, number] => Boolean(x));
  return {
    band: [Math.round(median(bands.map((x) => x[0]))), Math.round(median(bands.map((x) => x[1])))],
    tipo: villa && use.some((z) => z.vil) ? 'Ville e villini' : 'Abitazioni civili',
    scope: 'comune',
    zone: null,
    rentBand: rents.length ? [median(rents.map((x) => x[0])), median(rents.map((x) => x[1]))] : null,
  };
}
