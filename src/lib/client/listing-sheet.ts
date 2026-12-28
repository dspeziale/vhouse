'use client';

/**
 * Lettura nel browser di un elenco di annunci (.xlsx, .xls, .csv), con i link delle celle
 * (es. "Vedi nel sito" → URL dell'annuncio). Il file non viene mai inviato al server:
 * si inviano solo le righe estratte.
 */
export interface ParsedListingSheet {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  contractGuess: 'VENDITA' | 'AFFITTO';
  /** file dei ritirati (colonna "Ritirato dal sito") */
  withdrawn: boolean;
}

// stesse regole di src/lib/connectors/listing-rows.ts (ROW_COLUMNS)
const COLUMNS: [string, RegExp][] = [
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
  // file dei ritirati di BetterPlace: "Ritirato dal sito"
  ['withdrawnAt', /ritirat/i],
  // pagina dei risultati di un portale salvata in Excel (es. estensione del browser su immobiliare.it):
  // "Title_title… href" = link all'annuncio, "nd-figure__content src" = foto di copertina
  ['url', /url.*portale|^url$|^link$|^title.*href$/i],
  ['image', /figure.*src$|^foto$|^immagine|^image( url)?$/i],
];

// Dataset di uno scraper (es. Apify "immobiliare-scraper") esportato in Excel dall'utente: una colonna per campo
// ("_enhanced/priceAmount", "media/images/0/hd"…). Si riconosce dalla colonna del link e si legge per nome.
const APIFY_FIELDS: [string, string[]][] = [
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
const APIFY_FEATURES: [string, string][] = [
  ['elevator', 'topology/lift'],
  ['balcony', 'topology/balcony'],
  ['terrace', 'topology/terrace'],
  ['garden', '_enhanced/hasGarden'],
];

function apifyRow(get: (h: string) => string, headers: string[]): Record<string, string> {
  const o: Record<string, string> = {};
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

export async function parseListingSheet(file: File): Promise<ParsedListingSheet> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: false, raw: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws || !ws['!ref']) throw new Error('Il file non contiene fogli leggibili');
  const range = XLSX.utils.decode_range(ws['!ref']);
  const headers: string[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) headers.push(String(ws[XLSX.utils.encode_cell({ r: range.s.r, c })]?.w ?? ws[XLSX.utils.encode_cell({ r: range.s.r, c })]?.v ?? '').trim());

  // colonna → campo (la prima colonna che corrisponde vince)
  const colKey: (string | null)[] = headers.map(() => null);
  for (const [key, re] of COLUMNS) {
    const i = headers.findIndex((h, idx) => re.test(h) && colKey[idx] === null);
    if (i >= 0) colKey[i] = key;
  }

  const rows: Record<string, string>[] = [];
  let affitto = 0;
  let vendita = 0;
  const apify = headers.includes('_enhanced/listingUrl') || (headers.includes('basicInfo/id') && headers.includes('shareUrl'));
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    if (apify) {
      const get = (h: string) => {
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
    const o: Record<string, string> = {};
    for (let c = range.s.c; c <= range.e.c; c++) {
      const key = colKey[c - range.s.c];
      if (!key) continue;
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell) continue;
      // per l'URL vale il link della cella ("Vedi nel sito"), non il testo
      const val = key === 'url' ? cell.l?.Target || String(cell.v ?? '') : String(cell.w ?? cell.v ?? '');
      if (val.trim()) o[key] = val.trim();
    }
    if (!Object.keys(o).length) continue;
    // i link di BetterPlace contengono un accesso personale: non si inviano mai
    if (o.url && /betterplace/i.test(o.url)) delete o.url;
    // ritirati: codice dell'annuncio sul portale, solo il numero del parametro search= dei link BetterPlace della riga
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
  const name = file.name.toLowerCase();
  // dal nome del file, altrimenti dai titoli ("… in affitto …" / "… in vendita …")
  let contractGuess: 'VENDITA' | 'AFFITTO' = /affitt|locaz|\brent/.test(name) ? 'AFFITTO' : /\bsales?\b|vendit/.test(name) ? 'VENDITA' : affitto > vendita ? 'AFFITTO' : 'VENDITA';
  // nome del file sbagliato (es. "ritirati dalla vendita" che contiene affitti): decidono i prezzi
  const prices = rows.map((o) => Number(String(o.price || '').replace(/[^\d]/g, ''))).filter(Boolean).sort((a, b) => a - b);
  const median = prices[Math.floor(prices.length / 2)] || 0;
  if (contractGuess === 'VENDITA' && median > 0 && median < 15000 && affitto >= vendita) contractGuess = 'AFFITTO';
  if (contractGuess === 'AFFITTO' && median >= 30000 && vendita >= affitto) contractGuess = 'VENDITA';
  if (apify) contractGuess = affitto >= vendita ? 'AFFITTO' : 'VENDITA';
  return { fileName: file.name, headers, rows, contractGuess, withdrawn: rows.some((r) => r.withdrawnAt) };
}
