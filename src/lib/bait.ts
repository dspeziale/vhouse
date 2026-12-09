import { prisma } from './prisma';
import { isJunkAdvertiserName } from './connectors/advertiser-name';

/**
 * Annunci "specchietto per le allodole": prezzi troppo belli per essere veri, messi per far chiamare
 * (l'immobile non c'è più, non è quello, o il prezzo non è reale). Non si può saperlo con certezza:
 * si sommano segnali verificabili e si indica il rischio con i motivi.
 *
 * Il segnale più forte: un grande affare che resta invenduto per mesi. Chi vende davvero sotto mercato vende in fretta.
 */

export type BaitLevel = 'ALTO' | 'MEDIO' | 'BASSO';
export interface BaitRisk {
  level: BaitLevel;
  points: number;
  reasons: string[];
}

export interface BaitInput {
  id: string;
  title: string;
  description: string | null;
  price: number;
  surfaceSqm: number;
  quartiere: string | null;
  comune: string;
  address: string | null;
  omiZoneSource: string | null;
  isAddressVerified: boolean;
  images: string[];
  advertiserType: string;
  advertiserName: string | null;
  advertiserPhone: string | null;
  daysOnMarket: number;
  zoneDeviationPct: number | null;
  priceHistory: { price: number }[];
  listings: { lastSeenAt: Date | string; source?: { code: string } | null }[];
}

export interface BaitContext {
  /** inserzionista → annunci in vendita e quanti molto sotto il mercato della zona */
  advertiser: Map<string, { total: number; cheap: number }>;
  /** testo della descrizione → in quanti annunci compare e in quante zone/prezzi diversi */
  text: Map<string, { count: number; variants: number }>;
}

const CHEAP = -25;
/** fonti senza foto né descrizione completa (elenchi importati, avvisi email, inserimenti a mano) */
const POOR_SOURCES = new Set(['import-elenchi', 'avvisi-email', 'csv-import', 'manual']);
const CLICKBAIT = /\b(occasion(e|issima)|affar(e|one)|imperdibil[ei]|prezzo\s+(shock|incredibile|stracciato)|sotto\s*costo|svendo|svendit|urgent[ei]ssim|da\s+non\s+perdere)\b/i;

export function advertiserKey(p: Pick<BaitInput, 'advertiserPhone' | 'advertiserName'>): string | null {
  const digits = (p.advertiserPhone || '').replace(/\D/g, '').replace(/^(0039|39)(?=3|0)/, '');
  if (digits.length >= 8) return `t:${digits}`;
  if (isJunkAdvertiserName(p.advertiserName)) return null;
  const name = (p.advertiserName || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return name.length >= 4 ? `n:${name}` : null;
}

/** impronta della descrizione (senza numeri: metri, prezzi e piani cambiano tra copie dello stesso testo) */
export function textKey(description: string | null): string | null {
  const t = (description || '')
    .toLowerCase()
    .replace(/annuncio ricevuto con l'avviso email[\s\S]*$/, '')
    .replace(/[\d.,€]+/g, ' ')
    .replace(/[^a-zà-ù]+/g, ' ')
    .trim();
  return t.length >= 120 ? t.slice(0, 240) : null;
}

/** Contesto dagli annunci in vendita già caricati (pagina Affari). */
export function buildBaitContext(rows: BaitInput[]): BaitContext {
  const advertiser = new Map<string, { total: number; cheap: number }>();
  const textVariants = new Map<string, Set<string>>();
  const textCount = new Map<string, number>();
  for (const p of rows) {
    if (p.advertiserType !== 'PRIVATO') {
      const k = advertiserKey(p);
      if (k) {
        const a = advertiser.get(k) || { total: 0, cheap: 0 };
        a.total++;
        if (p.zoneDeviationPct !== null && p.zoneDeviationPct <= CHEAP) a.cheap++;
        advertiser.set(k, a);
      }
    }
    const t = textKey(p.description);
    if (t) {
      textCount.set(t, (textCount.get(t) || 0) + 1);
      textVariants.set(t, (textVariants.get(t) || new Set()).add(`${p.quartiere || p.comune}|${p.price}`));
    }
  }
  const text = new Map<string, { count: number; variants: number }>();
  for (const [k, c] of textCount) if (c >= 2) text.set(k, { count: c, variants: textVariants.get(k)!.size });
  return { advertiser, text };
}

/** Contesto per un solo immobile (scheda): conteggi nel database. */
export async function baitContextFor(p: BaitInput): Promise<BaitContext> {
  const ctx: BaitContext = { advertiser: new Map(), text: new Map() };
  const active = { status: { in: ['ACTIVE', 'PRICE_REDUCED'] as ('ACTIVE' | 'PRICE_REDUCED')[] }, contractType: 'VENDITA' as const };
  const k = advertiserKey(p);
  if (k && p.advertiserType !== 'PRIVATO') {
    const where = k.startsWith('t:') ? { advertiserPhone: { contains: k.slice(-8) } } : { advertiserName: { equals: p.advertiserName!, mode: 'insensitive' as const } };
    const [total, cheap] = await Promise.all([
      prisma.property.count({ where: { ...active, ...where } }),
      prisma.property.count({ where: { ...active, ...where, zoneDeviationPct: { lte: CHEAP } } }),
    ]);
    ctx.advertiser.set(k, { total, cheap });
  }
  const t = textKey(p.description);
  if (t && p.description) {
    // stesso inizio di descrizione (le prime 80 lettere del testo originale)
    const head = p.description.slice(0, 80);
    const same = await prisma.property.findMany({ where: { ...active, description: { startsWith: head } }, select: { quartiere: true, comune: true, price: true }, take: 50 });
    if (same.length >= 2) ctx.text.set(t, { count: same.length, variants: new Set(same.map((s) => `${s.quartiere || s.comune}|${s.price}`)).size });
  }
  return ctx;
}

/**
 * Rischio "specchietto" di un annuncio. discountPct: sconto sul valore stimato (negativo = sotto il valore);
 * se manca si usa lo scostamento dagli annunci della zona. Le aste (vendite giudiziarie) non si valutano.
 */
export function assessBait(p: BaitInput, ctx: BaitContext | null, discountPct?: number | null): BaitRisk | null {
  if (/^\[ASTA\]/.test(p.title)) return null;
  const disc = discountPct ?? p.zoneDeviationPct;
  const reasons: string[] = [];
  let pts = 0;
  const add = (n: number, why: string) => {
    pts += n;
    reasons.push(why);
  };
  const days = p.daysOnMarket || 0;
  const months = Math.round(days / 30);
  const changed = p.priceHistory.some((h) => h.price && h.price !== p.price);

  // 1. grande affare ancora invenduto dopo mesi
  if (disc !== null && disc !== undefined) {
    if (days >= 365 && disc <= -25) add(35, `Online da oltre ${Math.floor(days / 365) > 1 ? `${Math.floor(days / 365)} anni` : 'un anno'} a un prezzo del ${Math.abs(Math.round(disc))}% sotto il mercato: un vero affare si vende in fretta.`);
    else if (days >= 180 && disc <= -20) add(25, `Online da ${months} mesi a un prezzo del ${Math.abs(Math.round(disc))}% sotto il mercato: un vero affare non resta invenduto così a lungo.`);
    else if (days >= 120 && disc <= -30) add(20, `Online da ${months} mesi nonostante uno sconto del ${Math.abs(Math.round(disc))}%.`);
    if (days >= 180 && disc <= -20 && !changed) add(5, 'Il prezzo non è mai cambiato in tutto questo tempo.');
    // 2. sconto estremo
    if (disc <= -40) add(15, `Sconto del ${Math.abs(Math.round(disc))}%: troppo alto per il mercato libero.`);
    else if (disc <= -30) add(7, `Sconto del ${Math.abs(Math.round(disc))}%: molto alto.`);
  }
  // 3. inserzionista con tanti "affari"
  const ak = advertiserKey(p);
  const adv = ak ? ctx?.advertiser.get(ak) : undefined;
  if (adv && adv.total >= 4 && adv.cheap / adv.total >= 0.4) add(15, `Lo stesso inserzionista ha ${adv.total} annunci in vendita e ${adv.cheap} sono molto sotto il mercato della zona.`);
  // 4. stesso testo usato per più annunci con zona o prezzo diversi
  const tk = textKey(p.description);
  const tx = tk ? ctx?.text.get(tk) : undefined;
  if (tx && tx.count >= 3 && tx.variants >= 3) add(12, `La stessa descrizione compare in ${tx.count} annunci con zona o prezzo diversi.`);
  // 5. non più visto sul sito di origine (solo fonti che si ricontrollano: gli avvisi email non tornano a vedere l'annuncio)
  const recrawled = p.listings.filter((l) => l.source?.code !== 'avvisi-email');
  const lastSeen = Math.max(0, ...recrawled.map((l) => +new Date(l.lastSeenAt)));
  const unseen = lastSeen ? Math.floor((Date.now() - lastSeen) / 86400000) : 0;
  if (unseen >= 14) add(10, `Non più trovato sul sito d'origine da ${unseen} giorni: potrebbe essere già venduto o ritirato.`);
  // 6. foto, indirizzo, testo (non per gli annunci arrivati solo da elenchi/avvisi/inserimenti: foto e testo lì non ci sono per costruzione)
  const poorSource = p.listings.length > 0 && p.listings.every((l) => POOR_SOURCES.has(l.source?.code || ''));
  const photos = p.images?.length || 0;
  if (!poorSource && photos === 0) add(12, 'Nessuna foto.');
  else if (!poorSource && photos <= 3) add(6, `Solo ${photos} foto.`);
  // la via può essere scritta solo nel titolo ("Appartamento in Via Buonconvento, 53, Trullo")
  const streetInTitle = /\b(via|viale|v\.le|piazza|p\.za|largo|corso|circonvallazione|lungotevere|vicolo|piazzale|strada|borgo|salita)\s+[a-zà-ù']{3,}/i.test(p.title);
  if (!p.address && !streetInTitle && p.omiZoneSource !== 'COORDINATE' && !p.isAddressVerified) add(6, 'Nessun indirizzo, solo la zona.');
  if (!poorSource && (p.description || '').replace(/annuncio ricevuto con l'avviso email[\s\S]*$/, '').trim().length < 250) add(6, 'Descrizione molto breve.');
  if (CLICKBAIT.test(p.title)) add(6, 'Titolo da richiamo ("occasione", "affare", "imperdibile"…).');
  // 7. chi vende
  if (p.advertiserType === 'PRIVATO') pts -= 5;
  else if (disc !== null && disc !== undefined && disc <= -25) add(4, "Pubblicato da un'agenzia: gli specchietti sono quasi sempre di agenzie.");

  pts = Math.max(0, Math.min(100, pts));
  const level: BaitLevel = pts >= 45 ? 'ALTO' : pts >= 25 ? 'MEDIO' : 'BASSO';
  return { level, points: pts, reasons };
}
