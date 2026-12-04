import type { Prisma, Property, PropertyFeature, Location } from '@prisma/client';
import { prisma } from './prisma';
import { getOmiZone, omiSemester, omiZonesOfQuartiere } from './omi-zones';
import { italiaOmiBand, italiaOmiSemester } from './geo/omi-italia';

/**
 * Valutazione in euro di un immobile in vendita, solo con regole:
 * 1) OMI: la forchetta min–max €/mq della zona; la posizione nella forchetta dipende dalle caratteristiche
 *    (stato, piano e ascensore, spazi esterni, box, classe energetica, tipologia). Caratteristiche scarse → verso il minimo,
 *    caratteristiche alte → verso il massimo.
 * 2) Prezzi reali: mediana €/mq degli atti di compravendita della stessa zona (ultimi 24 mesi, almeno 3 atti),
 *    caricati da "Atti di vendita" (anche copiandoli dalla consultazione valori dichiarati dell'Agenzia delle Entrate).
 * Lo scostamento % del prezzo richiesto dal valore stimato dice se è un affare (es. −15%).
 */

export interface ValuationFactor {
  label: string;
  /** spostamento nella forchetta OMI, in punti percentuali (−35…+25) */
  delta: number;
}

export interface Valuation {
  surfaceSqm: number;
  askingPrice: number;
  omi?: {
    semester: string | null;
    /** zona OMI ufficiale da cui viene la forchetta (null = quotazione inserita a mano per il quartiere) */
    zone?: { code: string; name: string | null; tipo: string } | null;
    minSqm: number;
    maxSqm: number;
    /** 0 = caratteristiche scarse (minimo OMI), 100 = caratteristiche alte (massimo OMI) */
    position: number;
    estimateSqm: number;
    min: number;
    max: number;
    estimate: number;
    dealPct: number;
    factors: ValuationFactor[];
  };
  sold?: {
    medianSqm: number;
    count: number;
    months: number;
    estimate: number;
    dealPct: number;
    /** da dove vengono gli atti: "zona OMI B14" o "quartiere Trastevere" */
    scope?: string;
  };
  /** perché manca una delle due valutazioni */
  notes: string[];
}

type PropertyForValuation = Pick<Property, 'price' | 'surfaceSqm' | 'condition' | 'floor' | 'energyClass' | 'propertyType' | 'contractType' | 'locationId'> & {
  omiZone?: string | null;
  title?: string;
  comune?: string | null;
  quartiere?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  isAddressVerified?: boolean | null;
  features: PropertyFeature | null;
  location: Pick<Location, 'omiMinSqm' | 'omiMaxSqm' | 'omiSemester' | 'name'> | null;
};

/** Piano dal testo dell'annuncio: "Terra", "T", "Rialzato", "S1", "3", "Ultimo". */
function floorInfo(floor: string | null): { level: number | null; top: boolean } {
  if (!floor) return { level: null, top: false };
  const f = floor.toLowerCase();
  if (/ultim|attic/.test(f)) return { level: 4, top: true };
  if (/semi.?interr|seminterr|^s\d|interr/.test(f)) return { level: -1, top: false };
  if (/terra|^t$|^pt$|rialz/.test(f)) return { level: 0, top: false };
  const n = Number(/\d+/.exec(f)?.[0]);
  return { level: Number.isFinite(n) ? n : null, top: false };
}

export function omiFactors(p: PropertyForValuation): ValuationFactor[] {
  const out: ValuationFactor[] = [];
  const add = (label: string, delta: number) => delta !== 0 && out.push({ label, delta });
  switch (p.condition) {
    case 'NUOVA_COSTRUZIONE':
      add('Nuova costruzione', 30);
      break;
    case 'RISTRUTTURATO':
      add('Ristrutturato', 25);
      break;
    case 'OTTIMO':
      add('Ottimo stato', 20);
      break;
    case 'ABITABILE':
      add('Abitabile, da rinfrescare', -15);
      break;
    case 'DA_RISTRUTTURARE':
      add('Da ristrutturare', -35);
      break;
  }
  const { level, top } = floorInfo(p.floor);
  const lift = p.features?.hasElevator;
  if (level !== null) {
    if (level <= -1) add('Seminterrato', -20);
    else if (level === 0) add('Piano terra', -5);
    else if (level >= 2 && lift === false) add(`${level}° piano senza ascensore`, -10);
    else if (level >= 2 && lift) add('Piano alto con ascensore', 5);
    if (top) add('Ultimo piano', 5);
  } else if (lift) add('Ascensore', 3);
  if (p.features?.hasTerrace) add('Terrazzo', 8);
  else if (p.features?.hasBalcony) add('Balcone', 3);
  if (p.features?.hasGarden) add('Giardino', 8);
  if (p.features?.hasGarage) add('Box auto', 5);
  else if (p.features?.hasParking) add('Posto auto', 3);
  const ec = (p.energyClass || '').toUpperCase().trim();
  if (/^A/.test(ec)) add(`Classe energetica ${ec}`, 8);
  else if (ec === 'B') add('Classe energetica B', 4);
  else if (ec === 'G') add('Classe energetica G', -5);
  if (p.propertyType === 'ATTICO') add('Attico', 10);
  if (p.propertyType === 'LOFT') add('Loft', 3);
  return out;
}

const round = (n: number, step = 1000) => Math.round(n / step) * step;
const pct = (price: number, value: number) => Math.round(((price - value) / value) * 1000) / 10;

// quotazioni OMI della zona e atti di vendita sono valori residenziali: terreni, negozi, uffici e stabili non si confrontano
// (molte case sono classificate ALTRO: per quelle decide il titolo)
const NON_RESIDENTIAL_TYPES = new Set(['TERRENO', 'NEGOZIO', 'UFFICIO', 'STABILE']);
const NON_RESIDENTIAL_TITLE =
  /\bter\.|\b(terren[oi]|lott[oi]|box|garage|autorimessa|posto auto|cantin[ae]|magazzin[oi]|deposit[oi]|negozi?o?|locale commerciale|capannone|laboratorio|ufficio|azienda)\b/i;

/** deedCache: €/mq degli atti per zona OMI o quartiere, condivisa quando si valutano molti immobili insieme (pagina Affari) */
export async function valueProperty(p: PropertyForValuation, opts: { deedCache?: Map<string, number[]> } = {}): Promise<Valuation | null> {
  if (p.contractType !== 'VENDITA' || !p.surfaceSqm || p.surfaceSqm < 10 || !p.price) return null;
  if (NON_RESIDENTIAL_TYPES.has(p.propertyType)) return null;
  if (p.propertyType === 'ALTRO' && p.title) {
    // "Trilocale con posto auto": la casa vale, il posto auto è solo una dotazione
    const head = p.title.split(/\s+(con|e|più|\+)\s+/i)[0];
    if (NON_RESIDENTIAL_TITLE.test(head) && !/\b(appartament|attico|villa|villino|locali|bilocale|trilocale|quadrilocale|monolocale|casa)\b/i.test(head)) return null;
  }
  const v: Valuation = { surfaceSqm: p.surfaceSqm, askingPrice: p.price, notes: [] };

  // 1) quotazione ufficiale della zona OMI dell'immobile;
  // 2) senza zona OMI: quotazioni ufficiali delle zone OMI del quartiere (mediana dei minimi e dei massimi);
  // 3) in ultima istanza la quotazione inserita a mano per il quartiere
  const zone = getOmiZone(p.omiZone);
  const villa = p.propertyType === 'VILLA' || p.propertyType === 'VILLINO';
  const villaRow = villa ? zone?.rows.find((r) => /^ville/i.test(r.tipo) && r.min && r.max) : undefined;
  let band: [number, number] | null = villaRow ? [villaRow.min!, villaRow.max!] : zone?.civili ?? null;
  let zoneInfo: { code: string; name: string | null; tipo: string } | null =
    band && zone ? { code: zone.code, name: zone.name, tipo: villaRow ? 'Ville e villini' : zone.residTipo || 'Abitazioni civili' } : null;
  // i quartieri (Location) sono di Roma: un immobile di un altro comune con un quartiere omonimo (es. "Trieste" a Ciampino) non li usa
  const romaLocation = (p.comune ?? 'Roma') === 'Roma';
  if (!band && !zone && p.location?.name && romaLocation) {
    const qz = omiZonesOfQuartiere(p.location.name).filter((z) => z.civili);
    if (qz.length) {
      const med = (xs: number[]) => {
        const s = [...xs].sort((a, b) => a - b);
        return s[Math.floor((s.length - 1) / 2)];
      };
      band = [med(qz.map((z) => z.civili![0])), med(qz.map((z) => z.civili![1]))];
      zoneInfo = { code: qz.map((z) => z.code).slice(0, 6).join(', ') + (qz.length > 6 ? '…' : ''), name: `zone OMI del quartiere ${p.location.name}`, tipo: 'Abitazioni civili' };
    }
  }
  // provincia di Roma e regioni aperte: zone OMI del comune (posizione, quartiere o mediana delle zone centrali)
  let semester = band ? omiSemester() : null;
  if (!band && p.comune && p.comune !== 'Roma') {
    const it = italiaOmiBand({ ...p, comune: p.comune });
    if (it) {
      band = it.band;
      semester = italiaOmiSemester();
      zoneInfo = it.zone
        ? { code: it.zone.code, name: it.zone.name, tipo: it.tipo }
        : { code: '', name: `mediana delle zone centrali e semicentrali di ${p.comune}`, tipo: it.tipo };
    }
  }
  const minSqm = band ? band[0] : romaLocation ? p.location?.omiMinSqm : null;
  const maxSqm = band ? band[1] : romaLocation ? p.location?.omiMaxSqm : null;
  const omiSemesterLabel = band ? semester : p.location?.omiSemester?.slice(0, 7) ?? null;
  if (minSqm && maxSqm && maxSqm >= minSqm) {
    const factors = omiFactors(p);
    // si parte da metà forchetta (caratteristiche nella media)
    const position = Math.max(0, Math.min(100, 50 + factors.reduce((s, f) => s + f.delta, 0)));
    const estimateSqm = Math.round(minSqm + ((maxSqm - minSqm) * position) / 100);
    const estimate = round(estimateSqm * p.surfaceSqm);
    v.omi = {
      semester: omiSemesterLabel,
      zone: zoneInfo,
      minSqm: Math.round(minSqm),
      maxSqm: Math.round(maxSqm),
      position,
      estimateSqm,
      min: round(minSqm * p.surfaceSqm),
      max: round(maxSqm * p.surfaceSqm),
      estimate,
      dealPct: pct(p.price, estimate),
      factors,
    };
  } else {
    v.notes.push(
      p.location
        ? `Manca la quotazione OMI della zona ${p.location.name}: inseriscila in Analisi → Quotazioni OMI.`
        : 'Immobile senza zona OMI né quartiere: nessuna quotazione OMI.'
    );
  }

  // prezzi reali: atti della stessa zona OMI; il quartiere solo per gli immobili senza zona OMI
  // (un quartiere grande come Gianicolense va da Monteverde a Corviale: la sua mediana ingannerebbe)
  const months = 24;
  const since = new Date(Date.now() - months * 31 * 86400000);
  const median = (vals: number[]) => {
    const s = [...vals].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
  };
  let vals: number[] = [];
  let scope = '';
  const deeds = async (key: string, where: Prisma.SaleDeedWhereInput) => {
    const hit = opts.deedCache?.get(key);
    if (hit) return hit;
    const v = (await prisma.saleDeed.findMany({ where: { ...where, pricePerSqm: { gt: 0 }, deedDate: { gte: since } }, select: { pricePerSqm: true } })).map((d) => d.pricePerSqm!);
    opts.deedCache?.set(key, v);
    return v;
  };
  if (p.omiZone) {
    vals = await deeds(`z:${p.omiZone}`, { omiZone: p.omiZone });
    scope = `zona OMI ${p.omiZone}`;
  }
  if (!p.omiZone && p.locationId && romaLocation) {
    vals = await deeds(`l:${p.locationId}`, { locationId: p.locationId });
    scope = p.location?.name ? `quartiere ${p.location.name}` : 'quartiere';
  }
  if (p.omiZone || (p.locationId && romaLocation)) {
    if (vals.length >= 3) {
      const medianSqm = median(vals);
      const estimate = round(medianSqm * p.surfaceSqm);
      v.sold = { medianSqm, count: vals.length, months, estimate, dealPct: pct(p.price, estimate), scope };
    } else {
      v.notes.push(
        vals.length
          ? `Solo ${vals.length} ${vals.length === 1 ? 'atto' : 'atti'} di vendita (${scope || 'zona'}): ne servono almeno 3 per i prezzi reali.`
          : `Nessun atto di vendita (${scope || 'zona'}): caricali in Atti di vendita per avere i prezzi reali.`
      );
    }
  }
  return v.omi || v.sold || v.notes.length ? v : null;
}

/** Giudizio sintetico dallo scostamento: −15% o meno = ottimo affare. */
export function dealLabel(dealPct: number): { label: string; tone: 'great' | 'good' | 'fair' | 'high' } {
  if (dealPct <= -15) return { label: 'Ottimo affare', tone: 'great' };
  if (dealPct <= -5) return { label: 'Buon prezzo', tone: 'good' };
  if (dealPct < 5) return { label: 'In linea con il valore', tone: 'fair' };
  return { label: 'Sopra il valore', tone: 'high' };
}
