/**
 * Genera src/data/roma-civici.json: civici e vie di Roma con le coordinate, da OpenStreetMap (Overpass API).
 * Serve a mettere sulla mappa gli annunci nel punto della via (e del civico) scritta nell'annuncio,
 * invece che a caso nel quartiere. Dati © OpenStreetMap contributors (ODbL).
 *
 * Civici: prima l'Archivio nazionale dei numeri civici (ANNCSU, Agenzia delle Entrate – Istat, open data:
 *   https://anncsu.open.agenziaentrate.gov.it/age-inspire/opendata/anncsu/getds.php?INDIR_LAZI → CSV del Lazio),
 *   poi quelli di OpenStreetMap dove ANNCSU non li ha.
 *   npx tsx scripts/build-roma-civici.ts raw.json INDIR_LAZI_AAAAMMGG.csv
 *
 * Uso (una tantum, poi si committa il file), due modi:
 *  - da un estratto .pbf (consigliato):  python scripts/osm-roma-extract.py centro-latest.osm.pbf raw.json
 *                                        npx tsx scripts/build-roma-civici.ts raw.json
 *  - da Overpass API, a riquadri, uno alla volta con pause:  npx tsx scripts/build-roma-civici.ts [cartella-cache]
 */
import fs from 'node:fs';
import path from 'node:path';
import { splitAddress } from '../src/lib/deeds/normalize';
import { omiZoneAt } from '../src/lib/omi-zones';

const CACHE = process.argv[2] && !process.argv[2].endsWith('.json') ? process.argv[2] : path.join(process.env.TEMP || '/tmp', 'roma-civici-cache');
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const UA = 'vhouse-geodata/1.0 (one-off build of street/housenumber centroids)';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// riquadro del comune di Roma, diviso in celle di 0,05°
const [S, W, N, E] = [41.65, 12.23, 42.11, 12.86];
const STEP = 0.05;

type El = { type: string; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

async function tile(s: number, w: number): Promise<El[]> {
  fs.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, `${s.toFixed(2)}_${w.toFixed(2)}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const bb = `${s.toFixed(3)},${w.toFixed(3)},${(s + STEP).toFixed(3)},${(w + STEP).toFixed(3)}`;
  const q = `[out:json][timeout:180];(nwr["addr:housenumber"]["addr:street"](${bb});way["highway"]["name"](${bb}););out center qt;`;
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(ENDPOINTS[(attempt - 1) % ENDPOINTS.length], { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (r.status === 429 || r.status >= 500) throw new Error('HTTP ' + r.status);
      const j = (await r.json()) as { elements: El[] };
      const els = j.elements.map((e) => ({ type: e.type, lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, tags: pick(e.tags || {}) }));
      fs.writeFileSync(file, JSON.stringify(els));
      return els;
    } catch (e) {
      if (attempt >= 9) throw e;
      const wait = 8000 * Math.ceil(attempt / ENDPOINTS.length);
      console.log(`  ${bb}: ${(e as Error).message}, riprovo tra ${wait / 1000}s`);
      await sleep(wait);
    }
  }
}
function pick(t: Record<string, string>) {
  const o: Record<string, string> = {};
  for (const k of ['addr:street', 'addr:housenumber', 'highway', 'name']) if (t[k]) o[k] = t[k];
  return o;
}

function isUtf8(file: string): boolean {
  const b = fs.readFileSync(file).subarray(0, 4_000_000);
  return !Buffer.from(b.toString('utf8'), 'utf8').equals(b) ? false : true;
}

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

async function main() {
  const civici: Record<string, Record<string, [number, number]>> = {};
  const streets: Record<string, [number, number][]> = {};
  const addCivic = (street: string, hn: string, lat: number, lon: number) => {
    const st = splitAddress(street).street;
    if (!st) return 0;
    let k = 0;
    // "3-5", "3/5", "12A" → si tengono i singoli numeri
    for (const part of hn.toLowerCase().split(/[;,\-/]/)) {
      const m = /^\s*(\d{1,4})\s*([a-z])?(?![a-z])/.exec(part);
      if (!m) continue;
      const civ = m[1] + (m[2] || '');
      (civici[st] ||= {})[civ] ||= [r5(lat), r5(lon)];
      if (m[2]) civici[st][m[1]] ||= [r5(lat), r5(lon)];
      k++;
    }
    return k;
  };
  const addStreet = (name: string, lat: number, lon: number) => {
    const st = splitAddress(name).street;
    if (!st) return 0;
    (streets[st] ||= []).push([r5(lat), r5(lon)]);
    return 1;
  };
  const rawFile = process.argv[2]?.endsWith('.json') ? process.argv[2] : null;
  const anncsu = process.argv[3]?.toLowerCase().endsWith('.csv') ? process.argv[3] : null;
  if (anncsu) {
    // CODICE_COMUNE;CODICE_ISTAT;PROGRESSIVO_NAZIONALE;CODICE_COMUNALE;ODONIMO;LOCALITA';...;CIVICO;ESPONENTE;...;COORD_X_COMUNE;COORD_Y_COMUNE;...
    const ENC = isUtf8(anncsu) ? 'utf8' : 'latin1';
    const lines = fs.readFileSync(anncsu, ENC).split(/\r?\n/);
    const head = lines[0].split(';');
    const col = (n: string) => head.indexOf(n);
    const [cC, cO, cN, cE, cX, cY] = ['CODICE_COMUNE', 'ODONIMO', 'CIVICO', 'ESPONENTE', 'COORD_X_COMUNE', 'COORD_Y_COMUNE'].map(col);
    let a = 0;
    for (let i = 1; i < lines.length; i++) {
      const f = lines[i].split(';');
      if (f[cC] !== 'H501' || !f[cX] || !f[cN]) continue;
      const lon = Number(f[cX].replace(',', '.'));
      const lat = Number(f[cY].replace(',', '.'));
      if (!(lat > 41 && lat < 42.5 && lon > 12 && lon < 13)) continue;
      a += addCivic(f[cO], `${f[cN]}${(f[cE] || '').trim()}`, lat, lon);
      // anche come punto della via (vie senza tracciato in OSM)
      addStreet(f[cO], lat, lon);
    }
    console.log(`ANNCSU: ${a} civici di Roma`);
  }
  if (rawFile) {
    const raw = JSON.parse(fs.readFileSync(rawFile, 'utf8')) as { addr: [string, string, number, number][]; ways: [string, number, number][] };
    let a = 0, w = 0;
    // i civici OSM solo per le vie che ANNCSU non ha
    const fromAnncsu = new Set(Object.keys(civici));
    for (const [st, hn, lat, lon] of raw.addr) {
      const k = splitAddress(st).street;
      if (k && fromAnncsu.has(k)) continue;
      if (omiZoneAt(lat, lon)) a += addCivic(st, hn, lat, lon);
    }
    for (const [name, lat, lon] of raw.ways) if (omiZoneAt(lat, lon)) w += addStreet(name, lat, lon);
    console.log(`dal file: ${a} civici e ${w} punti di strada dentro Roma`);
    return finish(civici, streets);
  }
  let n = 0;
  const total = Math.ceil((N - S) / STEP) * Math.ceil((E - W) / STEP);
  for (let s = S; s < N - 1e-9; s += STEP) {
    for (let w = W; w < E - 1e-9; w += STEP) {
      n++;
      const cached = fs.existsSync(path.join(CACHE, `${s.toFixed(2)}_${w.toFixed(2)}.json`));
      const els = await tile(s, w);
      let kept = 0;
      for (const e of els) {
        if (e.lat == null || e.lon == null) continue;
        // solo dentro il comune di Roma (perimetri delle zone OMI)
        if (!omiZoneAt(e.lat, e.lon)) continue;
        const t = e.tags || {};
        if (t['addr:street'] && t['addr:housenumber']) kept += addCivic(t['addr:street'], t['addr:housenumber'], e.lat, e.lon);
        else if (t.highway && t.name) kept += addStreet(t.name, e.lat, e.lon);
      }
      console.log(`${n}/${total} ${s.toFixed(2)},${w.toFixed(2)}: ${els.length} elementi, ${kept} utili${cached ? ' (cache)' : ''}`);
      if (!cached) await sleep(4000);
    }
  }
  return finish(civici, streets);
}

function finish(civici: Record<string, Record<string, [number, number]>>, streets: Record<string, [number, number][]>) {
  // vie: punti doppi tolti; per ogni via si tengono al massimo 120 punti (tratti della via)
  for (const k of Object.keys(streets)) {
    const uniq = [...new Map(streets[k].map((p) => [`${p[0].toFixed(4)},${p[1].toFixed(4)}`, p])).values()];
    streets[k] = uniq.length > 120 ? uniq.filter((_, i) => i % Math.ceil(uniq.length / 120) === 0) : uniq;
  }
  // formato compatto: "civico:lat:lon|…" con lat/lon in centomillesimi di grado a partire da 41/12
  const enc = (p: [number, number]) => `${Math.round((p[0] - 41) * 1e5)}:${Math.round((p[1] - 12) * 1e5)}`;
  const civ: Record<string, string> = {};
  for (const [k, m] of Object.entries(civici)) civ[k] = Object.entries(m).map(([n, p]) => `${n}:${enc(p)}`).join('|');
  const str: Record<string, string> = {};
  for (const [k, pts] of Object.entries(streets)) str[k] = pts.map(enc).join('|');
  const out = {
    source: 'Civici: ANNCSU (Agenzia delle Entrate – Istat), open data; vie e civici mancanti: OpenStreetMap contributors (ODbL)',
    format: 'civici: via → "civico:lat:lon|…"; streets: via → "lat:lon|…"; lat = 41 + n/1e5, lon = 12 + n/1e5',
    generatedAt: new Date().toISOString(),
    civici: civ,
    streets: str,
  };
  const file = path.join(process.cwd(), 'src', 'data', 'roma-civici.json');
  fs.writeFileSync(file, JSON.stringify(out));
  const nCiv = Object.values(civici).reduce((s, m) => s + Object.keys(m).length, 0);
  console.log(`Fatto: ${Object.keys(civici).length} vie con civici, ${nCiv} civici, ${Object.keys(streets).length} vie con tracciato → ${file} (${(fs.statSync(file).size / 1e6).toFixed(1)} MB)`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
