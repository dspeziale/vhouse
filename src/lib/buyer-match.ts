import { MUST_HAVE } from './client-request';
import { isBareOwnership } from './bare-ownership';

/**
 * Compatibilità tra la richiesta di un cliente (profilo acquirente) e un immobile: punteggio 0–100 e motivi leggibili.
 * Pesi: zona 30, budget 30, superficie 15, locali 10, caratteristiche richieste 15 (+ tipologia come filtro).
 * Con "allarga" le tolleranze crescono (budget +15%, superficie −15%, un locale in meno, zone dello stesso municipio).
 */

export interface BuyerCriteria {
  minBudget: number | null;
  maxBudget: number | null;
  minSurfaceSqm: number | null;
  minRooms: number | null;
  preferredZones: string[];
  mustHave: string[];
  propertyTypes: string[];
  contractType: string | null;
  isInvestor: boolean;
}

export interface MatchProperty {
  id: string;
  title: string;
  price: number;
  surfaceSqm: number;
  rooms: number | null;
  propertyType: string;
  contractType: string;
  comune: string;
  quartiere: string | null;
  municipio: string | null;
  zona: string | null;
  description: string | null;
  floor: string | null;
  advertiserType: string;
  zoneDeviationPct: number | null;
  createdAt: Date | string;
  features: Partial<Record<'hasTerrace' | 'hasBalcony' | 'hasGarden' | 'hasGarage' | 'hasParking' | 'hasElevator' | 'hasCellar', boolean>> | null;
}

export type ReasonTone = 'ok' | 'near' | 'no' | 'info';
export interface MatchReason {
  tone: ReasonTone;
  label: string;
}
export interface MatchResult {
  score: number;
  reasons: MatchReason[];
  /** fuori dai criteri anche con le tolleranze */
  excluded: boolean;
}

const norm = (s: string | null | undefined) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const eurK = (n: number) => (n >= 1_000_000 ? `€${(n / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 2 })} mln` : `€${Math.round(n / 1000)}k`);

/** Il profilo ha abbastanza criteri per abbinare? (almeno budget o zona specifica) */
export function hasUsefulCriteria(b: BuyerCriteria): boolean {
  const zones = b.preferredZones.filter((z) => norm(z) && norm(z) !== 'roma');
  return Boolean(b.maxBudget || zones.length || b.minSurfaceSqm || b.propertyTypes.length);
}

export function scoreMatch(b: BuyerCriteria, p: MatchProperty, opts: { widen?: boolean; zoneMunicipi?: Map<string, string> } = {}): MatchResult {
  const widen = Boolean(opts.widen);
  const reasons: MatchReason[] = [];
  let score = 0;
  let excluded = false;

  // contratto e tipologia: filtri netti
  const contract = b.contractType || 'VENDITA';
  if (p.contractType !== contract) excluded = true;
  if (b.propertyTypes.length) {
    const ok = b.propertyTypes.includes(p.propertyType) || (p.propertyType === 'ALTRO' && b.propertyTypes.includes('APPARTAMENTO'));
    const villaFamily = ['VILLA', 'VILLINO'];
    if (ok) reasons.push({ tone: 'ok', label: p.propertyType.charAt(0) + p.propertyType.slice(1).toLowerCase() });
    else if (villaFamily.includes(p.propertyType) && b.propertyTypes.some((t) => villaFamily.includes(t))) reasons.push({ tone: 'near', label: p.propertyType === 'VILLA' ? 'Villa (cercava villino)' : 'Villino (cercava villa)' });
    else if (p.propertyType === 'ATTICO' && b.propertyTypes.includes('APPARTAMENTO')) reasons.push({ tone: 'ok', label: 'Attico' });
    else excluded = true;
  }

  // zona (30)
  const zones = b.preferredZones.map(norm).filter((z) => z && z !== 'roma');
  if (!zones.length) {
    score += 30;
    if (b.preferredZones.some((z) => norm(z) === 'roma') && norm(p.comune) !== 'roma') {
      score -= 15;
      reasons.push({ tone: 'near', label: `${p.comune} (cercava Roma)` });
    }
  } else {
    const where = [p.quartiere, p.comune, p.zona].map(norm).filter(Boolean);
    const hit = zones.find((z) => where.some((w) => w === z || w.includes(z) || z.includes(w)));
    if (hit) {
      score += 30;
      reasons.push({ tone: 'ok', label: p.quartiere || p.comune });
    } else {
      const mun = p.municipio ? norm(p.municipio) : '';
      const near = mun && opts.zoneMunicipi ? zones.some((z) => opts.zoneMunicipi!.get(z) && norm(opts.zoneMunicipi!.get(z)) === mun) : false;
      if (near && widen) {
        score += 15;
        reasons.push({ tone: 'near', label: `${p.quartiere || p.comune}: zona vicina` });
      } else {
        excluded = true;
        reasons.push({ tone: 'no', label: `${p.quartiere || p.comune}: fuori zona` });
      }
    }
  }

  // budget (30)
  if (b.maxBudget) {
    const over = (p.price - b.maxBudget) / b.maxBudget;
    if (over <= 0) {
      score += 30;
      reasons.push({ tone: 'ok', label: `${eurK(p.price)} nel budget` });
    } else if (over <= 0.05) {
      score += 22;
      reasons.push({ tone: 'near', label: `${eurK(p.price)}: +${Math.round(over * 100)}% sul budget, trattabile` });
    } else if (over <= (widen ? 0.15 : 0.1)) {
      score += 10;
      reasons.push({ tone: 'near', label: `${eurK(p.price)}: +${Math.round(over * 100)}% sul budget` });
    } else {
      excluded = true;
      reasons.push({ tone: 'no', label: `${eurK(p.price)}: oltre budget` });
    }
  } else score += 20;
  if (b.minBudget && p.price < b.minBudget * (widen ? 0.6 : 0.75)) {
    score -= 10;
    reasons.push({ tone: 'near', label: 'Sotto la fascia di prezzo cercata' });
  }

  // superficie (15)
  if (b.minSurfaceSqm) {
    const ratio = p.surfaceSqm / b.minSurfaceSqm;
    if (ratio >= 1) {
      score += 15;
      reasons.push({ tone: 'ok', label: `${p.surfaceSqm} mq` });
    } else if (ratio >= (widen ? 0.85 : 0.9)) {
      score += 7;
      reasons.push({ tone: 'near', label: `${p.surfaceSqm} mq (−${Math.round((1 - ratio) * 100)}%)` });
    } else {
      excluded = true;
      reasons.push({ tone: 'no', label: `${p.surfaceSqm} mq: troppo piccolo` });
    }
  } else score += 10;

  // locali (10)
  if (b.minRooms) {
    if (!p.rooms) score += 5;
    else if (p.rooms >= b.minRooms) {
      score += 10;
      reasons.push({ tone: 'ok', label: `${p.rooms} locali` });
    } else if (p.rooms === b.minRooms - 1) {
      if (widen) {
        score += 3;
        reasons.push({ tone: 'near', label: `${p.rooms} locali (uno in meno)` });
      } else {
        excluded = true;
        reasons.push({ tone: 'no', label: `${p.rooms} locali` });
      }
    } else {
      excluded = true;
      reasons.push({ tone: 'no', label: `${p.rooms} locali` });
    }
  } else score += 7;

  // caratteristiche richieste (15)
  const wanted = MUST_HAVE.filter((f) => b.mustHave.some((m) => norm(m) === norm(f.key) || norm(m) === norm(f.label)));
  if (wanted.length) {
    const text = `${p.title} ${p.description || ''} ${p.floor || ''}`;
    let got = 0;
    for (const f of wanted) {
      const has = f.feature ? Boolean(p.features?.[f.feature]) || f.re.test(text) : f.text ? f.text.test(text) : false;
      if (has) got++;
      reasons.push({ tone: has ? 'ok' : 'no', label: has ? f.label : `senza ${f.label.toLowerCase()}` });
    }
    score += Math.round((15 * got) / wanted.length);
  } else score += 10;

  // segnali utili all'agente (la nuda proprietà costa meno per l'usufrutto: non è un affare)
  const bare = isBareOwnership(p.title, p.description);
  if (bare) reasons.push({ tone: 'info', label: 'Nuda proprietà' });
  if (!bare && p.zoneDeviationPct !== null && p.zoneDeviationPct <= -10) {
    score += 5;
    reasons.push({ tone: 'info', label: `Affare: ${Math.round(p.zoneDeviationPct)}% sul mercato` });
  }
  if (!bare && b.isInvestor && p.zoneDeviationPct !== null && p.zoneDeviationPct <= -15) score += 5;
  if (p.advertiserType === 'PRIVATO') reasons.push({ tone: 'info', label: 'Privato' });
  if (p.title.startsWith('[ASTA]')) reasons.push({ tone: 'info', label: 'Asta' });
  if (p.title.startsWith('[PREASTA]')) reasons.push({ tone: 'info', label: 'Preasta' });
  if (Date.now() - new Date(p.createdAt).getTime() < 7 * 86400000) reasons.push({ tone: 'info', label: 'Nuovo' });

  return { score: Math.max(0, Math.min(100, score)), reasons, excluded };
}
