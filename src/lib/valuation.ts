import type { Prisma, Property, PropertyFeature, Location } from '@prisma/client';
import { prisma } from './prisma';
import { getOmiZone, omiSemester, omiZonesOfQuartiere } from './omi-zones';
import { italiaOmiBand, italiaOmiSemester } from './geo/omi-italia';
import { askingQuoteFor } from './asking-omi';
import { HOUSE_ONLY_DEED } from '@/lib/deeds/kind';

/**
 * Valutazione in euro di un immobile in vendita, solo con regole:
 * 1) OMI: la forchetta min–max €/mq della zona; si parte dal minimo e si sale a gradini (scaletta) secondo le caratteristiche:
 *    stato, box e posti auto, spazi esterni, esposizione, piano e ascensore, classe energetica (vedi omiFactors).
 * 2) Prezzi reali: mediana €/mq degli atti di compravendita della stessa zona (ultimi 24 mesi, almeno 3 atti),
 *    caricati da "Atti di vendita" (anche copiandoli dalla consultazione valori dichiarati dell'Agenzia delle Entrate).
 * Lo scostamento % del prezzo richiesto dal valore stimato dice se è un affare (es. −15%).
 */

export interface ValuationFactor {
  label: string;
  /** gradino della scaletta OMI: punti verso il massimo della forchetta (0…40) */
  delta: number;
}

export interface Valuation {
  /** VENDITA: valori in euro; AFFITTO: canoni al mese (€/mese, €/m² al mese) */
  kind?: 'VENDITA' | 'AFFITTO';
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
    /** OMI = quotazione ufficiale; ANNUNCI = zona senza quotazione OMI: forchetta calcolata dai prezzi richiesti */
    source?: 'OMI' | 'ANNUNCI';
  };
  /** quotazione da annunci: prezzi richiesti nella zona (o nel comune), corretti per lo sconto medio richiesta → atti */
  asking?: {
    medianSqm: number;
    realSqm: number;
    p25Sqm: number;
    p75Sqm: number;
    count: number;
    scope: string;
    ratio: number;
    reliable: boolean;
    estimate: number;
    dealPct: number;
  };
  sold?: {
    medianSqm: number;
    /** metà centrale dei prezzi (25° e 75° percentile), per la barra min–max */
    p25Sqm: number;
    p75Sqm: number;
    count: number;
    months: number;
    estimate: number;
    dealPct: number;
    /** da dove vengono gli atti: "zona OMI B14" o "quartiere Trastevere" */
    scope?: string;
  };
  /** locazioni a Roma: accordo territoriale (canone concordato) della zona OMI, già maggiorato */
  accordo?: {
    zone: string;
    adiacente: boolean;
    maggiorazionePct: number;
    minSqm: number;
    maxSqm: number;
    estimateSqm: number;
    min: number;
    max: number;
    estimate: number;
    dealPct: number;
    /** canone richiesto sopra il massimo dell'accordo: % in più (null se dentro) */
    overMaxPct: number | null;
  };
  /** perché manca una delle due valutazioni */
  notes: string[];
}

type PropertyForValuation = Pick<Property, 'price' | 'surfaceSqm' | 'condition' | 'floor' | 'energyClass' | 'propertyType' | 'contractType' | 'locationId'> & {
  omiZone?: string | null;
  title?: string;
  description?: string | null;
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

/**
 * Scaletta OMI: si parte dal minimo della forchetta (0) e si sale verso il massimo (100) per gradini,
 * in ordine di importanza: stato (fino a 40), box e posti auto (18), spazi esterni (15), esposizione e luce (10),
 * piano e ascensore (10), classe energetica (5). La somma è la posizione nella forchetta.
 */
export function omiFactors(p: PropertyForValuation): ValuationFactor[] {
  const out: ValuationFactor[] = [];
  const add = (label: string, delta: number) => out.push({ label, delta });
  // 1. stato
  const STATE: Record<string, [string, number]> = {
    NUOVA_COSTRUZIONE: ['Nuova costruzione', 40],
    RISTRUTTURATO: ['Ristrutturato', 40],
    OTTIMO: ['Ottimo stato', 32],
    BUONO: ['Buono stato', 20],
    ABITABILE: ['Abitabile, da rinfrescare', 10],
    DA_RISTRUTTURARE: ['Da ristrutturare', 0],
  };
  const [stateLabel, statePts] = STATE[p.condition] || STATE.BUONO;
  add(stateLabel, statePts);
  // 2. box e posti auto
  if (p.features?.hasGarage) add('Box auto', 18);
  else if (p.features?.hasParking) add('Posto auto', 12);
  // 3. spazi esterni
  if (p.features?.hasGarden && p.features?.hasTerrace) add('Giardino e terrazzo', 15);
  else if (p.features?.hasGarden) add('Giardino', 15);
  else if (p.features?.hasTerrace || p.propertyType === 'ATTICO') add('Terrazzo', 13);
  else if (p.features?.hasBalcony) add('Balcone', 6);
  // 4. esposizione e luce (dal testo dell'annuncio)
  const text = `${p.title || ''} ${p.description || ''}`.toLowerCase();
  if (/(doppia|tripla|quadrupla)\s+esposizione|esposto\s+a\s+sud|esposizione\s+(a\s+)?sud|angolare|su\s+tre\s+lati|panoramic/.test(text)) add('Doppia esposizione o vista', 10);
  else if (/luminos|soleggiat|molto\s+luce|tanta\s+luce/.test(text)) add('Luminoso', 6);
  // 5. piano e ascensore
  const { level, top } = floorInfo(p.floor);
  const lift = p.features?.hasElevator;
  if (level !== null) {
    let pts = 0;
    let label = '';
    if (level <= -1) label = 'Seminterrato';
    else if (level === 0) label = 'Piano terra';
    else if (level === 1) [pts, label] = [5, 'Primo piano'];
    else if (lift === false) [pts, label] = [2, `${level}° piano senza ascensore`];
    else [pts, label] = [8, lift ? 'Piano alto con ascensore' : 'Piano alto'];
    if (top && pts) [pts, label] = [Math.min(10, pts + 2), `${label}, ultimo piano`];
    add(label, pts);
  } else if (lift) add('Ascensore', 5);
  // 6. classe energetica
  const ec = (p.energyClass || '').toUpperCase().trim();
  if (/^A/.test(ec)) add(`Classe energetica ${ec}`, 5);
  else if (ec === 'B') add('Classe energetica B', 3);
  else if (ec === 'C') add('Classe energetica C', 1);
  return out;
}

const round = (n: number, step = 1000) => Math.round(n / step) * step;
/** percentile (0…1) di una lista di valori */
const quantile = (vals: number[], q: number) => {
  const s = [...vals].sort((a, b) => a - b);
  if (!s.length) return 0;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return Math.round(s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo));
};
const pct = (price: number, value: number) => Math.round(((price - value) / value) * 1000) / 10;

// quotazioni OMI della zona e atti di vendita sono valori residenziali: terreni, negozi, uffici e stabili non si confrontano
// (molte case sono classificate ALTRO: per quelle decide il titolo)
const NON_RESIDENTIAL_TYPES = new Set(['TERRENO', 'NEGOZIO', 'UFFICIO', 'STABILE']);
const NON_RESIDENTIAL_TITLE =
  /\bter\.|\b(terren[oi]|lott[oi]|box|garage|autorimessa|posto auto|cantin[ae]|magazzin[oi]|deposit[oi]|negozi?o?|locale commerciale|capannone|laboratorio|ufficio|azienda)\b/i;

/** deedCache: €/mq degli atti per zona OMI o quartiere, condivisa quando si valutano molti immobili insieme (pagina Affari) */
export async function valueProperty(p: PropertyForValuation, opts: { deedCache?: Map<string, number[]>; skipDeeds?: boolean } = {}): Promise<Valuation | null> {
  if (p.contractType !== 'VENDITA' || !p.surfaceSqm || p.surfaceSqm < 10 || !p.price) return null;
  if (NON_RESIDENTIAL_TYPES.has(p.propertyType)) return null;
  if (p.propertyType === 'ALTRO' && p.title) {
    // "Trilocale con posto auto": la casa vale, il posto auto è solo una dotazione
    const head = p.title.split(/\s+(con|e|più|\+)\s+/i)[0];
    if (NON_RESIDENTIAL_TITLE.test(head) && !/\b(appartament|attico|villa|villino|locali|bilocale|trilocale|quadrilocale|monolocale|casa)\b/i.test(head)) return null;
  }
  const v: Valuation = { kind: 'VENDITA', surfaceSqm: p.surfaceSqm, askingPrice: p.price, notes: [] };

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
  // la quotazione Open Data del 2018 rimasta su qualche quartiere è troppo vecchia: meglio gli annunci
  const romaLocation = (p.comune ?? 'Roma') === 'Roma';
  const locationOmi = romaLocation && !p.location?.omiSemester?.startsWith('2018');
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
  let minSqm = band ? band[0] : locationOmi ? p.location?.omiMinSqm : null;
  let maxSqm = band ? band[1] : locationOmi ? p.location?.omiMaxSqm : null;
  let omiSemesterLabel = band ? semester : p.location?.omiSemester?.slice(0, 7) ?? null;
  let source: 'OMI' | 'ANNUNCI' = 'OMI';

  // quotazione da annunci: terzo riferimento sempre, e forchetta di riserva dove l'OMI manca
  const ask = await askingQuoteFor(p).catch(() => null);
  if (ask) {
    const estimate = round(ask.quote.realSqm * p.surfaceSqm);
    v.asking = {
      medianSqm: ask.quote.medianSqm,
      realSqm: ask.quote.realSqm,
      p25Sqm: ask.quote.p25Sqm,
      p75Sqm: ask.quote.p75Sqm,
      count: ask.quote.count,
      scope: ask.scope,
      ratio: ask.ratio,
      reliable: ask.quote.reliable,
      estimate,
      dealPct: pct(p.price, estimate),
    };
  }
  if (!(minSqm && maxSqm && maxSqm >= minSqm) && ask && ask.quote.maxSqm > ask.quote.minSqm) {
    minSqm = ask.quote.minSqm;
    maxSqm = ask.quote.maxSqm;
    omiSemesterLabel = null;
    source = 'ANNUNCI';
    zoneInfo = { code: '', name: `calcolata da ${ask.quote.count} annunci (${ask.scope})`, tipo: 'Quotazione da annunci' };
    v.notes.push(`Nessuna quotazione OMI per questa zona: la forchetta è calcolata dai prezzi richiesti negli annunci, scontati del ${Math.round((1 - ask.ratio) * 100)}% come in media tra richiesta e atti.`);
  }
  if (minSqm && maxSqm && maxSqm >= minSqm) {
    const factors = omiFactors(p);
    // scaletta: dal minimo OMI, ogni caratteristica aggiunge un gradino verso il massimo
    const position = Math.max(0, Math.min(100, factors.reduce((s, f) => s + f.delta, 0)));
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
      source,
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
    const v = (await prisma.saleDeed.findMany({ where: { AND: [where, HOUSE_ONLY_DEED, { pricePerSqm: { gt: 0 }, deedDate: { gte: since } }] }, select: { pricePerSqm: true } })).map((d) => d.pricePerSqm!);
    opts.deedCache?.set(key, v);
    return v;
  };
  if (p.omiZone && !opts.skipDeeds) {
    vals = await deeds(`z:${p.omiZone}`, { omiZone: p.omiZone });
    scope = `zona OMI ${p.omiZone}`;
  }
  if (!p.omiZone && p.locationId && romaLocation && !opts.skipDeeds) {
    vals = await deeds(`l:${p.locationId}`, { locationId: p.locationId });
    scope = p.location?.name ? `quartiere ${p.location.name}` : 'quartiere';
  }
  if (!opts.skipDeeds && (p.omiZone || (p.locationId && romaLocation))) {
    if (vals.length >= 3) {
      const medianSqm = median(vals);
      const estimate = round(medianSqm * p.surfaceSqm);
      v.sold = { medianSqm, p25Sqm: quantile(vals, 0.25), p75Sqm: quantile(vals, 0.75), count: vals.length, months, estimate, dealPct: pct(p.price, estimate), scope };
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

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Valutazione del canone di un immobile in affitto a Roma, con gli stessi tre riquadri della vendita:
 * 1) OMI: forchetta di locazione della zona (€/m² al mese) per il tipo di abitazione, con la stessa scaletta delle caratteristiche;
 * 2) prezzi reali: canoni degli annunci della zona usciti dal mercato come affittati (certi o probabili, ultimi 24 mesi, almeno 3);
 * 3) da affitti: canoni richiesti dagli annunci in affitto attivi della zona (almeno 5).
 */
export async function valueRental(p: PropertyForValuation & { comune?: string | null }): Promise<Valuation | null> {
  if (p.contractType !== 'AFFITTO' || !p.surfaceSqm || p.surfaceSqm < 10 || !p.price) return null;
  if (NON_RESIDENTIAL_TYPES.has(p.propertyType)) return null;
  if ((p.comune ?? 'Roma').trim().toLowerCase() !== 'roma' || !p.omiZone) return null;
  const v: Valuation = { kind: 'AFFITTO', surfaceSqm: p.surfaceSqm, askingPrice: p.price, notes: [] };
  const zone = getOmiZone(p.omiZone);
  const { omiRentBand } = await import('./rent-reference');
  const band = omiRentBand(p.omiZone, p.propertyType, p.condition);
  if (band && band.max >= band.min) {
    const factors = omiFactors(p);
    const position = Math.max(0, Math.min(100, factors.reduce((s, f) => s + f.delta, 0)));
    const estimateSqm = r1(band.min + ((band.max - band.min) * position) / 100);
    const estimate = round(estimateSqm * p.surfaceSqm, 10);
    v.omi = {
      semester: omiSemester(),
      zone: zone ? { code: zone.code, name: zone.name, tipo: band.tipo || 'Abitazioni civili' } : null,
      minSqm: band.min,
      maxSqm: band.max,
      position,
      estimateSqm,
      min: round(band.min * p.surfaceSqm, 10),
      max: round(band.max * p.surfaceSqm, 10),
      estimate,
      dealPct: pct(p.price, estimate),
      factors,
      source: 'OMI',
    };
  } else v.notes.push(`Nessuna quotazione OMI di locazione per la zona ${p.omiZone}.`);

  // accordo territoriale di Roma: stessa scaletta dell'OMI dentro la forchetta del canone concordato
  const { concordatoBand } = await import('./rent-reference');
  const acc = concordatoBand(p.omiZone);
  if (acc && acc.max >= acc.min) {
    const position = v.omi?.position ?? Math.max(0, Math.min(100, omiFactors(p).reduce((s, f) => s + f.delta, 0)));
    const estimateSqm = Math.round((acc.min + ((acc.max - acc.min) * position) / 100) * 100) / 100;
    const estimate = round(estimateSqm * p.surfaceSqm, 10);
    const priceSqm = p.price / p.surfaceSqm;
    v.accordo = {
      zone: acc.zone,
      adiacente: acc.adiacente,
      maggiorazionePct: acc.maggiorazionePct,
      minSqm: acc.min,
      maxSqm: acc.max,
      estimateSqm,
      min: round(acc.min * p.surfaceSqm, 10),
      max: round(acc.max * p.surfaceSqm, 10),
      estimate,
      dealPct: pct(p.price, estimate),
      overMaxPct: priceSqm > acc.max ? Math.round((priceSqm / acc.max - 1) * 100) : null,
    };
  } else v.notes.push(`Nessun valore dell’accordo territoriale per la zona ${p.omiZone}.`);

  const perSqm = (rows: { price: number; surfaceSqm: number | null }[]) =>
    rows.map((r) => r.price / (r.surfaceSqm || 0)).filter((x) => x > 2 && x < 60);
  // da affitti: canoni richiesti dagli annunci attivi della zona
  const asking = perSqm(
    await prisma.property.findMany({
      where: { contractType: 'AFFITTO', omiZone: p.omiZone, isDemoData: false, status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] }, surfaceSqm: { gte: 20, lte: 250 }, NOT: { title: { startsWith: '[ASTA]' } } },
      select: { price: true, surfaceSqm: true },
      take: 5000,
    })
  );
  if (asking.length >= 5) {
    const medianSqm = r1(quantileF(asking, 0.5));
    const estimate = round(medianSqm * p.surfaceSqm, 10);
    v.asking = {
      medianSqm,
      realSqm: medianSqm,
      p25Sqm: r1(quantileF(asking, 0.25)),
      p75Sqm: r1(quantileF(asking, 0.75)),
      count: asking.length,
      scope: `zona OMI ${p.omiZone}`,
      ratio: 1,
      reliable: asking.length >= 10,
      estimate,
      dealPct: pct(p.price, estimate),
    };
  }
  return v.omi || v.accordo || v.asking || v.notes.length ? v : null;
}

/** percentile con decimali (canoni al m²) */
function quantileF(vals: number[], q: number) {
  const s = [...vals].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
