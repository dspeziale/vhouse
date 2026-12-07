import comuniData from '../../data/italia-comuni.json';

/**
 * Comuni delle aree aperte oltre a Roma e provincia: resto del Lazio (FR, LT, RI, VT), Toscana, Umbria, Abruzzo, Campania (elenco ISTAT).
 * Ogni comune: nome, sigla provincia, regione, codice catastale, popolazione.
 */
export interface ComuneInfo {
  nome: string;
  provincia: string;
  regione: string;
  codiceCatastale: string;
  popolazione: number;
  /** centro approssimativo [lat, lon] (zona OMI centrale più ampia), se disponibile */
  center?: [number, number];
}

export const EXTRA_REGIONI = comuniData.regioni as string[];

const EXTRA: ComuneInfo[] = (comuniData.comuni as unknown as [string, string, string, string, number, [number, number]?][]).map(
  ([nome, provincia, regione, codiceCatastale, popolazione, center]) => ({ nome, provincia, regione, codiceCatastale, popolazione, ...(center ? { center } : {}) })
);

const BY_NAME = new Map(EXTRA.map((c) => [c.nome.toLowerCase(), c]));

/** Sigle delle province per regione (per i filtri). */
export const PROVINCE_BY_REGIONE: Record<string, string[]> = {};
for (const c of EXTRA) {
  const list = (PROVINCE_BY_REGIONE[c.regione] ||= []);
  if (!list.includes(c.provincia)) list.push(c.provincia);
}
// Lazio: Roma e provincia (elenco a parte) più Frosinone, Latina, Rieti e Viterbo dall'elenco dei comuni
PROVINCE_BY_REGIONE.Lazio = ['RM', ...(PROVINCE_BY_REGIONE.Lazio || []).filter((p) => p !== 'RM')];

export function extraComune(nome?: string | null): ComuneInfo | undefined {
  return nome ? BY_NAME.get(nome.toLowerCase()) : undefined;
}

/** Provincia e regione di un comune: Roma e provincia (Lazio, RM) o le regioni aperte; altrimenti nulla. */
export function areaOf(comune: string | null | undefined, romaProvince: readonly string[]): { provincia: string; regione: string } | null {
  if (!comune) return null;
  if (romaProvince.some((c) => c.toLowerCase() === comune.toLowerCase())) return { provincia: 'RM', regione: 'Lazio' };
  const c = extraComune(comune);
  return c ? { provincia: c.provincia, regione: c.regione } : null;
}

// nomi che sono anche parole comuni ("prato", "massa", "lettere", "vasto"…) o molto corti: valgono solo scritti con la maiuscola
const CASE_SENSITIVE = new Set(
  ['Prato', 'Massa', 'Vasto', 'Meta', 'Calci', 'Lettere', 'Rio', 'Ponte', 'Liberi', 'Tufo', 'Ocre', 'Lauro', 'Atri', 'Ari', 'Opi', 'Cesa', 'Buti', 'Zeri', 'Gioi', 'Stio', 'Latina', 'Norma', 'Posta', 'Fondi', 'Marta', 'Acuto', 'Sora', 'Orte', 'Farnese', 'Canino', 'Supino', 'Piglio', 'Serrone', 'Esperia', 'Fumone'].concat(
    EXTRA.filter((c) => !/[\s'-]/.test(c.nome) && c.nome.length <= 4).map((c) => c.nome)
  )
);

// comuni che sono anche parole d'uso negli annunci ("quarto piano", "scala B", "parete", "marmo di Carrara", "ponte")
const WORD_COMUNI = new Set([
  'Quarto', 'Scala', 'Parete', 'Ponte', 'Carrara', 'Lettere',
  // Lazio fuori provincia di Roma: "a norma", "posta elettronica", "fondi", "acuto", "Palazzo Farnese", "Capodimonte" (Napoli)…
  'Norma', 'Posta', 'Fondi', 'Marta', 'Acuto', 'Sora', 'Orte', 'Supino', 'Piglio', 'Serrone', 'Esperia', 'Fumone', 'Ripi', 'Canino', 'Farnese',
  'Latera', 'Pofi', 'Pico', 'Arce', 'Cori', 'Itri', 'Nepi', 'Blera', 'Labro', 'Capodimonte', 'Patrica', 'Aquino', 'Cervaro', 'Ausonia', 'Atina',
]);

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// nomi più lunghi prima: "Castellammare di Stabia" prima di "Castellammare"
const PATTERNS = [...EXTRA]
  .sort((a, b) => b.nome.length - a.nome.length)
  .map((c) => ({
    c,
    // parole separate da spazi, trattini o apostrofi ("Isola del Gran Sasso d'Italia", "Castellammare-di-Stabia")
    re: new RegExp(
      `(^|[^\\p{L}])(${strip(c.nome)
        .split(/[\s'’`-]+/)
        .filter(Boolean)
        .map(esc)
        .join("[\\s'’`-]*")})(?=$|[^\\p{L}])`,
      CASE_SENSITIVE.has(c.nome) ? 'gu' : 'giu'
    ),
  }));

// "via Napoli", "piazza Firenze", "corso Siena": nomi di strada, non il comune dell'immobile
const STREET_BEFORE = /(via|viale|v\.le|piazza|piazzale|p\.zza|largo|corso|vicolo|lungotevere|circonvallazione|strada|contrada|borgo|salita|ponte|porta|stazione|uscita|casello|autostrada|direzione)\s+((di|del|della|dei|de|da|a)\s+)?$/i;

/** Comune delle regioni aperte citato nel testo: vince la prima occorrenza (a parità, il nome più lungo). */
export function findExtraComune(text: string): ComuneInfo | undefined {
  if (!text) return undefined;
  const t = strip(text);
  let best: { c: ComuneInfo; idx: number; len: number } | undefined;
  for (const { c, re } of PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
      const idx = m.index + m[1].length;
      // "Quarto piano", "Scala B", "Parete attrezzata", "Carrara" (marmo): valgono solo con un contesto di luogo
      const wordOk =
        !WORD_COMUNI.has(c.nome) ||
        /(^|[\s,(])(a|ad|in|comune di|zona|loc\.?|località|localita|provincia di)\s+$/i.test(t.slice(Math.max(0, idx - 20), idx)) ||
        /^\S+\s*\(\s*[A-Z]{2}\s*\)/.test(t.slice(idx, idx + 30));
      // e solo con la maiuscola, non seguiti da una parola minuscola ("a Scala chiusa")
      const wordShape = !WORD_COMUNI.has(c.nome) || (/^[A-Z]/.test(t.slice(idx, idx + 1)) && !/^\S+\s+[a-zà-ù]/.test(t.slice(idx, idx + 40)));
      if (wordOk && wordShape && !STREET_BEFORE.test(t.slice(Math.max(0, idx - 40), idx))) {
        if (!best || idx < best.idx || (idx === best.idx && m[2].length > best.len)) best = { c, idx, len: m[2].length };
        break;
      }
    }
  }
  return best?.c;
}
