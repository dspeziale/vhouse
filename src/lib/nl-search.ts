import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { parseRequest, describeRequest, MUST_HAVE, type ParsedRequest } from '@/lib/client-request';
import { scoreMatch, type BuyerCriteria, type MatchProperty, type MatchReason } from '@/lib/buyer-match';
import { MATCH_PROPERTY_SELECT, zoneMunicipi, type MatchPropertyRow } from '@/lib/buyer-matching-service';
import { getOmiZone, omiZonesForStreet } from '@/lib/omi-zones';
import { ROMA_PROVINCE_COMUNI, ROMA_ZONE } from '@/lib/connectors/listing-extract';
import { ROMA_ZONES } from '@/lib/roma-zones';

/**
 * Ricerca a parole ("chat"): "un attico a Roma nord sotto 700k con 3 camere", "appartamentino con giardino sotto 250k sulla Cassia".
 * Solo regole, nessun servizio di intelligenza artificiale: si riusa l'interprete delle richieste dei clienti (client-request)
 * e il punteggio di compatibilità degli abbinamenti (buyer-match), con in più:
 *  - macro-zone di Roma (nord, sud, est, ovest, centro) → municipi;
 *  - strade ("sulla Cassia", "via Tuscolana") → zone OMI attraversate dalla strada;
 *  - diminutivi e tagli ("appartamentino", "casetta", "piccolo") → appartamento piccolo;
 *  - conversazione: i messaggi successivi modificano la ricerca ("e con il box?", "sotto 300k invece", "senza ascensore", "ricomincia").
 */

export interface ChatCriteria {
  contract: 'VENDITA' | 'AFFITTO';
  propertyTypes: string[];
  minRooms: number | null;
  minBudget: number | null;
  maxBudget: number | null;
  minSqm: number | null;
  maxSqm: number | null;
  zones: string[];
  areas: string[];
  streets: { name: string; zones: string[] }[];
  mustHave: string[];
  onlyPrivate: boolean;
  auctions: boolean;
}

export const EMPTY_CRITERIA: ChatCriteria = {
  contract: 'VENDITA',
  propertyTypes: [],
  minRooms: null,
  minBudget: null,
  maxBudget: null,
  minSqm: null,
  maxSqm: null,
  zones: [],
  areas: [],
  streets: [],
  mustHave: [],
  onlyPrivate: false,
  auctions: false,
};

// macro-zone di Roma come le intendono le agenzie (per municipio)
const AREAS: Record<string, { label: string; municipi: string[] }> = {
  centro: { label: 'Roma centro', municipi: ['Municipio I'] },
  nord: { label: 'Roma nord', municipi: ['Municipio II', 'Municipio III', 'Municipio XV'] },
  est: { label: 'Roma est', municipi: ['Municipio IV', 'Municipio V', 'Municipio VI'] },
  sud: { label: 'Roma sud', municipi: ['Municipio VII', 'Municipio VIII', 'Municipio IX', 'Municipio X'] },
  ovest: { label: 'Roma ovest', municipi: ['Municipio XI', 'Municipio XII', 'Municipio XIII', 'Municipio XIV'] },
};
const AREA_RE = /\broma[\s-]*(nord[\s-]*(?:est|ovest)?|sud[\s-]*(?:est|ovest)?|est|ovest|centro)\b|\b(zona|quadrante|area)\s+(nord|sud|est|ovest|centro)\b|\b(centro storico)\b/gi;

function areasOf(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(AREA_RE)) {
    const raw = (m[1] || m[3] || (m[4] ? 'centro' : '')).toLowerCase().replace(/[\s-]+/g, ' ').trim();
    // "nord est" → nord ed est
    for (const part of raw.split(' ')) if (AREAS[part]) out.add(part);
  }
  return [...out];
}

const strip = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Strade citate: "sulla Cassia", "via Tuscolana", "viale Marconi", "lungo la Salaria". */
function streetsOf(text: string): { name: string; zones: string[] }[] {
  const t = strip(text).replace(/[^a-z0-9' ]+/g, ' ');
  const out: { name: string; zones: string[] }[] = [];
  const re = /\b(?:sulla|sulle|sul|lungo la|lungo|via|viale|v\.le|piazza|largo|corso|circonvallazione)\s+((?:[a-z']+\s*){1,4})/g;
  for (const m of t.matchAll(re)) {
    const words = m[1].trim().split(/\s+/);
    // la sequenza più lunga che è una via conosciuta ("appia nuova" prima di "appia")
    for (let n = Math.min(4, words.length); n >= 1; n--) {
      const key = words.slice(0, n).join(' ');
      if (key.length < 4) continue;
      const zones = omiZonesForStreet(key);
      if (zones.length) {
        if (!out.some((s) => s.name === key)) out.push({ name: key, zones });
        break;
      }
    }
  }
  return out;
}

const SMALL_RE = /\b(appartamentin[oi]|casett[ae]|monolocalin[oi]|piccol[oa] appartament[oi]|appartament[oi] piccol[oi]|mini appartament[oi]|pied[\s-]?a[\s-]?terre)\b/i;

let zoneCache: { at: number; names: string[] } | null = null;
async function knownZones(): Promise<string[]> {
  if (zoneCache && Date.now() - zoneCache.at < 3600_000) return zoneCache.names;
  // quartieri di Roma (file dei quartieri + zone salvate) e comuni della provincia
  const locs = await prisma.location.findMany({ select: { name: true } }).catch(() => [] as { name: string }[]);
  const names = [...new Set([...ROMA_ZONE, ...ROMA_ZONES.map((z) => z.name), ...locs.map((l) => l.name), ...ROMA_PROVINCE_COMUNI])];
  zoneCache = { at: Date.now(), names };
  return names;
}

const isReset = (t: string) => /^\s*(ricomincia|nuova ricerca|reset|da capo|azzera|cancella tutto)\b/i.test(t);

/**
 * Interpreta un messaggio. Con `previous` è un affinamento della ricerca precedente: i criteri detti ora sostituiscono
 * i vecchi, le caratteristiche si aggiungono ("e con il box"), "senza X" le toglie; una nuova tipologia o zona
 * senza "anche" sostituisce quella di prima.
 */
export async function interpret(text: string, previous?: ChatCriteria | null): Promise<{ criteria: ChatCriteria; understood: string[]; leftover: string }> {
  const fresh = isReset(text) || !previous;
  const src = fresh ? EMPTY_CRITERIA : previous!;
  const base: ChatCriteria = { ...src, mustHave: [...src.mustHave], zones: [...src.zones], areas: [...src.areas], streets: [...src.streets], propertyTypes: [...src.propertyTypes] };
  const clean = text.replace(/(\d)\s*-\s*(\d)/g, '$1 - $2').replace(/\balemo\b/gi, 'almeno');
  const p: ParsedRequest = parseRequest(clean, await knownZones());
  const understood: string[] = [];
  const also = /\b(anche|pure|oppure|o anche)\b/i.test(text);

  if (p.contract) base.contract = p.contract;
  if (p.propertyTypes.length) base.propertyTypes = also ? [...new Set([...base.propertyTypes, ...p.propertyTypes])] : p.propertyTypes;
  if (SMALL_RE.test(clean)) {
    if (!base.propertyTypes.includes('APPARTAMENTO')) base.propertyTypes = also ? [...base.propertyTypes, 'APPARTAMENTO'] : ['APPARTAMENTO'];
    if (!p.maxSqm && !p.minSqm) base.maxSqm = 70;
    understood.push('appartamento piccolo (fino a 70 m²)');
  }
  if (p.minRooms !== null) base.minRooms = p.minRooms;
  if (p.maxBudget !== null) base.maxBudget = p.maxBudget;
  if (p.minBudget !== null) base.minBudget = p.minBudget;
  if (p.maxBudget !== null && p.minBudget === null && !fresh && base.minBudget && base.minBudget > p.maxBudget) base.minBudget = null;
  if (p.maxSqm !== null) base.maxSqm = p.maxSqm;
  if (p.minSqm !== null) base.minSqm = p.minSqm;
  if (p.onlyPrivate) base.onlyPrivate = true;
  if (p.auctions) base.auctions = true;

  // caratteristiche: "senza ascensore" / "anche senza box" toglie, il resto si aggiunge
  for (const f of MUST_HAVE) {
    const re = new RegExp(String.raw`\b(senza|non serve|non importa|niente)\s+(?:il |la |lo |l'|un |una )?(?:${f.re.source})`, 'i');
    if (re.test(clean)) base.mustHave = base.mustHave.filter((k) => k !== f.key);
  }
  for (const k of p.mustHave) {
    const f = MUST_HAVE.find((x) => x.key === k)!;
    const neg = new RegExp(String.raw`\b(senza|non serve|non importa|niente)\s+(?:il |la |lo |l'|un |una )?(?:${f.re.source})`, 'i');
    if (!neg.test(clean) && !base.mustHave.includes(k)) base.mustHave.push(k);
  }

  // dove: macro-zone, strade, quartieri e comuni (una nuova indicazione di luogo sostituisce la precedente, salvo "anche")
  const areas = areasOf(clean);
  const streets = streetsOf(clean);
  const streetWords = new Set(streets.flatMap((s) => s.name.split(' ')));
  const zones = p.zones.filter((z) => strip(z) !== 'roma' && !streetWords.has(strip(z)));
  if (areas.length || streets.length || zones.length) {
    if (!also) {
      base.areas = [];
      base.streets = [];
      base.zones = [];
    }
    base.areas = [...new Set([...base.areas, ...areas])];
    for (const s of streets) if (!base.streets.some((x) => x.name === s.name)) base.streets.push(s);
    base.zones = [...new Set([...base.zones, ...zones])];
  }
  return { criteria: base, understood, leftover: p.leftover };
}

/** Riassunto leggibile dei criteri. */
export function describe(c: ChatCriteria): string {
  const zones = [...c.areas.map((a) => AREAS[a]?.label || a), ...c.streets.map((s) => `sulla ${s.name.replace(/\b\w/g, (x) => x.toUpperCase())}`), ...c.zones];
  const parts = [
    describeRequest({
      contract: c.contract,
      propertyTypes: c.propertyTypes,
      minRooms: c.minRooms,
      minBudget: c.minBudget,
      maxBudget: c.maxBudget,
      minSqm: c.minSqm,
      maxSqm: c.maxSqm,
      zones,
      mustHave: c.mustHave,
      isInvestor: false,
    }),
  ];
  if (c.onlyPrivate) parts.push('solo privati');
  if (c.auctions) parts.push('anche aste');
  return parts.filter(Boolean).join(' · ');
}

export interface ChatResult {
  property: MatchPropertyRow;
  score: number;
  reasons: MatchReason[];
}

/** Immobili che rispondono ai criteri, dal più compatibile. */
export async function searchByCriteria(c: ChatCriteria, limit = 30): Promise<{ total: number; items: ChatResult[]; relaxed: boolean }> {
  const municipi = c.areas.flatMap((a) => AREAS[a]?.municipi || []);
  const omiZones = [...new Set(c.streets.flatMap((s) => s.zones))];
  const where: Prisma.PropertyWhereInput = {
    status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] },
    contractType: c.contract,
    isDemoData: false,
  };
  const and: Prisma.PropertyWhereInput[] = [];
  if (!c.auctions) and.push({ NOT: { title: { startsWith: '[ASTA]' } } });
  if (c.onlyPrivate) where.advertiserType = 'PRIVATO';
  if (c.propertyTypes.length) {
    const types = new Set(c.propertyTypes);
    if (types.has('APPARTAMENTO')) ['ALTRO'].forEach((t) => types.add(t));
    if (types.has('VILLA') || types.has('VILLINO')) ['VILLA', 'VILLINO'].forEach((t) => types.add(t));
    where.propertyType = { in: [...types] } as Prisma.EnumPropertyTypeFilter;
  }
  const loc: Prisma.PropertyWhereInput[] = [];
  if (municipi.length) loc.push({ comune: 'Roma', municipio: { in: municipi } });
  if (omiZones.length) loc.push({ comune: 'Roma', omiZone: { in: omiZones } });
  for (const z of c.zones) loc.push({ quartiere: { contains: z, mode: 'insensitive' } }, { comune: { equals: z, mode: 'insensitive' } }, { zona: { contains: z, mode: 'insensitive' } });
  if (loc.length) and.push({ OR: loc });
  if (c.maxSqm) and.push({ surfaceSqm: { lte: c.maxSqm } });
  const featureFilter: Record<string, boolean> = {};
  for (const k of c.mustHave) {
    const f = MUST_HAVE.find((x) => x.key === k);
    if (f?.feature) featureFilter[f.feature] = true;
  }

  // ricerca per strada: l'annuncio trovato solo per zona OMI deve avere un quartiere coerente con la zona
  // (alcuni annunci hanno una zona OMI sbagliata, es. Portonaccio segnato in una zona della Cassia)
  const zoneWords = new Set(
    omiZones.flatMap((code) => {
      const z = getOmiZone(code);
      return strip(`${z?.quartiere || ''} ${z?.name || ''}`).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    })
  );
  const onTheStreet = (p: { omiZone: string | null; quartiere: string | null; municipio: string | null; comune: string; zona: string | null }) => {
    if (!omiZones.length || !p.omiZone || !omiZones.includes(p.omiZone)) return true;
    if (municipi.includes(p.municipio || '') || c.zones.some((z) => strip(`${p.quartiere} ${p.comune} ${p.zona}`).includes(strip(z)))) return true;
    if (!p.quartiere) return true;
    return strip(p.quartiere).split(/[^a-z0-9]+/).some((w) => w.length >= 4 && zoneWords.has(w));
  };

  const run = async (strict: boolean) => {
    const w: Prisma.PropertyWhereInput = { ...where, AND: [...and] };
    // stretta: prezzo, superficie e dotazioni come richiesti; larga: tolleranze degli abbinamenti (prezzo +10%, ecc.)
    if (c.maxBudget) (w.AND as Prisma.PropertyWhereInput[]).push({ price: { lte: Math.round(c.maxBudget * (strict ? 1 : 1.1)) } });
    if (c.minBudget) (w.AND as Prisma.PropertyWhereInput[]).push({ price: { gte: Math.round(c.minBudget * (strict ? 1 : 0.9)) } });
    if (c.minSqm) (w.AND as Prisma.PropertyWhereInput[]).push({ surfaceSqm: { gte: Math.floor(c.minSqm * (strict ? 1 : 0.9)) } });
    if (c.minRooms && strict) (w.AND as Prisma.PropertyWhereInput[]).push({ OR: [{ rooms: { gte: c.minRooms } }, { rooms: null }] });
    if (strict && Object.keys(featureFilter).length) (w.AND as Prisma.PropertyWhereInput[]).push({ features: featureFilter });
    const found = await prisma.property.findMany({ where: w, select: { ...MATCH_PROPERTY_SELECT, omiZone: true }, orderBy: { createdAt: 'desc' }, take: 600 });
    return found.filter(onTheStreet);
  };

  let rows = await run(true);
  let relaxed = false;
  if (!rows.length) {
    rows = await run(false);
    relaxed = rows.length > 0;
  }
  const criteria: BuyerCriteria = {
    minBudget: c.minBudget,
    maxBudget: c.maxBudget,
    minSurfaceSqm: c.minSqm,
    minRooms: c.minRooms,
    // le zone le ha già filtrate il database (macro-zone e strade comprese): il punteggio non le ricontrolla
    preferredZones: [],
    mustHave: c.mustHave,
    propertyTypes: c.propertyTypes,
    contractType: c.contract,
    isInvestor: false,
  };
  const munMap = await zoneMunicipi();
  const scored = rows
    .map((p) => {
      const m = scoreMatch(criteria, p as unknown as MatchProperty, { widen: relaxed, zoneMunicipi: munMap });
      return { property: p, score: m.score, reasons: m.reasons, excluded: m.excluded };
    })
    .filter((x) => !x.excluded || relaxed)
    .sort((a, b) => b.score - a.score || (b.property.latestScore ?? 0) - (a.property.latestScore ?? 0));
  return { total: scored.length, items: scored.slice(0, limit).map(({ excluded: _e, ...r }) => r), relaxed };
}
