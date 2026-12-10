import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { zoneLiquidity } from '@/lib/liquidity';
import { askingQuotes } from '@/lib/asking-omi';
import { getOmiZone } from '@/lib/omi-zones';
import { italiaOmiBand } from '@/lib/geo/omi-italia';
import { statusFromLabels, type ListingExtras } from '@/lib/connectors/listing-extras';
import type { ExitOutcome, ExitReason } from '@/lib/exit-labels';
import { rentIndex, rentSqmFor, type RentIndex } from '@/lib/str-potential';
import { concordatoBand, omiRentBand } from '@/lib/rent-reference';

/**
 * Esito degli immobili in vendita usciti dal mercato (idea di Vito, 09/12/2026):
 * venduti o NON venduti? I non venduti sono proprietari che non sono riusciti a vendere: facili da prendere.
 * I venduti spiegano cosa vende in quella zona.
 *
 * Certi: VENDUTO se c'è l'atto di vendita abbinato o la scritta "venduto" sull'annuncio.
 * Altrimenti una stima a regole (0-100, probabilità di vendita):
 *  - prezzo al m² contro il valore reale della zona (atti dell'ultimo anno, poi OMI, poi annunci scontati);
 *  - quanto è rimasto online;
 *  - ribassi durante la vita dell'annuncio;
 *  - scritta "in trattativa" / "compromesso";
 *  - liquidità della zona (compravendite dell'anno ÷ immobili in vendita).
 */

const RESIDENTIAL = new Set(['APPARTAMENTO', 'ATTICO', 'VILLA', 'VILLINO', 'LOFT']);
const DAY = 86400000;
const pct = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n)}%`;
const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;

interface Row {
  id: string;
  contractType: string;
  price: number;
  pricePerSqm: number;
  surfaceSqm: number;
  propertyType: string;
  comune: string;
  quartiere: string | null;
  omiZone: string | null;
  latitude: number | null;
  longitude: number | null;
  isAddressVerified: boolean;
  condition: string;
  publishedAt: Date;
  removedAt: Date | null;
  createdAt: Date;
  soldAt: Date | null;
  soldPrice: number | null;
  listingExtras: Prisma.JsonValue;
  exitOutcome: string | null;
  exitScore: number | null;
  priceHistory: { price: number }[];
}

interface Ctx {
  liq: Awaited<ReturnType<typeof zoneLiquidity>>;
  ask: Awaited<ReturnType<typeof askingQuotes>>;
  rent: RentIndex;
}

/** Valore reale al m² della zona: atti dell'ultimo anno, poi OMI (metà forchetta), poi richieste degli annunci scontate. */
function marketSqm(p: Row, c: Ctx): { sqm: number; source: string } | null {
  if (!RESIDENTIAL.has(p.propertyType)) return null;
  const z = p.omiZone ? c.liq.get(p.omiZone) : undefined;
  if (z?.medianDeedSqm && z.sold12m >= 3) return { sqm: z.medianDeedSqm, source: `atti di vendita della zona OMI ${p.omiZone} (${z.sold12m} nell'ultimo anno)` };
  const isRoma = p.comune.trim().toLowerCase() === 'roma';
  if (isRoma) {
    const omi = getOmiZone(p.omiZone)?.civili;
    if (omi) return { sqm: Math.round((omi[0] + omi[1]) / 2), source: `quotazione OMI della zona ${p.omiZone}` };
  } else {
    const b = italiaOmiBand(p);
    if (b) return { sqm: Math.round((b.band[0] + b.band[1]) / 2), source: `quotazione OMI, ${p.comune}` };
  }
  const q = isRoma ? (p.omiZone ? c.ask.byZone.get(p.omiZone) : undefined) : c.ask.byComune.get(p.comune);
  if (q?.reliable) return { sqm: q.realSqm, source: `annunci della zona scontati della trattativa media` };
  return null;
}

const liqText = (z: { sold12m: number; forSale: number; indexPct: number | null }) =>
  `nell'ultimo anno ${z.sold12m.toLocaleString('it-IT')} compravendite contro ${z.forSale.toLocaleString('it-IT')} immobili in vendita oggi` +
  (z.indexPct != null && z.indexPct > 100 ? ' (si vende più di quanto è in vendita)' : z.indexPct != null ? ` (${Math.round(z.indexPct)}%)` : '');

/**
 * Affitti ritirati: affittato o no? Un affitto a canone giusto si chiude in poche settimane;
 * resta online mesi e viene tolto quando il canone è fuori mercato. Stesse classi delle vendite
 * (VENDUTO = affittato certo, PROBABILE_VENDUTO = probabilmente affittato, …).
 */
export function classifyRentExit(p: Row, c: Ctx): { outcome: ExitOutcome; score: number; reasons: ExitReason[] } {
  const reasons: ExitReason[] = [];
  const add = (sign: 1 | -1 | 0, text: string) => reasons.push({ sign, text });
  const removed = p.removedAt ?? p.createdAt;
  const days = Math.max(0, Math.round((removed.getTime() - Math.min(p.publishedAt.getTime(), removed.getTime())) / DAY));
  const first = p.priceHistory[0]?.price ?? p.price;
  const dropPct = first > p.price ? ((first - p.price) / first) * 100 : 0;
  const labels = (p.listingExtras as ListingExtras | null)?.labels;
  const labelStatus = statusFromLabels(labels);
  const resid = RESIDENTIAL.has(p.propertyType) && p.surfaceSqm >= 15;
  const sqm = p.surfaceSqm > 0 ? p.price / p.surfaceSqm : 0;
  const eur1 = (n: number) => `€${n.toLocaleString('it-IT', { maximumFractionDigits: 1 })}`;
  const roma = p.comune.trim().toLowerCase() === 'roma';
  // riferimenti in ordine d'importanza: canone concordato, OMI per tipo, media degli annunci della zona
  const omi = resid && roma ? omiRentBand(p.omiZone, p.propertyType, p.condition) : null;
  const zoneAsk = resid && roma && p.omiZone ? c.rent.byZone.get(p.omiZone) : undefined;
  const market = zoneAsk ? { sqm: zoneAsk.sqm, source: `${zoneAsk.n} annunci in affitto della zona OMI ${p.omiZone}` } : resid && !roma ? rentSqmFor(p, c.rent) : null;
  const conc = resid && roma ? concordatoBand(p.omiZone) : null;

  let score = 50;
  if (!sqm || (!conc && !omi && !market)) add(0, 'Manca un affitto di riferimento per la zona o per questo tipo di immobile: il canone non si può giudicare.');
  else if ((conc && sqm < conc.min * 0.6) || (!conc && omi && sqm < omi.min * 0.55) || (!conc && !omi && market && sqm < market.sqm * 0.6))
    add(0, `Canone molto basso per la zona (${eur1(sqm)}/m² al mese): spesso è una stanza, un posto letto o metri quadri sbagliati, quindi non dice se si è affittato.`);
  else {
    // 1. canone concordato (accordo territoriale di Roma, maggiorato): il riferimento principale, cedolare al 10%
    if (conc) {
      const over = (sqm / conc.max - 1) * 100;
      const range = `${eur1(conc.min)}–${eur1(conc.max)}/m² al mese${conc.adiacente ? ` (zona attigua ${conc.zone})` : ''}${conc.maggiorazionePct ? `, con il +${String(conc.maggiorazionePct).replace('.', ',')}%` : ''}`;
      if (sqm <= conc.max) {
        score += 22;
        add(1, sqm < conc.min ? `Canone sotto il minimo del concordato della zona (${eur1(sqm)}/m²; ${range}): conveniente, si affitta in fretta.` : `Canone dentro il concordato della zona (${eur1(sqm)}/m²; ${range}): con la cedolare al 10% conviene al proprietario e si affitta.`);
      } else if (over <= 15) add(0, `Canone poco sopra il massimo del concordato (${pct(over)}; ${range}): niente cedolare al 10%.`);
      else {
        score -= over <= 35 ? 12 : 20;
        add(-1, `Canone sopra il massimo del concordato (${pct(over)}; ${range}): fuori dalla cedolare al 10%.`);
      }
    }
    // 2. quotazione OMI di locazione per il tipo di abitazione
    if (omi) {
      const over = (sqm / omi.max - 1) * 100;
      const where = `forchetta OMI ${omi.tipo ? `${omi.tipo.toLowerCase()} ` : ''}${eur1(omi.min)}–${eur1(omi.max)}/m²`;
      const w = conc ? 1 : 1.5;
      if (sqm <= omi.max) {
        score += Math.round(12 * w);
        add(1, `Dentro la quotazione OMI di locazione: ${eur1(sqm)}/m², ${where}.`);
      } else if (over <= 15) add(0, `Poco sopra il massimo OMI (${pct(over)}): ${where}.`);
      else if (over <= 35) {
        score -= Math.round(10 * w);
        add(-1, `Sopra il massimo OMI (${pct(over)}): ${where}.`);
      } else {
        score -= Math.round(18 * w);
        add(-1, `Fuori mercato, ${pct(over)} sopra il massimo OMI: ${where}. Difficile che si sia affittato a questa cifra.`);
      }
    }
    // 3. media dei canoni richiesti nella zona
    if (market) {
      const gap = (sqm / market.sqm - 1) * 100;
      const w = conc || omi ? 1 : 2;
      if (gap <= 0) {
        score += 6 * w;
        add(1, `Sotto o in linea con i canoni richiesti in zona: ${eur1(market.sqm)}/m² di media (${pct(gap)}), da ${market.source}.`);
      } else if (gap <= 12) add(0, `Poco sopra i canoni richiesti in zona (${pct(gap)} su ${eur1(market.sqm)}/m²).`);
      else if (gap <= 30) {
        score -= 6 * w;
        add(-1, `Sopra i canoni richiesti in zona: ${pct(gap)} su ${eur1(market.sqm)}/m² di media.`);
      } else {
        score -= 10 * w;
        add(-1, `Molto sopra i canoni richiesti in zona: ${pct(gap)} su ${eur1(market.sqm)}/m² di media.`);
      }
    }
  }
  // 2. tempo online: gli affitti si chiudono in fretta
  if (days < 5) add(0, `Ritirato dopo ${days} giorni: può essere affittato subito come una ripubblicazione.`);
  else if (days <= 45) {
    score += 15;
    add(1, `Rimasto online ${days} giorni: il tempo normale per affittare.`);
  } else if (days <= 90) add(0, `Rimasto online ${days} giorni.`);
  else if (days <= 180) {
    score -= 10;
    add(-1, `Rimasto online a lungo per un affitto (${days} giorni) senza trovare un inquilino.`);
  } else {
    score -= 20;
    add(-1, `Rimasto online più di 6 mesi (${days} giorni): a quel canone non lo voleva nessuno.`);
  }
  // 3. ribassi
  const fair = conc ? sqm <= conc.max * 1.05 : omi ? sqm <= omi.max * 1.05 : market ? sqm <= market.sqm * 1.05 : false;
  if (dropPct >= 5) {
    if (fair) {
      score += 5;
      add(1, `Canone ribassato del ${Math.round(dropPct)}% (da ${eur(first)}) fino a un livello giusto.`);
    } else {
      score -= 5;
      add(-1, `Canone ribassato del ${Math.round(dropPct)}% (da ${eur(first)}) ma ancora sopra il mercato.`);
    }
  }
  if (labelStatus === 'UNDER_OFFER') {
    score += 25;
    add(1, 'Sull’annuncio c’era scritto "in trattativa" prima del ritiro.');
  }
  score = Math.max(0, Math.min(100, score));
  if (labelStatus === 'RENTED' || labelStatus === 'SOLD') {
    reasons.unshift({ sign: 1, text: 'Affittato: sull’annuncio c’era la scritta "affittato" o "locato".' });
    return { outcome: 'VENDUTO', score: 100, reasons };
  }
  const outcome: ExitOutcome = score >= 65 ? 'PROBABILE_VENDUTO' : score <= 35 ? 'PROBABILE_INVENDUTO' : 'INCERTO';
  return { outcome, score, reasons };
}

export function classifyExit(p: Row, c: Ctx): { outcome: ExitOutcome; score: number; reasons: ExitReason[] } {
  if (p.contractType === 'AFFITTO') return classifyRentExit(p, c);
  const reasons: ExitReason[] = [];
  const add = (sign: 1 | -1 | 0, text: string) => reasons.push({ sign, text });
  const removed = p.removedAt ?? p.createdAt;
  const days = Math.max(0, Math.round((removed.getTime() - Math.min(p.publishedAt.getTime(), removed.getTime())) / DAY));
  const first = p.priceHistory[0]?.price ?? p.price;
  const dropPct = first > p.price ? ((first - p.price) / first) * 100 : 0;
  const labels = (p.listingExtras as ListingExtras | null)?.labels;
  const labelStatus = statusFromLabels(labels);
  const ref = marketSqm(p, c);
  const gap = ref && p.pricePerSqm > 0 ? (p.pricePerSqm / ref.sqm - 1) * 100 : null;
  const z = p.omiZone ? c.liq.get(p.omiZone) : undefined;

  let score = 50;
  // 1. prezzo contro il valore reale
  if (gap === null) add(0, 'Manca un valore di riferimento per la zona o per questo tipo di immobile: il prezzo non si può giudicare.');
  else if (gap < -35) {
    // troppo sotto per essere un prezzo vero: nuda proprietà, quota, asta, rendita o metri quadri sbagliati
    add(0, `Prezzo molto sotto il mercato (${pct(gap)}: ${eur(p.pricePerSqm)}/m² contro ${eur(ref!.sqm)}/m²): di solito è nuda proprietà, una quota, un’asta o un errore nei metri quadri, quindi non dice se si è venduto.`);
  } else if (gap <= -10) {
    score += 20;
    add(1, `Prezzo sotto il valore reale della zona: ${eur(p.pricePerSqm)}/m² contro ${eur(ref!.sqm)}/m² (${pct(gap)}), da ${ref!.source}.`);
  } else if (gap <= 5) {
    score += 20;
    add(1, `Prezzo in linea con le vendite reali: ${eur(p.pricePerSqm)}/m² contro ${eur(ref!.sqm)}/m² (${pct(gap)}), da ${ref!.source}.`);
  } else if (gap <= 15) {
    score += 5;
    add(1, `Prezzo poco sopra il valore reale (${pct(gap)}): con una trattativa normale si chiude.`);
  } else if (gap <= 30) {
    score -= 15;
    add(-1, `Prezzo sopra il mercato: ${eur(p.pricePerSqm)}/m² contro ${eur(ref!.sqm)}/m² (${pct(gap)}).`);
  } else {
    score -= 30;
    add(-1, `Prezzo fuori mercato: ${eur(p.pricePerSqm)}/m² contro ${eur(ref!.sqm)}/m² (${pct(gap)}). Difficile che si sia venduto a questa cifra.`);
  }
  // 2. tempo online
  if (days < 15) {
    score -= 5;
    add(0, `Ritirato dopo ${days} giorni: più spesso è un cambio di agenzia, una ripubblicazione o un ripensamento che una vendita lampo.`);
  }
  else if (days <= 120) {
    score += 10;
    add(1, `Rimasto online ${days} giorni: un tempo di vendita normale.`);
  } else if (days <= 270) add(0, `Rimasto online ${days} giorni.`);
  else if (days <= 540) {
    score -= 10;
    add(-1, `Rimasto online a lungo (${days} giorni) senza trovare un acquirente.`);
  } else {
    score -= 20;
    add(-1, `Rimasto online più di un anno e mezzo (${days} giorni): il mercato non lo ha voluto a quel prezzo.`);
  }
  // 3. ribassi
  if (dropPct >= 5) {
    if (gap !== null && gap <= 5) {
      score += 5;
      add(1, `Ribassato del ${Math.round(dropPct)}% (da ${eur(first)}) fino a un prezzo giusto.`);
    } else {
      score -= 5;
      add(-1, `Ribassato del ${Math.round(dropPct)}% (da ${eur(first)}) ma ancora sopra il mercato.`);
    }
  }
  // 4. scritte sull'annuncio
  if (labelStatus === 'UNDER_OFFER') {
    score += 25;
    add(1, 'Sull’annuncio c’era scritto "in trattativa" o "compromesso" prima del ritiro.');
  }
  // 5. liquidità della zona
  if (z?.level === 'LIQUIDA') {
    score += 10;
    add(1, `Zona liquida: ${liqText(z)}.`);
  } else if (z?.level === 'POCO_LIQUIDA') {
    score -= 10;
    add(-1, `Zona poco liquida: ${liqText(z)}.`);
  }
  // 6. da ristrutturare a prezzo alto
  if (p.condition === 'DA_RISTRUTTURARE' && gap !== null && gap > 10) {
    score -= 5;
    add(-1, 'Da ristrutturare ma chiesto come un immobile in buono stato.');
  }
  score = Math.max(0, Math.min(100, score));

  // certezze
  if (p.soldAt) {
    reasons.unshift({
      sign: 1,
      text: p.soldPrice
        ? `Venduto: atto di compravendita del ${p.soldAt.toLocaleDateString('it-IT')} a ${eur(p.soldPrice)}${p.price ? ` (${pct((p.soldPrice / p.price - 1) * 100)} sul prezzo chiesto)` : ''}.`
        : 'Venduto: sull’annuncio c’era la scritta "venduto".',
    });
    return { outcome: 'VENDUTO', score: 100, reasons };
  }
  if (labelStatus === 'SOLD') {
    reasons.unshift({ sign: 1, text: 'Venduto: sull’annuncio c’era la scritta "venduto" o "just sold".' });
    return { outcome: 'VENDUTO', score: 100, reasons };
  }
  const outcome: ExitOutcome = score >= 65 ? 'PROBABILE_VENDUTO' : score <= 35 ? 'PROBABILE_INVENDUTO' : 'INCERTO';
  return { outcome, score, reasons };
}

let running: Promise<{ checked: number; changed: number }> | null = null;
let again = false;

/**
 * Classifica tutti gli immobili in vendita usciti dal mercato e toglie l'esito a quelli tornati in vendita.
 * Una sola esecuzione alla volta; se arriva una richiesta mentre gira, riparte una volta alla fine.
 */
export function classifyExits(): Promise<{ checked: number; changed: number }> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let total = { checked: 0, changed: 0 };
    do {
      again = false;
      const r = await classifyAll();
      total = { checked: total.checked + r.checked, changed: total.changed + r.changed };
    } while (again);
    return total;
  })().finally(() => {
    running = null;
  });
  return running;
}

async function classifyAll(): Promise<{ checked: number; changed: number }> {
  // tornati in vendita: niente esito
  await prisma.property.updateMany({ where: { exitOutcome: { not: null }, status: { not: 'REMOVED' } }, data: { exitOutcome: null, exitScore: null, exitReasons: Prisma.DbNull } });
  const ctx: Ctx = { liq: await zoneLiquidity(), ask: await askingQuotes(), rent: await rentIndex() };
  let checked = 0;
  let changed = 0;
  let cursor: string | undefined;
  for (;;) {
    const rows: Row[] = await prisma.property.findMany({
      where: { status: 'REMOVED', contractType: { in: ['VENDITA', 'AFFITTO'] }, isDemoData: false },
      select: {
        id: true,
        contractType: true,
        price: true,
        pricePerSqm: true,
        surfaceSqm: true,
        propertyType: true,
        comune: true,
        quartiere: true,
        omiZone: true,
        latitude: true,
        longitude: true,
        isAddressVerified: true,
        condition: true,
        publishedAt: true,
        removedAt: true,
        createdAt: true,
        soldAt: true,
        soldPrice: true,
        listingExtras: true,
        exitOutcome: true,
        exitScore: true,
        priceHistory: { select: { price: true }, orderBy: { recordedAt: 'asc' }, take: 1 },
      },
      orderBy: { id: 'asc' },
      take: 2000,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (!rows.length) break;
    cursor = rows[rows.length - 1].id;
    const updates = [];
    for (const p of rows) {
      checked++;
      const r = classifyExit(p, ctx);
      if (r.outcome === p.exitOutcome && r.score === p.exitScore) continue;
      changed++;
      updates.push(prisma.property.update({ where: { id: p.id }, data: { exitOutcome: r.outcome, exitScore: r.score, exitReasons: r.reasons as unknown as Prisma.InputJsonValue } }));
    }
    // a gruppi, per non tenere occupato il database
    for (let i = 0; i < updates.length; i += 200) await prisma.$transaction(updates.slice(i, i + 200));
  }
  return { checked, changed };
}

/**
 * Dopo un import di ritirati: ricalcola gli abbinamenti degli atti (gli immobili ritirati possono essere quelli venduti)
 * e poi l'esito di tutti i ritirati. Le richieste ravvicinate (un file dopo l'altro) si raccolgono in un'unica esecuzione,
 * 2 minuti dopo l'ultima.
 */
let timer: ReturnType<typeof setTimeout> | null = null;
let wantDeeds = false;
let busy = false;
export function refreshExits(opts: { rematchDeeds?: boolean } = {}): Promise<void> {
  wantDeeds ||= Boolean(opts.rematchDeeds);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (busy) {
      // già in corso: si riprova alla fine
      void refreshExits();
      return;
    }
    busy = true;
    const deeds = wantDeeds;
    wantDeeds = false;
    void (async () => {
      if (deeds) {
        const { matchDeeds } = await import('@/lib/deeds/match');
        const ids = (
          await prisma.saleDeed.findMany({
            where: { matchStatus: { in: ['NONE', 'REVIEW'] }, OR: [{ street: { not: null } }, { cap: { not: null } }] },
            select: { id: true },
          })
        ).map((d) => d.id);
        if (ids.length) await matchDeeds(ids).catch((e) => console.error('[esiti] abbinamento atti', e));
      }
      const r = await classifyExits();
      console.log(`[esiti] ritirati classificati: ${r.checked} controllati, ${r.changed} cambiati`);
    })()
      .catch((e) => console.error('[esiti]', e))
      .finally(() => {
        busy = false;
      });
  }, 120_000);
  return Promise.resolve();
}
