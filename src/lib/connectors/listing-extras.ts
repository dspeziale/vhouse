import { htmlToText } from './listing-extract';

/**
 * Dati "di contorno" di un annuncio che servono sempre (richieste di Vito):
 * - metri quadri di giardino, terrazzo, balconi, box, cantina, posto auto…;
 * - spese condominiali (riportate al mese);
 * - servizi e dotazioni (piscina, impianti sportivi, portiere, camino…);
 * - le scritte dell'annuncio ("in trattativa", "venduto", "just sold", "in esclusiva", "ribassato"…).
 */
export interface ListingExtras {
  areas?: Record<string, number>;
  condoFees?: { monthly: number; text: string };
  amenities?: string[];
  labels?: string[];
}

const AREA_LABELS: [string, RegExp][] = [
  ['giardino', /giardin[oi](?:\s+(?:privato|esclusivo|condominiale|di proprietà))?/],
  ['terrazzo', /terrazz[oaie]|terrazzin[oi]/],
  ['balconi', /balcon[ei]|balconcin[oi]/],
  ['box', /box(?:\s+auto)?|garage|autorimessa/],
  ['posto auto', /posto auto|posti auto/],
  ['cantina', /cantin[ae]/],
  ['soffitta', /soffitt[ae]/],
  ['lastrico solare', /lastrico(?:\s+solare)?/],
  ['corte', /corte|cortile/],
  ['portico', /portic[oi]|veranda/],
  ['taverna', /taverna/],
  ['mansarda', /mansard[ae]/],
  ['terreno', /terreno|appezzamento/],
  ['parco condominiale', /parco(?:\s+condominiale)?|area verde/],
];

// servizi e dotazioni: chiave mostrata → come si scrive negli annunci
const AMENITIES: [string, RegExp][] = [
  ['piscina', /piscin[ae]/],
  ['impianti sportivi', /impiant[oi] sportiv[oi]|campo (?:da |di )?(?:tennis|calcetto|padel|basket|golf)|campi sportivi/],
  ['palestra', /palestra/],
  ['portiere', /portier[ea]|portineria|portierato|servizio di portineria|custode (?:dello stabile|condominiale)/],
  ['vigilanza', /vigilanza|videosorveglianza/],
  ['parco condominiale', /parco condominiale|giardino condominiale|area verde condominiale/],
  ['area giochi', /area giochi|parco giochi/],
  ['camino', /camin[oi]|caminetto|termocamino/],
  ['idromassaggio', /idromassaggio|jacuzzi|vasca whirlpool/],
  ['sauna', /sauna|bagno turco/],
  ['aria condizionata', /aria condizionata|climatizzat|condizionatori/],
  ['allarme', /allarme|antifurto/],
  ['domotica', /domotic/],
  ['fotovoltaico', /fotovoltaic|pannelli solari/],
  ['pianoforte', /pianoforte/],
  ['vista mare', /vista mare/],
  ['vista panoramica', /vista panoramica|panoramic[oa]|vista aperta/],
  ['ascensore', /ascensore/],
  ['arredato', /\barredat[oa]\b/],
  ['riscaldamento autonomo', /riscaldamento autonomo/],
  ['doppi servizi', /doppi servizi/],
];

// scritte da riportare sulla scheda: etichetta → come si scrive
export const LABELS: [string, RegExp][] = [
  // maiuscolo o formule da bollino: "viene venduto arredato" non vuol dire venduto
  ['VENDUTO', /\bVENDUT[OA]\b|\b[Jj]ust [Ss]old\b|\bJUST SOLD\b|\bSOLD\b|\b[Ss]old [Oo]ut\b|(?:[Ss]tato|STATO|[Ss]tatus)\s*:?\s*[Vv]endut[oa]/],
  ['AFFITTATO', /\bAFFITTAT[OA]\b|\b(?:stato|status)\s*:?\s*affittat[oa]|\bjust rented\b|\bRENTED\b/],
  ['IN TRATTATIVA', /\b(in trattativa|trattativa in corso|under offer|sotto proposta|proposta accettata|offerta accettata)\b/i],
  ['COMPROMESSO', /\b(compromesso firmato|preliminare firmato|in fase di rogito)\b/i],
  ['RISERVATO', /\b(RISERVAT[OA]|OPZIONAT[OA]|opzionat[oa])\b/],
  ['PREZZO RIBASSATO', /\b(prezzo ribassato|ribassat[oa]|prezzo ridotto|price reduced|nuovo prezzo)\b/i],
  ['NOVITÀ', /\b(novità|nuova acquisizione|appena arrivato|nuovo in vendita)\b/i],
  ['IN ESCLUSIVA', /\b(in esclusiva|ESCLUSIVA)\b/],
  ['TRATTABILE', /\btrattabil[ei]\b/i],
  ['URGENTE', /\b(urgente|vendita urgente)\b/i],
  ['LIBERO SUBITO', /\b(libero subito|subito libero|libero al rogito)\b/i],
  ['AFFITTATO (A REDDITO)', /\b(a reddito|attualmente locat[oa]|con inquilino)\b/i],
];

const SQM = String.raw`(\d{1,3}(?:\.\d{3})|\d{1,6})(?:[.,]\d+)?\s*(?:mq|m²|m2|metri quadr\w*)`;

/** Metri quadri accessori: "giardino di 200 mq", "terrazzo 30 mq", "120 mq di giardino". */
export function extractAreas(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  const lower = text.toLowerCase();
  for (const m of lower.matchAll(new RegExp(SQM, 'g'))) {
    const value = Number(m[1].replace(/\./g, ''));
    if (!value || value > 200000) continue;
    const before = lower.slice(Math.max(0, (m.index ?? 0) - 40), m.index);
    const after = lower.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 30);
    let label: string | undefined;
    // "120 mq di giardino" → vale l'etichetta subito dopo
    for (const [k, re] of AREA_LABELS) {
      if (new RegExp(String.raw`^\s*(?:circa\s+)?(?:di|del|ad uso|a uso|adibit[oi] a)?\s*(?:${re.source})`).test(after)) {
        label = k;
        break;
      }
    }
    // "giardino di 200 mq" → l'etichetta più vicina prima del numero
    if (!label) {
      let bestPos = -1;
      for (const [k, re] of AREA_LABELS) {
        for (const lm of before.matchAll(new RegExp(re.source, 'g'))) {
          const pos = lm.index ?? -1;
          // tra etichetta e numero non deve esserci un altro numero di mq o un punto
          const between = before.slice(pos + lm[0].length);
          if (pos > bestPos && !/\d{2,}\s*(mq|m²|m2)|[.;]\s/.test(between)) {
            bestPos = pos;
            label = k;
          }
        }
      }
    }
    if (label && out[label] === undefined) out[label] = value;
  }
  return out;
}

/** Spese condominiali riportate al mese ("spese condominiali 150 €/mese", "spese condominiali annue: 1.800 €"). */
export function extractCondoFees(text: string): ListingExtras['condoFees'] {
  const m = text.match(
    /(spese (?:di )?condomini(?:ali|o)|oneri condominiali|condominio)\s*(mensili|annue|annuali|al mese|all['’]anno)?\s*:?\s*(?:circa\s+)?(?:€|euro|eur)?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?\s*(?:€|euro|eur)?\s*(\/\s*mese|\/\s*anno|al mese|all['’]anno|mensili|annue|annuali|annui|mensile|annuale)?/i
  );
  if (!m) {
    if (/(spese condominiali|condominio)\s*:?\s*(nessuna|assenti|zero|non presenti|0\s*€)/i.test(text)) return { monthly: 0, text: 'nessuna' };
    return undefined;
  }
  const amount = Number(m[3].replace(/\./g, ''));
  if (!amount || amount > 20000) return undefined;
  const period = `${m[2] || ''} ${m[4] || ''}`.toLowerCase();
  const yearly = /ann|anno/.test(period) || (!/mes/.test(period) && amount >= 1200);
  const monthly = Math.round(yearly ? amount / 12 : amount);
  if (monthly > 3000) return undefined;
  return { monthly, text: m[0].replace(/\s+/g, ' ').trim().slice(0, 80) };
}

export function extractAmenities(text: string): string[] {
  const lower = text.toLowerCase();
  return AMENITIES.filter(([, re]) => re.test(lower)).map(([k]) => k);
}

/** Scritte nella parte alta della scheda (dove stanno i "bollini" dell'annuncio). */
export function extractLabels(headText: string): string[] {
  const out = LABELS.filter(([, re]) => re.test(headText)).map(([k]) => k);
  // "a reddito" (immobile con inquilino, in vendita) non è "affittato"
  return out.filter((l) => !(l === 'AFFITTATO' && out.includes('AFFITTATO (A REDDITO)')));
}

/**
 * Tutti gli extra da una pagina-scheda. Le scritte si cercano solo vicino al titolo
 * (menu e annunci correlati in fondo pagina hanno le loro scritte: "Venduti", "Novità"…).
 */
export function extractListingExtras(html: string): ListingExtras | undefined {
  const h1 = html.search(/<h1[\s>]/i);
  const body = Math.max(0, html.search(/<body/i));
  const start = h1 >= 0 ? h1 : body;
  const main = htmlToText(html.slice(start)).slice(0, 8000);
  const before = h1 > body ? htmlToText(html.slice(body, h1)).slice(-250) : '';
  const head = `${before} ${main.slice(0, 700)}`;
  const extras: ListingExtras = {};
  const areas = extractAreas(main);
  if (Object.keys(areas).length) extras.areas = areas;
  const fees = extractCondoFees(main);
  if (fees) extras.condoFees = fees;
  const amenities = extractAmenities(main);
  if (amenities.length) extras.amenities = amenities;
  const labels = extractLabels(head);
  if (labels.length) extras.labels = labels;
  return Object.keys(extras).length ? extras : undefined;
}

/** Stato commerciale che le scritte indicano. */
export function statusFromLabels(labels: string[] | undefined): 'SOLD' | 'RENTED' | 'UNDER_OFFER' | undefined {
  if (!labels?.length) return undefined;
  if (labels.includes('VENDUTO')) return 'SOLD';
  if (labels.includes('AFFITTATO')) return 'RENTED';
  if (labels.includes('IN TRATTATIVA') || labels.includes('COMPROMESSO') || labels.includes('RISERVATO')) return 'UNDER_OFFER';
  return undefined;
}
