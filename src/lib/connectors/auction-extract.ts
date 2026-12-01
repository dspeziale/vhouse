/**
 * Dettagli delle aste giudiziarie dalle schede dei portali (Aste Giudiziarie, Fallco Aste, Asteannunci…),
 * che riportano i dati del Portale Vendite Pubbliche come coppie "etichetta | valore".
 * Solo regole: nessuna AI. I campi non trovati restano vuoti.
 */

export type Occupancy = 'LIBERO' | 'OCCUPATO_DEBITORE' | 'OCCUPATO_TERZI' | 'OCCUPATO';

export interface AuctionSale {
  date: string; // ISO yyyy-mm-dd
  basePrice: number;
}

export interface AuctionDetails {
  basePrice?: number;
  minOffer?: number;
  minRaise?: number;
  appraisalValue?: number;
  auctionDate?: string; // ISO con ora se nota
  offerDeadline?: string;
  saleType?: string;
  saleMode?: string;
  court?: string;
  procedure?: string; // es. "309/2021"
  procedureType?: string;
  lot?: string;
  judge?: string;
  delegate?: string;
  custodian?: string;
  occupancy?: Occupancy;
  occupancyNote?: string;
  liberationOrder?: boolean;
  condition?: 'OTTIMO' | 'BUONO' | 'ABITABILE' | 'DA_RISTRUTTURARE';
  conditionNote?: string;
  layout?: string;
  compliance?: 'CONFORME' | 'DIFFORMITA';
  complianceNote?: string;
  cadastralCategory?: string;
  history?: AuctionSale[];
  /** vendite precedenti andate deserte (ribassi già applicati) */
  rounds?: number;
  /** ribasso complessivo dal primo prezzo base noto, in % */
  reductionPct?: number;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  nbsp: ' ',
  euro: '€',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  agrave: 'à',
  egrave: 'è',
  eacute: 'é',
  igrave: 'ì',
  ograve: 'ò',
  ugrave: 'ù',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
};

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => (Number(n) === 128 ? '€' : String.fromCodePoint(Number(n))))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** HTML → celle di testo nell'ordine della pagina. */
function cellsOf(html: string): string[] {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<!--[\s\S]*?-->/gi, ' ')
      .replace(/<[^>]+>/g, '\u0001')
  )
    .split('\u0001')
    .map((c) => c.replace(/\s+/g, ' ').trim())
    .filter((c) => c && c !== '|');
}

const MONEY_RE = /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/;
function money(s: string | undefined): number | undefined {
  if (!s || !/\d/.test(s)) return undefined;
  const m = MONEY_RE.exec(s.replace(/\s/g, ''));
  if (!m) return undefined;
  const n = Number(m[1].replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 100 ? Math.round(n) : undefined;
}

const DATE_RE = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s*(?:ore|alle|h|-)?\s*(\d{1,2})[:.](\d{2}))?/i;
function isoDate(s: string | undefined, next?: string): string | undefined {
  if (!s) return undefined;
  const m = DATE_RE.exec(s);
  if (!m) return undefined;
  const [, d, mo, y] = m;
  let [hh, mm] = [m[4], m[5]];
  if (!hh && next) {
    const t = /^(?:ore\s*|h\s*)?(\d{1,2})[:.](\d{2})$/.exec(next.trim());
    if (t) [, hh, mm] = t;
  }
  const date = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return hh ? `${date}T${hh.padStart(2, '0')}:${mm}:00` : date;
}

const FILLER = /^(:|€:?|\(€\)|-|–|\/|n\.?a\.?|&#160;)$/i;

/**
 * Valore che segue la prima cella-etichetta che soddisfa `label` e il cui valore passa `accept`.
 * Gestisce anche "Etichetta: valore" nella stessa cella.
 */
function after(cells: string[], label: RegExp, accept: (v: string, next?: string) => boolean = (v) => v.length > 0, span = 1): string | undefined {
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const inline = new RegExp(`^${label.source}\\s*(?:\\(€\\))?\\s*€?\\s*:\\s*(.+)$`, 'i').exec(c);
    if (inline && accept(inline[inline.length - 1], cells[i + 1])) return inline[inline.length - 1];
    if (!new RegExp(`^${label.source}\\s*(?:\\(€\\))?\\s*€?\\s*:?$`, 'i').test(c)) continue;
    const vals: string[] = [];
    for (let j = i + 1; j < Math.min(cells.length, i + 6) && vals.length < span; j++) {
      if (FILLER.test(cells[j])) continue;
      vals.push(cells[j]);
    }
    const v = vals.join(' ');
    if (v && accept(vals[0], cells[i + 1 + vals.length])) return v;
  }
  return undefined;
}

const isMoney = (v: string) => money(v) !== undefined;
const isName = (v: string) =>
  /^[A-Za-zÀ-ÿ'’.\s-]{2,60}$/.test(v) &&
  !/^(recapiti|email|e-mail|tel|telefono|mail|visualizza|si|no|nome|cognome|cod\.? fiscale)$/i.test(v) &&
  !/^id[A-Z]/.test(v);

function clip(s: string, n = 280): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).replace(/\s\S*$/, '')}…` : t;
}

/** Testo descrittivo (celle lunghe): da qui stato, composizione, occupazione e conformità. */
// avvertenze legali del portale: non descrivono il bene
const DISCLAIMER = /responsabilit|dati trasmessi|gdpr|privacy|cookie|si informano gli interessati|visto e piaciuto|riproduzione|pubblicazione autorizzata/i;
function descriptionText(cells: string[]): string {
  return cells.filter((c) => c.length > 80 && !DISCLAIMER.test(c)).join(' \n ');
}

function occupancyFrom(cells: string[], text: string): { occupancy?: Occupancy; note?: string; liberation?: boolean } {
  const liberation = /ordine di liberazione|liberazione (?:dell['’]immobile|del bene) (?:è stata|e' stata)? ?emess|liberato dal custode/i.test(text) || undefined;
  const pick = (re: RegExp) => {
    const m = re.exec(text);
    return m ? clip(text.slice(Math.max(0, m.index - 20), m.index + m[0].length + 80), 160) : undefined;
  };
  let note = pick(/(?:nella disponibilit[aà]|occupat[oa]|abitat[oa]|detenut[oa])\s+(?:dalla?|dalle|dai|dagli|della|del)?\s*(?:parte\s+)?(?:esecutat[aoie]|debitor[ei]|propriet(?:ario|ari)|famiglia dell['’]esecutat)/i);
  if (note) return { occupancy: 'OCCUPATO_DEBITORE', note, liberation };
  note = pick(/occupat[oa] da terz[io]|contratto di locazione|locat[oa] a terz[io]|concess[oa] in locazione|in forza di (?:un )?contratto/i);
  if (note) return { occupancy: 'OCCUPATO_TERZI', note, liberation };
  note = pick(/(?:immobile|bene|appartamento|unit[aà]|lotto)\s+(?:è|risulta|attualmente|e')?\s*(?:attualmente\s+)?liber[oa]\b|libero da persone|liber[oa] da cose e persone/i);
  if (note) return { occupancy: 'LIBERO', note, liberation };
  // campo "Disponibilità" del Portale Vendite Pubbliche
  const disp = after(cells, /disponibilit[aà]/, (v) => /occup|liber/i.test(v));
  if (disp) return { occupancy: /liber/i.test(disp) ? 'LIBERO' : 'OCCUPATO', note: undefined, liberation };
  if (liberation) return { occupancy: 'OCCUPATO', note: pick(/ordine di liberazione/i), liberation };
  return {};
}

function conditionFrom(text: string): Pick<AuctionDetails, 'condition' | 'conditionNote'> {
  const re =
    /(?:(ottim[oa]|buon[oa]|discret[oa]|normal[ei]|sufficient[ei]|mediocr[ei]|scars[oa]|pessim[oa]|cattiv[oa])\s+stato(?:\s+di\s+(?:manutenzione|conservazione|uso))?)|(?:stato\s+(?:di\s+)?(?:manutenzione|conservazione)[^.]{0,30}?\b(ottimo|buono|discreto|normale|sufficiente|mediocre|scarso|pessimo|cattivo|fatiscente))|(da ristrutturare|necessit\w+ di (?:importanti |radicali |consistenti )?(?:lavori|interventi) di (?:ristrutturazione|manutenzione straordinaria)|fatiscente|in stato di abbandono)/i;
  const m = re.exec(text);
  if (!m) return {};
  const word = (m[1] || m[2] || m[3] || '').toLowerCase();
  const condition: AuctionDetails['condition'] = /ottim/.test(word)
    ? 'OTTIMO'
    : /buon|discret|normal/.test(word)
      ? 'BUONO'
      : /sufficient/.test(word)
        ? 'ABITABILE'
        : 'DA_RISTRUTTURARE';
  return { condition, conditionNote: clip(text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 60), 160) };
}

function layoutFrom(text: string): string | undefined {
  const re = /(?:(?:è|e'|risulta|appartamento|abitazione|immobile|unit[aà] immobiliare)\s+)?(?:così\s+)?(?:compost[oa]|costituit[oa]|format[oa]|si compone|suddivis[oa]|distribuit[oa]|articolat[oa])\s+(?:da|di|in|su)\s*:?\s*([^.;]{12,320})/gi;
  const parts: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && parts.length < 3) {
    const p = m[1].trim();
    // solo descrizioni di ambienti, non di procedure o diritti
    // la stessa descrizione compare spesso due volte nella pagina
    const key = p.toLowerCase().replace(/\W+/g, ' ').slice(0, 60);
    if (parts.some((x) => x.toLowerCase().replace(/\W+/g, ' ').slice(0, 60) === key)) continue;
    if (/(ingresso|soggiorno|cucin|camer|bagn|vani|disimpegn|ripostigl|balcon|terrazz|salone|studio|corridoio|cantina|box|piano terra|piano primo|giardino|taverna|soppalco|w\.?c)/i.test(p)) parts.push(p);
  }
  return parts.length ? clip(parts.join('; '), 400) : undefined;
}

function complianceFrom(text: string): Pick<AuctionDetails, 'compliance' | 'complianceNote'> {
  const bad = /(non conform\w*|difformit\w*|abus\w*|irregolarit\w* (?:urbanistic|edilizi|catastal)\w*|sanabil\w*|da sanare|condono)/i.exec(text);
  if (bad) return { compliance: 'DIFFORMITA', complianceNote: clip(text.slice(Math.max(0, bad.index - 40), bad.index + bad[0].length + 80), 180) };
  const ok = /(conforme alla planimetria|conformit[aà] (?:urbanistica|edilizia|catastale)|regolare (?:sotto il profilo )?(?:urbanistic|edilizi|catastal)\w*)/i.exec(text);
  if (ok) return { compliance: 'CONFORME', complianceNote: clip(text.slice(Math.max(0, ok.index - 40), ok.index + ok[0].length + 60), 160) };
  return {};
}

/** "Storico delle vendite | Data vendita | Prezzo base | 22/09/2026 | € 28.000,00 | 16/12/2026 | € 22.400,00" */
function historyFrom(cells: string[]): AuctionSale[] {
  const out: AuctionSale[] = [];
  const start = cells.findIndex((c) => /^(storico (?:delle )?vendite|vendite precedenti|esperimenti (?:di vendita )?precedenti|storico aste)$/i.test(c));
  if (start < 0) return out;
  for (let i = start + 1; i < Math.min(cells.length, start + 60); i++) {
    const c = cells[i];
    if (/^(data( vendita)?|prezzo( base)?|esito|tipo)$/i.test(c)) continue;
    const date = isoDate(c);
    if (!date) {
      if (out.length) break;
      continue;
    }
    const price = money(cells[i + 1]) ?? money(cells[i + 2]);
    if (price) {
      out.push({ date: date.slice(0, 10), basePrice: price });
      i += money(cells[i + 1]) !== undefined ? 1 : 2; // salta la cella del prezzo
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function extractAuctionDetails(html: string): AuctionDetails | null {
  const cells = cellsOf(html);
  const text = descriptionText(cells);
  const d: AuctionDetails = {};

  d.basePrice = money(after(cells, /prezzo base(?: d['’]asta)?/, isMoney));
  d.minOffer = money(after(cells, /(?:offerta minima|prezzo minimo|offerta minima ammissibile)/, isMoney));
  d.minRaise = money(after(cells, /(?:rialzo minimo(?: in caso di gara)?|rilancio minimo|valore in aumento in caso di gara|aumento minimo)/, isMoney));
  d.appraisalValue = money(after(cells, /(?:valore di stima|valore perizia|valore di perizia|prezzo di stima)/, isMoney));

  const dateLabel = /(?:data udienza|data (?:della )?vendita|data asta|inizio vendita|data e ora (?:della )?vendita|data inizio gara)/;
  for (let i = 0; i < cells.length; i++) {
    if (!new RegExp(`^${dateLabel.source}\\s*:?$`, 'i').test(cells[i])) continue;
    const v = isoDate(cells[i + 1], cells[i + 2]);
    if (v) {
      d.auctionDate = v;
      break;
    }
  }
  const deadlineCell = cells.findIndex((c) => /^termine (?:per la )?presentazione (?:delle )?(?:offerte|domand[ae])\s*:?$/i.test(c));
  if (deadlineCell >= 0) d.offerDeadline = isoDate(cells[deadlineCell + 1], cells[deadlineCell + 2]);

  d.saleType = after(cells, /(?:tipo di vendita|tipologia vendita|tipo vendita)/, (v) => /incanto|delegat|competitiv|telematic|sincron/i.test(v));
  d.saleMode = after(cells, /modalit[aà] (?:di )?vendita/, (v) => /telematic|sincron|asincron|mista|presenza/i.test(v));
  const court = after(cells, /tribunale/, (v) => /^[A-Za-zÀ-ÿ' ]{3,40}$/.test(v.replace(/^tribunale di\s+/i, '')));
  d.court = court ? court.replace(/^tribunale di\s+/i, '').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\B\w+/g, (w) => w.toLowerCase()) : undefined;
  d.procedureType = after(cells, /(?:tipo (?:di )?procedura|rito)/, (v) => v.length > 4 && v.length < 90 && !/^giudiziaria$/i.test(v));

  // numero di procedura: "Ruolo | 309 | / | 2021", "Procedura n.: | 1284/2024", "Proc. 92/2024", "RM-EI-309-2021"
  const ruolo = cells.findIndex((c) => /^ruolo:?$/i.test(c));
  if (ruolo >= 0 && /^\d+$/.test(cells[ruolo + 1] || '') && /^\d{4}$/.test(cells[ruolo + 3] || '')) d.procedure = `${cells[ruolo + 1]}/${cells[ruolo + 3]}`;
  if (!d.procedure) {
    const p = after(cells, /(?:procedura n\.?|procedura nr\.?|n\.? procedura|numero procedura|r\.?g\.?e\.?)/, (v) => /\d+\s*\/\s*\d{4}/.test(v));
    const m = p && /(\d+)\s*\/\s*(\d{4})/.exec(p);
    if (m) d.procedure = `${m[1]}/${m[2]}`;
  }
  if (!d.procedure) {
    const m = /(?:proc(?:edura)?\.?\s*(?:n\.?|nr\.?)?\s*|R\.?G\.?E\.?\s*(?:n\.?)?\s*)(\d{1,6})\s*\/\s*(\d{4})|[A-Z]{2}-E[IM]-(\d{1,6})-(\d{4})/i.exec(cells.join(' '));
    if (m) d.procedure = m[1] ? `${m[1]}/${m[2]}` : `${m[3]}/${m[4]}`;
  }
  d.lot = after(cells, /(?:lotto(?: nr\.?| n\.?)?|codice lotto)/, (v) => /^(?:lotto\s+)?(?:unico|\d{1,4}[a-z]?)$/i.test(v.trim()))?.replace(/^lotto\s+/i, '');
  d.judge = after(cells, /giudice(?: dell['’]esecuzione| delegato)?/, isName);
  const delegate = after(cells, /delegato alla vendita/, isName, 2);
  if (delegate) {
    const words = delegate.split(' ').filter((w) => isName(w) && !/^[A-Z0-9]{16}$/.test(w));
    // "Annamaria Celano Annamaria Celano" → una volta sola
    const half = words.length / 2;
    const same = words.length % 2 === 0 && words.slice(0, half).join(' ').toLowerCase() === words.slice(half).join(' ').toLowerCase();
    d.delegate = (same ? words.slice(0, half) : words).join(' ').slice(0, 60);
  }
  d.custodian = after(cells, /custode(?: giudiziario)?/, (v) => isName(v) || /s\.?r\.?l|i\.?v\.?g|istituto/i.test(v))?.slice(0, 80);
  const cat = /cat(?:egoria)?\.?\s*([A-F])\s*\/\s*(\d{1,2})\b/i.exec(cells.join(' '));
  if (cat) d.cadastralCategory = `${cat[1].toUpperCase()}/${cat[2]}`;

  const occ = occupancyFrom(cells, text);
  d.occupancy = occ.occupancy;
  d.occupancyNote = occ.note;
  d.liberationOrder = occ.liberation;
  Object.assign(d, conditionFrom(text), complianceFrom(text));
  d.layout = layoutFrom(text);

  const history = historyFrom(cells);
  if (history.length) {
    d.history = history;
    const current = d.basePrice ?? history[history.length - 1].basePrice;
    const first = history[0].basePrice;
    d.rounds = history.filter((h) => h.basePrice > current).length;
    if (first > current) d.reductionPct = Math.round(((first - current) / first) * 1000) / 10;
  }

  for (const k of Object.keys(d) as (keyof AuctionDetails)[]) if (d[k] === undefined) delete d[k];
  // senza prezzo base né data non è una scheda d'asta
  return d.basePrice || d.auctionDate ? d : null;
}
