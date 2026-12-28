// Acquisizione degli elenchi di annunci presenti nella cartella raw/ (es. export "Privati" di BetterPlace).
// Legge ogni .xlsx/.xls/.csv, invia le righe all'API dell'app a blocchi e sposta il file in raw/processed/.
//
// Uso:
//   VHOUSE_EMAIL=... VHOUSE_PASSWORD=... npm run import:raw
//   opzioni: VHOUSE_URL (default https://vhouse.dsc-italy.app), DRY_RUN=1 (solo lettura, nessun invio),
//            RAW_DIR=raw/vito (cartella da leggere, default raw/)
//            OMI_ZONE=E97 (zona OMI della ricerca esportata: la prendono gli annunci senza via né località)
// Gli annunci ripetuti in più file della stessa cartella (es. fasce di prezzo che si sovrappongono) si inviano una volta sola;
// quelli già in archivio vengono aggiornati o uniti dall'app, non duplicati.
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const RAW = path.resolve(ROOT, process.env.RAW_DIR || 'raw');
const DONE = path.join(ROOT, 'raw', 'processed');
const PREFIX = path.relative(path.join(ROOT, 'raw'), RAW).replace(/[\\/]+/g, '_');
const BASE = (process.env.VHOUSE_URL || 'https://vhouse.dsc-italy.app').replace(/\/$/, '');
const DRY = Boolean(process.env.DRY_RUN);
const CHUNK = 150;

// stesse regole di src/lib/client/listing-sheet.ts
const COLUMNS = [
  ['title', /^titolo|^title/i],
  ['bathrooms', /^bagni|bath/i],
  ['rooms', /^stanze|^locali|^vani|rooms/i],
  ['portal', /portale immobiliare|^portale$|^portal/i],
  ['price', /^prezzo|^price|canone/i],
  ['surface', /^superficie|^mq$|^m²$|surface/i],
  ['condition', /conservazione|^stato/i],
  ['advertiserName', /nome.*inserzionista|advertiser name/i],
  ['advertiserType', /tipo.*inserzionista|advertiser type/i],
  ['phone', /telefono.*inserzionista|^telefono$|^phone/i],
  ['otherPhones', /altri numeri/i],
  ['publishedAt', /pubblicat/i],
  // elenchi dei ritirati: data di ritiro dal portale
  ['withdrawnAt', /ritirat/i],
  // pagina dei risultati di un portale salvata in Excel (es. estensione del browser su immobiliare.it):
  // "Title_title… href" = link all'annuncio, "nd-figure__content src" = foto di copertina
  ['url', /url.*portale|^url$|^link$|^title.*href$/i],
  ['image', /figure.*src$|^foto$|^immagine|^image( url)?$/i],
];

// Dataset di uno scraper (es. Apify "immobiliare-scraper") esportato in Excel dall'utente: una colonna per campo
// ("_enhanced/priceAmount", "media/images/0/hd"…). Si riconosce dalla colonna del link e si legge per nome.
const APIFY_FIELDS = [
  ['url', ['_enhanced/listingUrl', 'shareUrl']],
  ['price', ['_enhanced/priceAmount', 'price/raw']],
  ['surface', ['_enhanced/surfaceSqm', 'topology/surface/size']],
  ['rooms', ['topology/rooms', '_enhanced/rooms']],
  ['bathrooms', ['topology/bathrooms', '_enhanced/bathrooms']],
  ['bedrooms', ['_enhanced/bedrooms']],
  ['condition', ['_enhanced/condition', 'analytics/propertyStatus']],
  ['advertiserType', ['analytics/advertiser']],
  ['advertiserName', ['_enhanced/agencyName', 'author/displayName']],
  ['phone', ['_enhanced/contactPhones/0', 'contacts/phones/0/num']],
  ['publishedAt', ['_enhanced/creationDateIso']],
  ['latitude', ['_enhanced/latitude']],
  ['longitude', ['_enhanced/longitude']],
  ['address', ['_enhanced/address', 'geography/street']],
  ['floor', ['_enhanced/floor', 'topology/floor']],
  ['energyClass', ['_enhanced/energyClass']],
  ['zone', ['_enhanced/microzone', 'analytics/microzone']],
  ['contract', ['_enhanced/contractType', 'analytics/contract']],
];
const APIFY_FEATURES = [
  ['elevator', 'topology/lift'],
  ['balcony', 'topology/balcony'],
  ['terrace', 'topology/terrace'],
  ['garden', '_enhanced/hasGarden'],
];

function apifyRow(get, headers) {
  const o = {};
  for (const [key, names] of APIFY_FIELDS) {
    for (const n of names) {
      const v = get(n);
      if (v) {
        o[key] = v;
        break;
      }
    }
  }
  if (o.url) o.url = o.url.split('?')[0];
  const type = get('_enhanced/propertyType') || get('title');
  const contract = /vendit/i.test(o.contract || '') ? 'vendita' : 'affitto';
  o.title = [`${type || 'Immobile'} in ${contract}`, o.address, o.zone].filter(Boolean).join(', ');
  const caption = get('_enhanced/descriptionCaption');
  const text = get('_enhanced/descriptionText') || get('description/content');
  if (text) o.description = caption && !text.startsWith(caption) ? `${caption}\n${text}` : text;
  const images = headers.filter((h) => /^media\/images\/\d+\/hd$/.test(h)).map(get).filter(Boolean);
  if (!images.length) images.push(...headers.filter((h) => /^_enhanced\/photoUrlsHd\/\d+$/.test(h)).map(get).filter(Boolean));
  if (images.length) o.images = images.join('\n');
  const feats = APIFY_FEATURES.filter(([, h]) => /^(true|1)$/i.test(get(h))).map(([k]) => k);
  if (Number(get('_enhanced/parking/parkingCount')) > 0 || /^true$/i.test(get('_enhanced/parking/hasParking'))) feats.push(/box|garage/i.test(get('_enhanced/parking/parkingType')) ? 'garage' : 'parking');
  if (feats.length) o.features = feats.join(',');
  if (/approximate/i.test(get('geography/geolocation/visibilityType'))) o.approximate = '1';
  try {
    if (o.url) o.portal = new URL(o.url).hostname.replace(/^www\./, '');
  } catch {
    /* link non valido */
  }
  return o;
}

function parse(file) {
  const wb = XLSX.read(fs.readFileSync(file), { cellDates: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const range = XLSX.utils.decode_range(ws['!ref']);
  const headers = [];
  for (let c = range.s.c; c <= range.e.c; c++) headers.push(String(ws[XLSX.utils.encode_cell({ r: range.s.r, c })]?.v ?? '').trim());
  const colKey = headers.map(() => null);
  for (const [key, re] of COLUMNS) {
    const i = headers.findIndex((h, idx) => re.test(h) && colKey[idx] === null);
    if (i >= 0) colKey[i] = key;
  }
  const rows = [];
  let affitto = 0;
  let vendita = 0;
  const apify = headers.includes('_enhanced/listingUrl') || (headers.includes('basicInfo/id') && headers.includes('shareUrl'));
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    if (apify) {
      const get = (h) => {
        const c = headers.indexOf(h);
        const cell = c >= 0 ? ws[XLSX.utils.encode_cell({ r, c: range.s.c + c })] : undefined;
        return cell ? String(cell.v ?? '').trim() : '';
      };
      const o = apifyRow(get, headers);
      if (!o.url && !o.price) continue;
      if (o.contract === 'affitto') affitto++;
      else vendita++;
      rows.push(o);
      continue;
    }
    const o = {};
    for (let c = range.s.c; c <= range.e.c; c++) {
      const key = colKey[c - range.s.c];
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!key || !cell) continue;
      const val = key === 'url' ? cell.l?.Target || String(cell.v ?? '') : String(cell.w ?? cell.v ?? '');
      if (val.trim()) o[key] = val.trim();
    }
    if (!Object.keys(o).length) continue;
    // codice dell'annuncio sul portale, dal parametro search= dei link BetterPlace della riga.
    // Dai link si prende solo il numero: i token di accesso non si leggono né si inviano.
    if (o.withdrawnAt) {
      for (let c = range.s.c; c <= range.e.c && !o.portalId; c++) {
        const m = /[?&]search=(\d{5,})/.exec(ws[XLSX.utils.encode_cell({ r, c })]?.l?.Target || '');
        if (m) o.portalId = m[1];
      }
    }
    const t = (o.title || '').toLowerCase();
    if (/\bin affitto\b/.test(t) || /\/\s*mese/i.test(o.price || '')) affitto++;
    else if (/\bin vendita\b/.test(t)) vendita++;
    rows.push(o);
  }
  const name = path.basename(file).toLowerCase();
  let contract = /affitt|locaz|\brent/.test(name) ? 'AFFITTO' : /\bsales?\b|vendit/.test(name) ? 'VENDITA' : affitto > vendita ? 'AFFITTO' : 'VENDITA';
  // nome del file sbagliato ("ritirati dalla vendita" che contiene affitti): decidono i prezzi
  const prices = rows.map((o) => Number(String(o.price || '').replace(/[^\d]/g, ''))).filter(Boolean).sort((a, b) => a - b);
  const median = prices[Math.floor(prices.length / 2)] || 0;
  if (contract === 'VENDITA' && median > 0 && median < 15000 && affitto >= vendita) contract = 'AFFITTO';
  if (contract === 'AFFITTO' && median >= 30000 && vendita >= affitto) contract = 'VENDITA';
  if (apify) contract = affitto >= vendita ? 'AFFITTO' : 'VENDITA';
  return { rows, contract, mapped: apify ? ['scheda completa (dataset scraper)'] : colKey.filter(Boolean) };
}

let cookie = '';
async function login() {
  if (!process.env.VHOUSE_EMAIL || !process.env.VHOUSE_PASSWORD) throw new Error('Imposta VHOUSE_EMAIL e VHOUSE_PASSWORD');
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.VHOUSE_EMAIL, password: process.env.VHOUSE_PASSWORD }),
  });
  if (!r.ok) throw new Error(`Login fallito (HTTP ${r.status})`);
  cookie = (r.headers.get('set-cookie') || '').split(';')[0];
}

async function post(body) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(`${BASE}/api/import/listings`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
      if (r.status === 401) {
        await login();
        continue;
      }
      if (r.ok) return r.json();
      console.error(`  HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    } catch (e) {
      console.error('  errore di rete:', e.message);
    }
    await new Promise((res) => setTimeout(res, 5000 * (attempt + 1)));
  }
  throw new Error('invio non riuscito');
}

const files = fs.existsSync(RAW) ? fs.readdirSync(RAW).filter((f) => /\.(xlsx|xls|csv)$/i.test(f)) : [];
if (!files.length) {
  console.log('Nessun file da acquisire in raw/');
  process.exit(0);
}
if (!DRY) await login();
// stesso annuncio in più file: si invia una volta sola (chiave = link al portale, altrimenti titolo|prezzo|mq|telefono)
const seen = new Set();
const rowKey = (o) =>
  o.withdrawnAt && o.portalId && o.portal
    ? `rit|${o.portal}|${o.portalId}`
    : o.url && /^https?:/i.test(o.url)
      ? o.url.split('?')[0].replace(/\/$/, '')
      : `${(o.title || '').toLowerCase()}|${o.price}|${o.surface}|${(o.phone || '').replace(/\D/g, '')}`;
let dupTotal = 0;
for (const f of files) {
  const file = path.join(RAW, f);
  const parsed = parse(file);
  const { contract, mapped } = parsed;
  const rows = parsed.rows.filter((o) => {
    const k = rowKey(o);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const dup = parsed.rows.length - rows.length;
  dupTotal += dup;
  const withUrl = rows.filter((o) => /^https?:/i.test(o.url || '')).length;
  const withdrawnFile = rows.some((o) => o.withdrawnAt);
  const withPid = rows.filter((o) => o.portalId).length;
  console.log(
    `\n${f}: ${parsed.rows.length} righe (${dup} già viste in altri file, ${withUrl} con link${withdrawnFile ? `, ${withPid} con codice del portale` : ''}) · ${withdrawnFile ? 'RITIRATI · ' : ''}${contract === 'AFFITTO' ? 'affitti' : 'vendite'} · colonne: ${mapped.join(', ')}`
  );
  if (DRY) continue;
  const tot = { created: 0, updated: 0, merged: 0, errors: 0, skipped: 0 };
  const createdIds = [];
  for (let i = 0; i < rows.length; i += CHUNK) {
    const d = await post({ contract, fileName: f, rows: rows.slice(i, i + CHUNK), ...(process.env.OMI_ZONE ? { omiZone: process.env.OMI_ZONE } : {}) });
    tot.created += d.created;
    tot.updated += d.updated;
    tot.merged += d.merged;
    tot.errors += d.errors;
    tot.zoned = (tot.zoned || 0) + (d.zoned || 0);
    tot.photos = (tot.photos || 0) + (d.photos || 0);
    tot.photoMatched = (tot.photoMatched || 0) + (d.photoMatched || 0);
    tot.descriptions = (tot.descriptions || 0) + (d.descriptions || 0);
    tot.skipped += Object.values(d.skipped || {}).reduce((a, b) => a + b, 0);
    createdIds.push(...(d.createdIds || []));
    process.stdout.write(`\r  ${Math.min(i + CHUNK, rows.length)}/${rows.length} · nuovi ${tot.created} · aggiornati ${tot.updated} · uniti ${tot.merged} · scartati ${tot.skipped + tot.errors}${tot.photoMatched ? ` · già presenti ${tot.photoMatched} (foto aggiunte ${tot.photos}, descrizioni ${tot.descriptions || 0})` : ''}${process.env.OMI_ZONE ? ` · con zona ${process.env.OMI_ZONE} ${tot.zoned || 0}` : ''}`);
  }
  // chiusura (abbinamenti con acquirenti e ricerche salvate): un suo errore non ferma l'import
  await post({ finalize: true, createdIds, fileName: f, totals: tot, ...(withdrawnFile ? { withdrawn: true } : {}) }).catch((e) => console.error(`
  chiusura non confermata (${e.message}): gli immobili sono comunque caricati`));
  fs.mkdirSync(DONE, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  fs.renameSync(file, path.join(DONE, `${stamp}_${PREFIX ? PREFIX + '_' : ''}${f}`));
  console.log(`\n  ✔ acquisito e spostato in raw/processed/`);
}
console.log(`
Righe doppie tra i file (inviate una volta sola): ${dupTotal}`);
