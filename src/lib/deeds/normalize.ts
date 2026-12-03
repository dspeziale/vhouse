import crypto from 'node:crypto';
import { parseEuro } from '@/lib/omi';

/** Campi riconosciuti in un file di atti di compravendita. */
export const DEED_FIELDS = [
  { key: 'deedDate', label: 'Data atto', required: true },
  { key: 'address', label: 'Indirizzo (via e civico)', required: false },
  { key: 'civic', label: 'Civico (se in colonna separata)', required: false },
  { key: 'comune', label: 'Comune', required: false },
  { key: 'cap', label: 'CAP', required: false },
  { key: 'zone', label: 'Zona / quartiere', required: false },
  { key: 'surfaceSqm', label: 'Superficie mq', required: false },
  { key: 'rooms', label: 'Vani / locali', required: false },
  { key: 'cadastralCategory', label: 'Categoria catastale', required: false },
  { key: 'floor', label: 'Piano', required: false },
  { key: 'price', label: 'Prezzo', required: true },
  { key: 'notes', label: 'Note', required: false },
] as const;

export type DeedField = (typeof DEED_FIELDS)[number]['key'];
/** sourceId: codice univoco dell'atto nella fonte (non mostrato nell'abbinamento colonne) */
export type DeedRow = Partial<Record<DeedField | 'sourceId', string>>;

export interface NormalizedDeed {
  fingerprint: string;
  deedDate: Date;
  address: string | null;
  street: string | null;
  civic: string | null;
  comune: string;
  cap: string | null;
  zone: string | null;
  surfaceSqm: number | null;
  rooms: number | null;
  cadastralCategory: string | null;
  floor: string | null;
  price: number;
  pricePerSqm: number | null;
  notes: string | null;
}

export const normText = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

// tipi di area di circolazione (anche abbreviati): non servono per riconoscere la via
const STREET_TYPE_WORDS = [
  'circonvallazione', 'lungotevere', 'passeggiata', 'piazzale', 'traversa', 'vicolo', 'piazza', 'viale', 'largo', 'corso', 'strada', 'salita', 'clivo', 'borgo',
  'p zza', 'p za', 'p le', 'l go', 'c so', 'v le', 'circ', 'lgo', 'pza', 'ple', 'cso', 'vle', 'vic', 'str', 'lgt', 'via', 'v',
];
// le forme più lunghe prima: "v le" non deve fermarsi a "v"
const STREET_TYPES = new RegExp(`^(${STREET_TYPE_WORDS.join('|')})\\s+`);

/** "V.le Giulio Cesare, 12/A" → { street: "giulio cesare", civic: "12a" } */
export function splitAddress(address: string, civicCol?: string | null): { street: string | null; civic: string | null } {
  let t = normText(address.replace(/\b(roma|rm|italia)\b.*$/i, ''));
  // il CAP non fa parte della via
  t = t.replace(/\b00\d{3}\b/g, ' ').replace(/\s+/g, ' ').trim();
  const lungo = t.startsWith('lungotevere ') || t.startsWith('lgt ');
  const keepPrefix = lungo ? 'lungotevere ' : '';
  t = t.replace(STREET_TYPES, '');
  let civic = civicCol ? normText(civicCol).replace(/\s+/g, '') : null;
  const m = /^(.*?)(?:\s+n)?\s+(\d+)(?:\s([a-z])\b)?(?:\s.*)?$/.exec(t);
  if (m && m[1].length >= 2) {
    t = m[1];
    civic = civic || `${m[2]}${m[3] || ''}`;
  }
  const street = `${keepPrefix}${t}`.trim();
  return { street: street.length >= 2 ? street : null, civic: civic || null };
}

/** Date in formato 15/03/2026, 15-03-26, 2026-03-15 o numero seriale di Excel. */
export function parseItalianDate(v: string | undefined): Date | null {
  if (!v) return null;
  const s = v.trim();
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s);
  if (m) {
    const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1])));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // solo mese e anno, come nella consultazione dei valori dichiarati dell'Agenzia delle Entrate: "03/2026", "marzo 2026"
  m = /^(\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return new Date(Date.UTC(Number(m[2]), Number(m[1]) - 1, 15));
  const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  m = /^([a-zà]{3})[a-zà]*\.?\s+(\d{4})$/i.exec(s);
  if (m && MONTHS.includes(m[1].toLowerCase())) return new Date(Date.UTC(Number(m[2]), MONTHS.indexOf(m[1].toLowerCase()), 15));
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    // seriale Excel (giorni dal 30/12/1899)
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return d.getUTCFullYear() > 1990 ? d : null;
  }
  return null;
}

function num(v: string | undefined): number | null {
  if (!v) return null;
  const n = parseEuro(v.replace(/m[q²2]|mq\.?/gi, '').trim());
  return n;
}

/** Riga del file → atto normalizzato, o il motivo per cui è stata scartata. */
export function normalizeDeedRow(row: DeedRow): { deed?: NormalizedDeed; skip?: string } {
  const deedDate = parseItalianDate(row.deedDate);
  if (!deedDate) return { skip: 'data mancante o non valida' };
  const price = num(row.price);
  if (!price || price < 1000) return { skip: 'prezzo mancante' };
  const surfaceSqm = num(row.surfaceSqm);
  const rooms = num(row.rooms);
  const address = row.address?.trim() || null;
  const { street, civic } = address ? splitAddress(address, row.civic) : { street: null, civic: row.civic?.trim() || null };
  const cap = /\b(\d{5})\b/.exec(row.cap || address || '')?.[1] ?? null;
  const comune = row.comune?.trim() ? row.comune.trim().replace(/\s+/g, ' ') : 'Roma';
  // con un codice dell'atto (es. id della consultazione AdE) l'impronta è il codice: atti diversi con stessi mese, prezzo e mq restano distinti
  const fingerprint = crypto
    .createHash('sha1')
    .update(
      row.sourceId?.trim()
        ? `src|${row.sourceId.trim()}`
        : [deedDate.toISOString().slice(0, 10), normText(comune), street || '', civic || '', Math.round(price), Math.round(surfaceSqm || 0)].join('|')
    )
    .digest('hex');
  return {
    deed: {
      fingerprint,
      deedDate,
      address,
      street,
      civic,
      comune: comune.toLowerCase() === 'rm' ? 'Roma' : comune,
      cap,
      zone: row.zone?.trim() || null,
      surfaceSqm: surfaceSqm && surfaceSqm >= 5 && surfaceSqm < 20000 ? surfaceSqm : null,
      rooms: rooms && rooms < 50 ? rooms : null,
      cadastralCategory: row.cadastralCategory?.trim().toUpperCase().replace(/\s+/g, '') || null,
      floor: row.floor?.trim() || null,
      price: Math.round(price),
      pricePerSqm: surfaceSqm && surfaceSqm >= 5 ? Math.round(price / surfaceSqm) : null,
      notes: row.notes?.trim() || null,
    },
  };
}
