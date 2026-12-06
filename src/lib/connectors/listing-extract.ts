import type { PropertyType } from '@prisma/client';
import { findExtraComune } from '../geo/regioni';

/**
 * Estrazione euristica dei dati di una singola scheda immobile dal testo HTML
 * (per i siti che non pubblicano dati Schema.org) e riconoscimento del comune
 * nella Città Metropolitana di Roma Capitale.
 */

export const ROMA_PROVINCE_COMUNI = [
  'Affile', 'Agosta', 'Albano Laziale', 'Allumiere', 'Anguillara Sabazia', 'Anticoli Corrado', 'Anzio',
  'Arcinazzo Romano', 'Ardea', 'Ariccia', 'Arsoli', 'Artena', 'Bellegra', 'Bracciano', 'Camerata Nuova',
  'Campagnano di Roma', 'Canale Monterano', 'Canterano', 'Capena', 'Capranica Prenestina', 'Carpineto Romano',
  'Casape', 'Castel Gandolfo', 'Castel Madama', 'Castel San Pietro Romano', 'Castelnuovo di Porto', 'Cave',
  'Cerreto Laziale', 'Cervara di Roma', 'Cerveteri', 'Ciampino', 'Ciciliano', 'Cineto Romano', 'Civitavecchia',
  'Civitella San Paolo', 'Colleferro', 'Colonna', 'Fiano Romano', 'Filacciano', 'Fiumicino', 'Fonte Nuova',
  'Formello', 'Frascati', 'Gallicano nel Lazio', 'Gavignano', 'Genazzano', 'Genzano di Roma', 'Gerano', 'Gorga',
  'Grottaferrata', 'Guidonia Montecelio', 'Jenne', 'Labico', 'Ladispoli', 'Lanuvio', 'Lariano', 'Licenza',
  'Magliano Romano', 'Mandela', 'Manziana', 'Marano Equo', 'Marcellina', 'Marino', 'Mazzano Romano', 'Mentana',
  'Monte Compatri', 'Monte Porzio Catone', 'Monteflavio', 'Montelanico', 'Montelibretti', 'Monterotondo',
  'Montorio Romano', 'Moricone', 'Morlupo', 'Nazzano', 'Nemi', 'Nerola', 'Nettuno', 'Olevano Romano',
  'Palestrina', 'Palombara Sabina', 'Percile', 'Pisoniano', 'Poli', 'Pomezia', 'Ponzano Romano', 'Riano',
  'Rignano Flaminio', 'Riofreddo', 'Rocca Canterano', 'Rocca di Cave', 'Rocca di Papa', 'Rocca Priora',
  'Rocca Santo Stefano', 'Roccagiovine', 'Roiate', 'Roma', 'Roviano', 'Sacrofano', 'Sambuci', 'San Cesareo',
  'San Gregorio da Sassola', 'San Polo dei Cavalieri', 'San Vito Romano', "Sant'Angelo Romano", "Sant'Oreste",
  'Santa Marinella', 'Saracinesco', 'Segni', 'Subiaco', 'Tivoli', 'Tolfa', 'Torrita Tiberina', 'Trevignano Romano',
  'Vallepietra', 'Vallinfreda', 'Valmontone', 'Velletri', 'Vicovaro', 'Vivaro Romano', 'Zagarolo',
];

// Nomi che sono anche parole comuni: valgono solo se compaiono in titolo o URL.
const AMBIGUOUS_COMUNI = new Set(['Cave', 'Colonna', 'Licenza', 'Mandela', 'Marino', 'Poli', 'Segni', 'Gorga', 'Jenne']);

// Zone di Roma e frazioni che identificano il comune di Roma anche senza la parola "Roma".
export const ROMA_ZONE = [
  'Centro Storico', 'Prati', 'Parioli', 'Trieste', 'Salario', 'Nuovo Salario', 'Flaminio', 'Monteverde', 'Trastevere',
  'EUR', 'Garbatella', 'Ostiense', 'San Giovanni', 'Appio Latino', 'Appio Tuscolano', 'Tuscolano', 'Pigneto',
  'San Lorenzo', 'Tiburtina', 'Montesacro', 'Talenti', 'Fleming', 'Cassia', 'Balduina', 'Aurelio', 'Boccea',
  'Laurentina', 'Cinecittà', 'Tor Bella Monaca', 'Ostia', 'Acilia', 'Infernetto', 'Casal Palocco', 'Axa',
  'Torrino', 'Magliana', 'Portuense', 'Marconi', 'Monteverde Nuovo', 'Bravetta', 'Primavalle', 'Torrevecchia',
  'Ottavia', 'Selva Candida', 'Casalotti', 'La Storta', 'Cesano', 'Labaro', 'Prima Porta', 'Val Melaina',
  'Serpentara', 'Bufalotta', 'Porta di Roma', 'Colle Salario', 'Settebagni', 'Ponte Mammolo', 'Rebibbia',
  'San Basilio', 'Casal Bertone', 'Centocelle', 'Alessandrino', 'Quarticciolo', 'Torre Maura', 'Torre Angela',
  'Giardinetti', 'Anagnina', 'Romanina', 'Morena', 'Capannelle', 'Appia Antica', 'Ardeatino', 'Tor Marancia',
  'Esquilino', 'Monti', 'Celio', 'Testaccio', 'Aventino', 'Nomentano', 'Africano', 'Vigna Clara', 'Ponte Milvio',
  'Della Vittoria', 'Mazzini', 'Trionfale', 'Monte Mario', 'Pineta Sacchetti', 'Gianicolense', 'Colli Portuensi',
  'Casetta Mattei', 'Lunghezza', 'Lunghezzina', 'Collatino', 'Prenestino', 'Quadraro', 'Don Bosco', 'Tor Vergata',
  'Spinaceto', 'Mezzocammino', 'Vitinia', 'Dragona', 'Ostia Antica', 'Castel Fusano', 'Fidene', 'Castel Giubileo',
  'Casal Boccone', 'Tor Sapienza', 'Ponte di Nona', 'Castelverde', 'Tor Tre Teste', 'Grottarossa', 'Tomba di Nerone',
  'Massimina', 'Casal Lumbroso', 'Ponte Galeria', 'Corviale', 'Trullo', "Tor de' Cenci", 'Mostacciano', 'Battistini',
  'Cornelia', 'Valle Aurelia', 'Colli Albani', 'Statuario', 'Quarto Miglio', 'Re di Roma', 'Furio Camillo',
  'Piazza Bologna', 'Bologna', 'Sallustiano', 'Castro Pretorio', 'Ludovisi', 'Pinciano', 'Giuliano Dalmata',
  'Cecchignola', 'Vigne Nuove', 'Città Giardino', 'Castel di Leva', 'Fonte Laurentina', 'Monte Sacro', 'Tufello',
  'Giustiniana', 'Olgiata', 'Isola Farnese', 'Borghesiana', 'Finocchio', 'Tor Pignattara', 'Torpignattara',
  'Villa Gordiani', 'Casilino', 'Prenestina', 'Tuscolana', 'Appia Nuova', 'San Paolo', 'Valco San Paolo',
  'Muratella', 'Casal del Marmo', 'Monte Spaccato', 'Santa Maria della Pietà', 'Casal Monastero', 'Settecamini',
  'Case Rosse', 'Tor Cervara', 'Pietralata', 'Portonaccio', 'Verano', 'Nomentana', 'Sacco Pastore', 'Jonio',
  'Conca d\'Oro', 'Vescovio', 'Villa Ada', 'Villa Borghese', 'Coppedè', 'Collina Fleming', 'Farnesina',
  'Camilluccia', 'Medaglie d\'Oro', 'Monti della Farnesina', 'Aurelia', 'Gregorio VII', 'Baldo degli Ubaldi',
  'Boccea', 'Torresina', 'Palmarola', 'Casalotti', 'Malagrotta', 'Massimilla', 'Santa Palomba', 'Trigoria',
  'Vallerano', 'Decima', 'Cinquina', 'Bel Poggio', 'Due Ponti', 'Saxa Rubra', 'Valle Muricana', 'Osteria Nuova',
];

// Zone il cui nome esiste anche in altre città (o è un nome di strada comune): valgono solo se compare "Roma".
const AMBIGUOUS_ZONES = new Set([
  'San Paolo', 'Valco San Paolo', 'Aurelia', 'Bologna', 'Piazza Bologna', 'Trieste', 'Cassia', 'Monti', 'Salario',
  'Flaminio', 'EUR', 'Marconi', 'Mazzini', 'Della Vittoria', 'San Giovanni', 'San Lorenzo', 'Africano', 'Jonio',
  'Nomentana', 'Prenestina', 'Tuscolana', 'Tiburtina', 'Ostiense', 'Appia Nuova', 'Cornelia', 'Decima', 'Axa',
  'Celio', 'Verano', 'Trionfale', 'Aventino', 'Centro Storico', 'Morena', 'Cesano', 'Fidene', 'Labaro', 'Monte Mario',
  'Laurentina', 'Boccea', 'Torresina', 'Due Ponti', 'Osteria Nuova', 'Case Rosse', 'Bel Poggio', 'Finocchio',
]);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’`]/g, ' ')
    // virgole, parentesi e trattini lunghi delimitano i campi: "Via del Casaletto (Monteverde)"
    .replace(/\s*[,()|;:–—]\s*/g, ' | ')
    .replace(/[-_/+.]/g, ' ')
    .replace(/\s+/g, ' ');
}

// Nomi brevi o varianti usati negli annunci → comune ufficiale
const COMUNE_ALIASES: Record<string, string> = {
  Campagnano: 'Campagnano di Roma',
  Genzano: 'Genzano di Roma',
  Guidonia: 'Guidonia Montecelio',
  Montecelio: 'Guidonia Montecelio',
  'Villanova di Guidonia': 'Guidonia Montecelio',
  'Setteville': 'Guidonia Montecelio',
  Montecompatri: 'Monte Compatri',
  Fontenuova: 'Fonte Nuova',
  'Tor Lupara': 'Fonte Nuova',
  'Santa Lucia di Mentana': 'Fonte Nuova',
  Castelnuovo: 'Castelnuovo di Porto',
  Trevignano: 'Trevignano Romano',
  Anguillara: 'Anguillara Sabazia',
  Palombara: 'Palombara Sabina',
  Fiano: 'Fiano Romano',
  Rignano: 'Rignano Flaminio',
  Albano: 'Albano Laziale',
  Gallicano: 'Gallicano nel Lazio',
  'Monte Porzio': 'Monte Porzio Catone',
  'Lido di Ostia': 'Roma',
  'Fregene': 'Fiumicino',
  'Focene': 'Fiumicino',
  'Torvaianica': 'Pomezia',
  'Lavinio': 'Anzio',
  'Marina di Ardea': 'Ardea',
  'Tor San Lorenzo': 'Ardea',
  'Cerenova': 'Cerveteri',
  'Marina di Cerveteri': 'Cerveteri',
  'Santa Severa': 'Santa Marinella',
  'Valle Martella': 'Zagarolo',
  'Colle Fiorito': 'Guidonia Montecelio',
  'Marco Simone': 'Guidonia Montecelio',
  'Pavona': 'Castel Gandolfo',
  'Cecchina': 'Albano Laziale',
  'Le Castella': 'Fiumicino',
};


const COMUNI_SORTED =[...ROMA_PROVINCE_COMUNI, ...Object.keys(COMUNE_ALIASES)].sort((a, b) => b.length - a.length);
const ZONE_SORTED = [...ROMA_ZONE].sort((a, b) => b.length - a.length);
// capoluoghi e città fuori da Roma e provincia e dalle regioni aperte (siti di reti nazionali)
const OUTSIDE_CITIES = [
  'Torino', 'Milano', 'Genova', 'Bologna', 'Venezia', 'Verona', 'Padova', 'Brescia', 'Bergamo', 'Como', 'Varese', 'Novara', 'Monza',
  'Parma', 'Modena', 'Reggio Emilia', 'Rimini', 'Ferrara', 'Ravenna', 'Bari', 'Lecce', 'Taranto', 'Brindisi', 'Foggia', 'Palermo',
  'Catania', 'Messina', 'Siracusa', 'Cagliari', 'Sassari', 'Olbia', 'Ancona', 'Pesaro', 'Trento', 'Bolzano', 'Udine', 'Vicenza',
  'Treviso', 'Frosinone', 'Viterbo', 'Rieti', 'Cosenza', 'Reggio Calabria', 'Potenza', 'Matera', 'Campobasso', 'Aosta',
  'La Spezia', 'Savona', 'Sanremo', 'Imperia', 'Alessandria', 'Cuneo', 'Asti', 'Lugano',
].sort((a, b) => b.length - a.length);

function findName(names: string[], haystack: string, skip?: Set<string>): string | undefined {
  // Vince la prima occorrenza nel testo (il titolo viene prima dell'URL); a parità, il nome più lungo.
  const h = ` ${normalize(haystack)} `;
  let best: { name: string; idx: number } | undefined;
  for (const n of names) {
    if (skip?.has(n)) continue;
    const needle = ` ${normalize(n)} `;
    let idx = h.indexOf(needle);
    while (idx >= 0) {
      // "Via Vittoria Colonna", "Piazza Marino": nome di strada, non comune/zona
      const before = h.slice(Math.max(0, idx - 40), idx);
      if (!/(via|viale|piazza|piazzale|largo|corso|vicolo|lungotevere|circonvallazione|strada|contrada)( [a-z]+){0,2}$/.test(before)) {
        if (!best || idx < best.idx) best = { name: n, idx };
        break;
      }
      idx = h.indexOf(needle, idx + 1);
    }
  }
  return best?.name;
}

export interface GeoDetection {
  comune?: string;
  quartiere?: string;
  /** comune riconosciuto nella Città Metropolitana di Roma */
  inRomaProvince: boolean;
  /** comune riconosciuto in un'area coperta: Roma e provincia o le regioni aperte (Toscana, Umbria, Abruzzo, Campania) */
  inArea: boolean;
  provincia?: string;
  regione?: string;
}

/**
 * Cerca prima in titolo e URL (fonti affidabili), poi nel testo vicino al titolo.
 * Roma e provincia hanno la precedenza; poi i comuni delle regioni aperte.
 */
export function detectGeo(primary: string, secondary = ''): GeoDetection {
  const resolve = (c?: string) => (c ? COMUNE_ALIASES[c] || c : c);
  let comune = resolve(findName(COMUNI_SORTED, primary));
  const zoneInPrimary = findName(ZONE_SORTED, primary);
  let quartiere = zoneInPrimary || findName(ZONE_SORTED, secondary);
  // Una zona da sola (es. "San Paolo") identifica Roma solo se la pagina nomina anche Roma
  // (evita casi come "Loiri Porto San Paolo").
  const mentionsRoma = / roma /.test(` ${normalize(`${primary} ${secondary}`)} `);
  if (!comune && quartiere && AMBIGUOUS_ZONES.has(quartiere) && !mentionsRoma) {
    quartiere = undefined;
  }
  // città fuori dalle aree coperte nel titolo/URL (reti nazionali): niente indovinelli dal resto del testo
  if (!comune && !zoneInPrimary && findName(OUTSIDE_CITIES, primary)) {
    return { inRomaProvince: false, inArea: false };
  }
  // comune delle regioni aperte nel titolo/URL, se non c'è né un comune né un quartiere (sicuro) di Roma
  if (!comune &&!(quartiere && zoneInPrimary === quartiere && (!AMBIGUOUS_ZONES.has(quartiere) || mentionsRoma))) {
    const extra = findExtraComune(primary);
    if (extra) return { comune: extra.nome, inRomaProvince: false, inArea: true, provincia: extra.provincia, regione: extra.regione };
  }
  if (!comune && quartiere) comune = 'Roma';
  if (!comune) comune = resolve(findName(COMUNI_SORTED, secondary, AMBIGUOUS_COMUNI));
  if (!comune) {
    const extra = findExtraComune(secondary);
    if (extra) return { comune: extra.nome, inRomaProvince: false, inArea: true, provincia: extra.provincia, regione: extra.regione };
  }
  return {
    comune,
    quartiere: comune === 'Roma' ? quartiere : undefined,
    inRomaProvince: Boolean(comune),
    inArea: Boolean(comune),
    ...(comune ? { provincia: 'RM', regione: 'Lazio' } : {}),
  };
}

// Tipologie riconoscibili nel testo: vince quella citata per prima (a parità di posizione, l'ordine dell'elenco).
// Es. "Abitazione con terreno" → appartamento, "Terreno con rustico" → terreno, "Attico in villa" → attico.
const TYPE_PATTERNS: [PropertyType, RegExp][] = [
  ['VILLINO', /\babitazion[ei]\s+in\s+villin/],
  ['ATTICO', /\battic/],
  ['VILLINO', /\bvillin/],
  ['VILLA', /\bvill(a|e)\b/],
  ['LOFT', /\bloft\b/],
  ['UFFICIO', /\buffic/],
  ['NEGOZIO', /\bnegoz|\blocal[ei] commercial|\bc\/1\b|\bbottega\b/],
  ['TERRENO', /\bterren[oi]\b|\bter\.\s*(agricol|residenzial|edificabil|industrial|commercial|artigianal)|\bappezzament|\blott[oi] edificabil|\barea edificabil|\bfondo (agricolo|rustico)/],
  ['STABILE', /\b(stabile|palazzina|cielo.?terra|terra.?cielo|hotel|albergo|struttura ricettiva)\b/],
  ['ALTRO', /\b(capannon|magazzin|garage|box auto|posto auto|laboratorio|deposito|c\/2|c\/6|autorimess|rimess|stall|scuderi|opific|tettoi)/],
  ['VILLINO', /\b(casa singola|casa indipendente|rustico|casale)\b/],
  ['APPARTAMENTO', /\b(appartament|abitazion|monolocal|bilocal|trilocal|quadrilocal|pentalocal|mansard|duplex|attico)/],
];

export function detectPropertyType(text: string): PropertyType {
  const t = text.toLowerCase();
  let best: { type: PropertyType; index: number } | null = null;
  for (const [type, re] of TYPE_PATTERNS) {
    const m = re.exec(t);
    if (m && (!best || m.index < best.index)) best = { type, index: m.index };
  }
  return best?.type ?? 'APPARTAMENTO';
}

const NAMED_ENTITIES: Record<string, string> = {
  euro: '€', nbsp: ' ', amp: '&', quot: '"', apos: "'", hellip: '…', ndash: '–', mdash: '—', lt: '<', gt: '>',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', deg: '°', middot: '·', bull: '•',
  agrave: 'à', aacute: 'á', egrave: 'è', eacute: 'é', igrave: 'ì', iacute: 'í', ograve: 'ò', oacute: 'ó', ugrave: 'ù', uacute: 'ú',
  Agrave: 'À', Egrave: 'È', Eacute: 'É', Igrave: 'Ì', Ograve: 'Ò', Ugrave: 'Ù', sup2: '²', times: '×', copy: '©', reg: '®',
};

/** Converte le entità HTML (anche doppie, es. "&amp;#8217;") nei caratteri corrispondenti. */
export function decodeEntities(s: string): string {
  let out = s;
  for (let i = 0; i < 3; i++) {
    const next = out
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
      .replace(/&([a-z][a-z0-9]{1,7});/gi, (m, name) => NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()] ?? m);
    if (next === out) break;
    out = next;
  }
  return out;
}

// Aste e preaste riconosciute dal testo, per gli annunci che arrivano da portali o agenzie (non da siti d'aste)
const AUCTION_TITLE = /(^\s*asta\b|\ball['’]\s?asta\b|\bin asta\b|\basta\s+(giudiziaria|immobiliare|telematica|fallimentare|pubblica)\b)/i;
const AUCTION_TEXT =
  /(\bvendita\s+(all['’]\s?asta|giudiziaria|telematica)\b|\b(immobile|appartamento|villa|unit[aà] immobiliare)\s+all['’]\s?asta\b|\basta\s+(giudiziaria|immobiliare|telematica|fallimentare)\b|\bbase\s+d['’]\s?asta\b|\besperimento\s+di\s+vendita\b|\bdelegat[oa]\s+alla\s+vendita\b|\bprocedura\s+(esecutiva|fallimentare|concorsuale)\b|\bcustode\s+giudiziario\b|\br\.?\s?g\.?\s?e\.?\s*n\.?\s*\d)/i;
const NOT_AUCTION = /(\bnon\s+(è|e'|si\s+tratta\s+di)\s+(un['’]\s?)?asta\b|\bno\s+aste\b|\bniente\s+aste\b|\bnessuna\s+asta\b)/i;
// preasta: acquisto dal debitore (o dalla banca) prima che l'immobile vada all'asta, di solito a saldo e stralcio
const PRE_AUCTION =
  /(\bpre[\s-]?ast[ae]\b|\bprima\s+(dell['’]\s?|che\s+(vada|finisca)\s+(all['’]\s?)?)asta\b|\bevitare\s+l['’]\s?asta\b|\bsaldo\s*(e|&|\/)?\s*stralcio\b|\bstralcio\s+del\s+debito\b|\b(in|con)\s+accordo\s+con\s+(la\s+banca|il\s+creditore|i\s+creditori|l['’]\s?istituto(\s+di\s+credito)?|la\s+societ[aà]\s+creditrice)\b|\bvendita\s+concordata\s+con\b|\bimmobil[ei]\s+(da|ex|provenient[ei]\s+da)\s+(npl|crediti\s+deteriorati|recupero\s+crediti)\b)/i;

/** Titolo con il prefisso [ASTA] o [PREASTA] se il testo dell'annuncio descrive una vendita all'asta o prima dell'asta. */
export function markAuctionTitle(title: string, description?: string | null): string {
  if (/^\[(ASTA|PREASTA)\]/i.test(title)) return title;
  const text = `${title}\n${description || ''}`;
  if (PRE_AUCTION.test(text)) return `[PREASTA] ${title.replace(/^\s*pre[\s-]?asta\s*[-–:]?\s+/i, '')}`;
  if (NOT_AUCTION.test(text)) return title;
  return AUCTION_TITLE.test(title) || AUCTION_TEXT.test(description || '') ? `[ASTA] ${title.replace(/^\s*asta\s*[-–:]?\s+/i, '')}` : title;
}

/** Testo pulito da salvare: entità convertite, tag rimossi, spazi compattati (a capo mantenuti). */
export function cleanText(s: string): string {
  return decodeEntities(s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|select)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<sup>\s*2\s*<\/sup>/gi, '²')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[​ ]/g, ' ')
    .replace(/\s+/g, ' ');
}

function parseEuro(raw: string): number | null {
  const cleaned = raw.replace(/\s/g, '').replace(/,\d{1,2}$/, '').replace(/[.,]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const EURO_RE =
  /(?:€\s*\.?\s*((?:\d{1,3}(?:[.\s]\d{3})+|\d{3,8})(?:,\d{1,2})?)|((?:\d{1,3}(?:\.\d{3})+|\d{4,8})(?:,\d{1,2})?)\s*(?:€|euro\b))/gi;

const RENT_AFTER_PRICE = /^\s*(?:\/\s*mese|al mese|mensil|\/mese|per mese|\/ mese)/i;

const CATEGORY_TITLE_RE =
  /^(nuove costruzioni|attici( e mansarde)?|box( e garage)?|garage|uffici|locali commerciali|negozi|ville( e villini)?|villette|case|appartamenti|terreni( edificabili| agricoli)?|immobili( commerciali)?|capannoni|magazzini|rustici( e casali)?|loft|monolocali|bilocali|trilocali|quadrilocali)\s+in\s+vendita\s+(a|ad|in)\b/i;

const GENERIC_H1 =
  /^(immobili|i nostri immobili|properties|propriet|risultati|annunci|archivi|case in|case e appartamenti|appartamenti in|ville in|cerca|ricerca|vendita immobili|immobili in|elenco|tutti gli immobili|nuove costruzioni$|la più grande|benvenut)/i;

export interface TextListing {
  title: string;
  price: number;
  surfaceSqm: number;
  rooms?: number;
  bathrooms?: number;
  description: string;
  propertyType: PropertyType;
  comune?: string;
  quartiere?: string;
  inRomaProvince: boolean;
  /** affitto: price è il canone mensile */
  contractType?: 'VENDITA' | 'AFFITTO';
}

/** Percorsi di contenuti editoriali o pagine agenzia: mai schede immobile. */
const NON_LISTING_PAGE_RE =
  /\/(blog|news|notizie|magazine|market-report|resources|risorse|guida|guide|articoli?|press|stampa|eventi|agenzi[ae]?(-immobiliar[ei])?(-[a-z0-9-]+)?|chi-siamo|lavora-con-noi)(\/|$)|\/agenzia-immobiliare-/i;

export type TextListingResult = { ok: true; listing: TextListing } | { ok: false; reason: string };

/** Oscura nomi di persone (delegati, custodi, giudici, referenti, debitori) dai testi salvati. */
const ci = (k: string) => k.replace(/^([a-z])/, (c) => `[${c}${c.toUpperCase()}]`);
const PERSON_NAME = "((?:[Dd]ott(?:\\.|ssa)?|[Aa]vv\\.?|[Nn]otaio|[Rr]ag\\.?|[Gg]eom\\.?|[Ii]ng\\.?|[Aa]rch\\.?|[Ss]ig\\.?(?:ra)?)\\s*)?(\\p{Lu}[\\p{L}'’]+(?:\\s+\\p{Lu}[\\p{L}'’]+){0,3})";

// Referenti da contattare (delegati, custodi, curatori, agenti): vengono estratti come contatti
const CONTACT_ROLE_RE = new RegExp(
  '\\b(' +
    [
      'delegat[oa](?: alla vendita)?',
      'professionista delegato',
      'custode(?: giudiziario)?',
      'curatore(?: fallimentare)?',
      'liquidatore(?: giudiziale)?',
      'gestore della vendita',
      'referente',
      'agente',
      'consulente',
    ]
      .map(ci)
      .join('|') +
    ')\\s*:?\\s*' +
    PERSON_NAME,
  'gu'
);

// Solo i nomi di debitori/esecutati vengono esclusi: non sono contatti e il Garante Privacy
// ne vieta la diffusione negli avvisi di vendita.
const DEBTOR_RE = new RegExp('\\b(' + ['debitor[ei]', 'esecutat[oi]'].map(ci).join('|') + ')\\s*:?\\s*' + PERSON_NAME, 'gu');

export function removeDebtorNames(s: string): string {
  return s.replace(DEBTOR_RE, '$1: [non pubblicabile]');
}

/** Referenti da contattare (delegati, custodi, curatori...) con telefono ed email vicini al nome. */
export function extractContactsStructured(text: string): { role: string; name: string; phone?: string; email?: string }[] {
  const out: { role: string; name: string; phone?: string; email?: string }[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(CONTACT_ROLE_RE)) {
    const role = m[1].charAt(0).toUpperCase() + m[1].slice(1);
    const name = `${m[2] || ''}${m[3]}`.trim();
    if (/^(immobiliare|vendita|della|del|il|la)$/i.test(m[3])) continue;
    const after = text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 250);
    const phone = after.match(/(?:tel\.?|telefono|cell\.?|cellulare|mobile)?\s*:?\s*((?:\+39\s?)?(?:0\d{1,3}|3\d{2})[\s./-]?\d{3,4}[\s./-]?\d{2,4}(?:[\s./-]?\d{2,3})?)/i)?.[1];
    const email = after.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0];
    const key = `${role}|${name}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ role, name, phone: phone?.trim(), email });
  }
  return out.slice(0, 5);
}

/** Referenti in forma testuale (riga "Contatti:" della descrizione). */
export function extractContacts(text: string): string[] {
  return extractContactsStructured(text).map((c) =>
    [`${c.role}: ${c.name}`, c.phone ? `tel. ${c.phone}` : null, c.email ? `email ${c.email}` : null].filter(Boolean).join(', ')
  );
}

export function isRentalUrlOrTitle(s: string): boolean {
  return /(affitt|locazion|\/rent\b|for-rent|in-affitto|\/affitto\/)/i.test(s);
}

/**
 * Estrae una scheda dal testo della pagina. Ritorna ok:false se la pagina non sembra
 * una singola scheda in vendita (archivi, affitti, dati mancanti).
 */
export function extractListingFromHtml(html: string, pageUrl: URL): TextListingResult {
  // Alcuni temi hanno più H1 (es. "Risultati di ricerca" + titolo scheda): si usa il primo non generico.
  const h1All = Array.from(html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi));
  const h1Text = (m: RegExpMatchArray) => decodeEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const h1Match = h1All.find((m) => h1Text(m).length >= 6 && !GENERIC_H1.test(h1Text(m))) || h1All[0];
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const title = decodeEntities((h1Match?.[1] || ogTitle || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

  if (!title || title.length < 6) return { ok: false, reason: 'titolo assente' };
  if (pageUrl.pathname.replace(/\/(index\.\w+)?$/, '') === '') return { ok: false, reason: 'home page' };
  if (NON_LISTING_PAGE_RE.test(pageUrl.pathname) || /^(agenzia|agenzie|filiale|ufficio di)\b/i.test(title)) {
    return { ok: false, reason: 'articolo/pagina agenzia' };
  }
  if (GENERIC_H1.test(title) || CATEGORY_TITLE_RE.test(title) || /\b\d+\s+(risultati|annunci|immobili|proposte)\b/i.test(title)) {
    return { ok: false, reason: 'pagina elenco' };
  }
  if (/\b(copia|copy)\s*$/i.test(title)) return { ok: false, reason: 'bozza duplicata' };
  // affitti: si tengono (richiesta di Vito), con il canone mensile come prezzo
  let isRent = isRentalUrlOrTitle(pageUrl.pathname) || isRentalUrlOrTitle(title);

  // Testo a partire dall'H1 (escludendo <head>, menu e header): limita anche gli annunci correlati in fondo.
  const bodyIdx = Math.max(0, html.search(/<body/i));
  const h1Idx = h1Match?.index ?? -1;
  const windowText = htmlToText(h1Idx >= 0 ? html.slice(h1Idx) : html.slice(bodyIdx)).slice(0, 6000);
  const beforeTitle = h1Idx > bodyIdx ? htmlToText(html.slice(bodyIdx, h1Idx)).slice(-350) : '';

  // Aste: solo piena proprietà al 100% (niente quote parziali, nuda proprietà, diritti di superficie)
  const quota = title.match(/quota\s+(?:pari\s+)?(?:al|a|del)\s+(\d{1,3})\s*%|quota\s+(?:pari\s+)?(?:a|di)\s+(\d+)\s*\/\s*(\d+)/i);
  if (quota) {
    const pct = quota[1] ? Number(quota[1]) : (Number(quota[2]) / Number(quota[3])) * 100;
    if (pct < 100) return { ok: false, reason: `quota parziale (${Math.round(pct)}%)` };
  }
  // (anche nelle prime righe della scheda: le aste spesso lo indicano solo nella descrizione)
  const metaForRights =
    html.match(/<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+content=["']([^"']+)["']/i)?.[1] || '';
  const rightsText = `${title} ${decodeEntities(metaForRights)} ${htmlToText(html.slice(Math.max(0, h1Match?.index ?? 0))).slice(0, 700)}`;
  // la nuda proprietà si tiene (marcata nella descrizione); si scartano diritto di superficie e vendita del solo usufrutto
  const bareOwnership = /nuda[\s-]+propriet/i.test(rightsText);
  if (/diritto di superfic?i?e/i.test(rightsText)) return { ok: false, reason: 'diritto parziale' };
  if (!bareOwnership && /usufrutto/i.test(rightsText)) return { ok: false, reason: 'diritto parziale' };

  // Pagina elenco: molti prezzi diversi già nella parte alta della pagina
  EURO_RE.lastIndex = 0;
  const topPrices = new Set<number>();
  // (solo subito sotto il titolo: gli "annunci simili" più in basso non contano)
  for (const m of windowText.slice(0, 800).matchAll(EURO_RE)) {
    const v = parseEuro(m[1] || m[2]);
    if (v && v >= 20000) topPrices.add(v);
  }
  if (topPrices.size >= 4) return { ok: false, reason: 'pagina elenco (più prezzi)' };

  // Annunci già venduti
  const head = windowText.slice(0, 1200);
  if (/\bVENDUT[OA]\b|\bSOLD\b|\bAFFITTAT[OA]\b|(stato|status)\s*:?\s*(vendut|affittat)/.test(head) || /\*+\s*vendut|\bjust sold\b/i.test(head)) {
    return { ok: false, reason: 'venduto' };
  }

  // Prezzo: prima un valore etichettato "Prezzo", altrimenti il PRIMO importo dopo il titolo.
  let price: number | null = null;
  let afterPrice = '';
  const labeled = windowText.match(
    /(?:prezzo|canone(?:\s+(?:mensile|di locazione|d['’]affitto))?)(?:\s+(?:immobile|di vendita|richiesto|dell['’]avviso|base(?: d['’]asta| di vendita)?))?\s*(?:€\s*:|:)?\s*(€\s*\.?\s*[\d.\s]+(?:,\d{1,2})?|[\d.]+(?:,\d{1,2})?\s*€|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?)/i
  );
  if (labeled) {
    price = parseEuro(labeled[1].replace('€', ''));
    afterPrice = windowText.slice((labeled.index ?? 0) + labeled[0].length, (labeled.index ?? 0) + labeled[0].length + 20);
  } else {
    // primo importo che non sia spese condominiali, rata mutuo o prezzo al mq
    EURO_RE.lastIndex = 0;
    let first: RegExpExecArray | null = null;
    let cand: RegExpExecArray | null;
    while ((cand = EURO_RE.exec(windowText))) {
      const ctxBefore = windowText.slice(Math.max(0, cand.index - 30), cand.index).toLowerCase();
      const ctxAfter = windowText.slice(cand.index + cand[0].length, cand.index + cand[0].length + 12).toLowerCase();
      if (/(spese|condomin|rata|mutuo|riscaldament|imu|tasse|caparra)/.test(ctxBefore)) continue;
      if (/^\s*(\/\s*m|al m|a m|mq|\/mq)/.test(ctxAfter)) continue;
      first = cand;
      break;
    }
    // Prezzo "nudo" subito sotto il titolo (es. "140.000 Piano: 2 Superficie: 66")
    const bare = windowText
      .slice(title.length, title.length + 250)
      .match(/(?:^|\s)(\d{1,3}(?:\.\d{3}){1,2})(?:,\d{2})?(?=\s|$)/);
    // Alcuni temi mostrano il prezzo nell'intestazione, subito prima dell'H1
    let beforePrice: RegExpExecArray | null = null;
    if (beforeTitle) {
      EURO_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = EURO_RE.exec(beforeTitle))) beforePrice = m;
    }
    if (bare && (!first || (bare.index ?? 0) + title.length < first.index)) {
      price = parseEuro(bare[1]);
      afterPrice = windowText.slice(title.length + (bare.index ?? 0) + bare[0].length).slice(0, 20);
    } else if (first && !(beforePrice && first.index > 800)) {
      price = parseEuro(first[1] || first[2]);
      afterPrice = windowText.slice(first.index + first[0].length, first.index + first[0].length + 20);
    } else if (beforePrice) {
      // il primo € dopo il titolo è lontano (annunci correlati): vale quello in intestazione
      price = parseEuro(beforePrice[1] || beforePrice[2]);
      afterPrice = beforeTitle.slice(beforePrice.index + beforePrice[0].length, beforePrice.index + beforePrice[0].length + 20);
    }
  }
  if (RENT_AFTER_PRICE.test(afterPrice)) isRent = true;
  if (!price) return { ok: false, reason: 'prezzo non trovato' };
  const landPage = detectPropertyType(title) === 'TERRENO' || /\/terren[oi]\//i.test(pageUrl.pathname);
  if (isRent) {
    if (landPage) return { ok: false, reason: 'affitto di terreno' };
    // canone mensile: da 150 € (stanze, box) a 50.000 € (immobili di pregio, negozi)
    if (price < 150 || price > 50000) return { ok: false, reason: `canone fuori scala (${price})` };
  } else if (price < (landPage ? 3000 : 20000) || price > 30000000) {
    // i terreni agricoli possono costare poche migliaia di euro
    return { ok: false, reason: `prezzo fuori scala (${price})` };
  }

  // Superficie: etichettata, altrimenti il primo "NN mq" non riferito a terrazzi/balconi/giardini.
  let surface: number | null = null;
  const surfLabeled = windowText.match(
    /(?:superficie|metri quadr[ai]ti?|metri quadri|mq commerciali|dimensione(?: immobile)?|sup\.?\s*commerciale|area|mq)\s*(?:commerciale|commerciali|coperta|totale|lorda|calpestabile|immobile)?\s*:?\s*(\d{2,4}(?:[.,]\d+)?)\s*(?:mq|m²|m2|m 2|metri)?/i
  );
  if (surfLabeled) surface = Math.round(Number(surfLabeled[1].replace(',', '.')));
  if (!surface || surface < 15) {
    for (const m of windowText.matchAll(/(\d{2,4})(?:[.,]\d+)?\s*(?:mq|m²|m2|m 2|metri quadr)/gi)) {
      const before = windowText.slice(Math.max(0, (m.index ?? 0) - 25), m.index).toLowerCase();
      if (/(terrazz|balcon|giardin|cantin|box|posto auto|corte|lastrico|soffitt|esterna|area esterna|terreno|parco|cortile)/.test(before)) continue;
      surface = Number(m[1]);
      break;
    }
  }
  const metaDescRaw =
    html.match(/<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+content=["']([^"']+)["']/i)?.[1] || '';
  if (!surface || surface < 15) {
    // es. Tecnocasa: "2 locali, 208 Mq ca., € 150.000" solo nella meta description
    const md = decodeEntities(metaDescRaw).match(/(\d{2,4})\s*(?:mq|m²|m2)\b/i);
    if (md) surface = Number(md[1]);
  }
  // terreni: superfici grandi ("20.000 mq", "2,5 ettari", "1 ha")
  const isLand = detectPropertyType(title) === 'TERRENO' || /\/terren[oi]\//i.test(pageUrl.pathname);
  if (isLand) {
    const ha = windowText.match(/(\d+(?:[.,]\d+)?)\s*(?:ettar[io]|ha)\b/i);
    const bigSqm = windowText.match(/(\d{1,3}(?:\.\d{3})+|\d{5,7})\s*(?:mq|m²|m2|metri quadr)/i);
    if (ha) surface = Math.round(Number(ha[1].replace(/\./g, '').replace(',', '.')) * 10000);
    else if (bigSqm) surface = Number(bigSqm[1].replace(/\./g, ''));
  }
  if (!surface || surface < 15 || surface > (isLand ? 5_000_000 : 10000)) return { ok: false, reason: 'superficie non trovata' };
  // Coerenza prezzo/superficie (terreni esclusi): evita prezzi o mq presi dal campo sbagliato
  const sqmPrice = price / surface;
  // affitti: canone al mq al mese tra 1 € e 300 €
  if (isRent && (sqmPrice < 1 || sqmPrice > 300)) return { ok: false, reason: `canone incoerente (€${sqmPrice.toFixed(1)}/mq al mese)` };
  if (!isRent && !isLand && (sqmPrice < 200 || sqmPrice > 25000)) {
    return { ok: false, reason: `dati incoerenti (€${Math.round(sqmPrice)}/mq)` };
  }

  const roomsM = windowText.match(/(\d{1,2})\s*(?:locali|vani)\b|(?:locali|vani)\s*:?\s*(\d{1,2})\b/i);
  const bathM = windowText.match(/(\d)\s*bagn[oi]\b|bagn[oi]\s*:?\s*(\d)\b/i);

  let description = removeDebtorNames(
    decodeEntities(metaDescRaw).replace(/\s+/g, ' ').trim() || windowText.slice(0, 600)
  );
  const contacts = extractContacts(windowText);

  // Aste giudiziarie: prezzo base, offerta minima, tribunale, procedura, data
  const isAuction =
    /(^|\.)ast[ae]|fallco|vendite?pubblich|giudiziari/i.test(pageUrl.hostname + pageUrl.pathname) ||
    /prezzo base|offerta minima|prezzo minimo|asta giudiziaria/i.test(windowText.slice(0, 3000));
  let auctionInfo: string | undefined;
  if (isAuction) {
    const num = (re: RegExp) => {
      const m = windowText.match(re);
      return m ? parseEuro(m[1]) : null;
    };
    const minOffer = num(/(?:offerta minima|prezzo minimo)\s*(?:€\s*:|:)?\s*€?\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{4,8})/i);
    const tribunale = windowText.match(/trib(?:unale|\.)\s+(?:di\s+)?([A-Z][a-zà-ù]+(?:\s[A-Z][a-zà-ù]+)?)/)?.[1];
    const proc = windowText.match(/(?:proc(?:edura)?\.?|r\.?g\.?e\.?)\s*(?:n\.?|nr\.?)?\s*(\d{1,6}\s*\/\s*\d{4})/i)?.[1];
    const date = windowText.match(
      /(?:data (?:dell['’])?(?:asta|vendita|gara|esperimento)|vendita (?:il|del)|asta (?:il|del)|inizio gara)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4}(?:\s*(?:ore|alle)?\s*\d{1,2}[:.]\d{2})?)/i
    )?.[1];
    auctionInfo = [
      'ASTA GIUDIZIARIA',
      `prezzo base €${price.toLocaleString('it-IT')}`,
      minOffer ? `offerta minima €${minOffer.toLocaleString('it-IT')}` : null,
      tribunale ? `Tribunale di ${tribunale}` : null,
      proc ? `proc. ${proc.replace(/\s/g, '')}` : null,
      date ? `data asta ${date}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    description = `${auctionInfo}. ${description}`;
  }
  if (bareOwnership && !/nuda[\s-]+propriet/i.test(description)) description = `NUDA PROPRIETÀ (con usufrutto). ${description}`;
  if (contacts.length) description = `${description}\nContatti: ${contacts.join(' | ')}`;

  // Titoli catastali lunghi (aste): si tronca prima dei dati catastali
  let shortTitle = title
    .split(/[;,]?\s*(?=censit|identificat|distint|riportat|foglio\b|fg\.|al catasto)/i)[0]
    .replace(/^quota\s+pari\s+al\s+100\s*%\s+del\s+diritto\s+di\s+piena\s+propriet[aà]\s+(su(?:ll['’])?\s*)?/i, '')
    .trim();
  if (shortTitle.length > 120) shortTitle = `${shortTitle.slice(0, 117).trim()}…`;
  if (isAuction) shortTitle = `[ASTA] ${shortTitle}`;

  const geo = detectGeo(`${title} ${decodeURIComponent(pageUrl.pathname)}`, windowText.slice(0, 1500));
  // Tipologia dichiarata nella scheda ("Tipo di immobile: Attico", "Tipologia: villino") ha priorità sul titolo
  const labeledType =
    windowText.match(/(?:tipo di immobile|tipologia(?: immobile)?|categoria)\s*:?\s*([a-zà-ù/ ]{3,30})/i)?.[1] || '';

  return {
    ok: true,
    listing: {
      // titoli generici ("Bilocale in vendita"): si aggiunge la località
      title: (geo.comune && !normalize(shortTitle).includes(normalize(geo.quartiere || geo.comune))
        ? `${shortTitle} - ${geo.quartiere ? `${geo.quartiere}, ` : ''}${geo.comune}`
        : shortTitle
      ).slice(0, 160),
      price,
      surfaceSqm: surface,
      rooms: roomsM ? Number(roomsM[1] || roomsM[2]) : undefined,
      bathrooms: bathM && Number(bathM[1] || bathM[2]) > 0 ? Number(bathM[1] || bathM[2]) : undefined,
      description: description.slice(0, 2000),
      propertyType: isLand ? 'TERRENO' : detectPropertyType(`${labeledType} ${title}`),
      comune: geo.comune,
      quartiere: geo.quartiere,
      inRomaProvince: geo.inArea, // area coperta (Roma e provincia o regioni aperte)
      contractType: isRent ? 'AFFITTO' : 'VENDITA',
    },
  };
}
