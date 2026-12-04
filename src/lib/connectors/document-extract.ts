import { decodeEntities } from './listing-extract';

/**
 * Documenti allegati a una scheda d'asta: perizia, avviso di vendita, ordinanza, planimetrie
 * e ogni altro allegato pubblicato dal portale. Si salvano i link ai file originali
 * (non le copie): restano sempre quelli ufficiali e aggiornati.
 */
export type ListingDocumentType =
  | 'PERIZIA'
  | 'AVVISO'
  | 'ORDINANZA'
  | 'PLANIMETRIA'
  | 'FOTO'
  | 'APE'
  | 'SPESE'
  | 'RELAZIONE'
  | 'ALTRO';

export interface ListingDocument {
  type: ListingDocumentType;
  label: string; // es. "Perizia", "Perizia integrativa", "Planimetria 2"
  fileName?: string;
  url: string;
}

export const AUCTION_HOST_RE = /(^|\.)(astegiudiziarie|fallcoaste|asteannunci|astalegale|pvp\.giustizia|reteaste|asteinvista|astebook)/i;

const FILE_RE = /\.(pdf|p7m|docx?|rtf|xlsx?|zip|odt)(?=$|[?#/])/i;
const ATTACHMENT_PATH_RE = /\/allegat[oi]\//i;

// PDF del portale che non riguardano il lotto (listini, certificazioni, moduli generici)
const GENERIC_RE =
  /\/resources\/|\/allegati\/asteannunci\/|listino|fac-?simile|blockchain|certiquality|certificazione_iso|iso[_ -]?\d{4,5}|agcm|rating|privacy|cookie|registro_gestori|condizioni[-_ ]generali|termini|manuale|tutorial|guida[-_ ]|brochure|firma_digitale/i;

const TYPES: [ListingDocumentType, RegExp, string][] = [
  ['PERIZIA', /perizi|stima|ctu\b|elaborato peritale/i, 'Perizia'],
  ['AVVISO', /avviso|bando/i, 'Avviso di vendita'],
  ['ORDINANZA', /ordinanza|delega|decreto|provvedimento/i, 'Ordinanza di vendita'],
  ['PLANIMETRIA', /planimetri|pianta|elaborato grafico|catastal/i, 'Planimetria'],
  ['FOTO', /foto|immagin|rilievo fotografico/i, 'Documentazione fotografica'],
  ['APE', /\bape\b|attestato|energetic/i, 'Attestato energetico (APE)'],
  ['SPESE', /spese|condomini|oneri/i, 'Spese condominiali'],
  ['RELAZIONE', /relazione|notaril|ipotecari|visura|accesso[-_ ]atti|regolamento|contratto|locazione/i, 'Relazione / atti'],
];

function classify(text: string): { type: ListingDocumentType; base: string } {
  for (const [type, re, base] of TYPES) if (re.test(text)) return { type, base };
  return { type: 'ALTRO', base: 'Documento' };
}

function fileNameOf(url: URL): string {
  const segs = url.pathname.split('/').filter(Boolean);
  // astegiudiziarie: /allegato/<nome-file>/<id lotto>
  const seg = [...segs].reverse().find((s) => /\.[a-z0-9]{2,4}$/i.test(s)) || segs[segs.length - 1] || '';
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

export function extractListingDocuments(html: string, pageUrl: URL): ListingDocument[] {
  const found: { url: URL; text: string }[] = [];
  const add = (href: string, text: string) => {
    if (!href || /^(javascript|mailto|tel|#)/i.test(href)) return;
    try {
      const url = new URL(decodeEntities(href).trim(), pageUrl);
      url.pathname = url.pathname.replace(/\/{2,}/g, '/');
      found.push({ url, text });
    } catch {
      // link non valido
    }
  };

  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]{0,8000}?)<\/a>/gi)) {
    const href = m[1].match(/href=["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    const title = m[1].match(/title=["']([^"']+)["']/i)?.[1] || '';
    const text = decodeEntities(m[2].replace(/<svg[\s\S]*?<\/svg>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    add(href, text || decodeEntities(title));
  }
  // dati strutturati (es. "contentUrl" nei JSON-LD)
  for (const m of html.matchAll(/"(?:contentUrl|url|href|file)"\s*:\s*"([^"]+\.(?:pdf|p7m|docx?|zip))"/gi)) {
    add(m[1].replace(/\\\//g, '/'), '');
  }

  const docs: ListingDocument[] = [];
  const seen = new Set<string>();
  const counters = new Map<string, number>();
  for (const { url, text } of found) {
    const fileName = fileNameOf(url);
    const isFile = FILE_RE.test(url.pathname);
    const isAttachment = ATTACHMENT_PATH_RE.test(url.pathname);
    if (!isFile && !isAttachment) continue;
    const full = `${url.pathname} ${text}`;
    if (GENERIC_RE.test(full)) continue;
    // immagini: solo le planimetrie (le foto restano sul portale)
    const isImage = /\.(jpe?g|png|webp|gif)(?=$|[?#/])/i.test(url.pathname);
    if (isImage && !/planimetri|pianta/i.test(full)) continue;

    const key = url.origin + url.pathname.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const { type, base } = classify(`${text} ${fileName}`);
    // etichetta: il testo del portale se è descrittivo, altrimenti il tipo
    const descriptive = text && text.length <= 60 && !FILE_RE.test(text) && !/^(scarica|download|apri|vedi|pdf)$/i.test(text);
    let label = descriptive ? text.charAt(0).toUpperCase() + text.slice(1) : base;
    if (type !== 'ALTRO' && descriptive && text.length < 4) label = base;
    if (/^(avviso|ordinanza|planimetria|pianta del bene)$/i.test(label) || label.includes('_')) label = base;
    const n = (counters.get(label) || 0) + 1;
    counters.set(label, n);
    docs.push({ type, label: n > 1 ? `${label} ${n}` : label, fileName, url: url.toString() });
    if (docs.length >= 40) break;
  }

  const order: ListingDocumentType[] = ['PERIZIA', 'AVVISO', 'ORDINANZA', 'PLANIMETRIA', 'APE', 'SPESE', 'RELAZIONE', 'FOTO', 'ALTRO'];
  return docs.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
}
