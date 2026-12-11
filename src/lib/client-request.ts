/**
 * Richiesta di un cliente scritta a parole ("trilocale a Monteverde max 350 mila con terrazzo e box")
 * → criteri strutturati. Solo regole, nessun servizio esterno: usabile sia nel browser sia sul server.
 */

export interface ParsedRequest {
  contract: 'VENDITA' | 'AFFITTO' | null;
  propertyTypes: string[];
  minRooms: number | null;
  minBudget: number | null;
  maxBudget: number | null;
  minSqm: number | null;
  maxSqm: number | null;
  zones: string[];
  mustHave: string[];
  isInvestor: boolean;
  onlyPrivate: boolean;
  auctions: boolean;
  /** parole non interpretate (restano come testo libero) */
  leftover: string;
}

/** Caratteristiche riconosciute: etichetta salvata nel profilo → campo dell'immobile (o testo da cercare) */
export const MUST_HAVE: { key: string; label: string; re: RegExp; feature?: 'hasTerrace' | 'hasBalcony' | 'hasGarden' | 'hasGarage' | 'hasParking' | 'hasElevator' | 'hasCellar'; text?: RegExp }[] = [
  { key: 'terrazzo', label: 'Terrazzo', re: /\bterrazz[oi]\b|\bterrazzin[oi]\b/i, feature: 'hasTerrace' },
  { key: 'balcone', label: 'Balcone', re: /\bbalcon[ei]\b/i, feature: 'hasBalcony' },
  { key: 'giardino', label: 'Giardino', re: /\bgiardin[oi]\b/i, feature: 'hasGarden' },
  { key: 'box', label: 'Box auto', re: /\b(box|garage|autorimessa)\b/i, feature: 'hasGarage' },
  { key: 'posto auto', label: 'Posto auto', re: /\bpost[oi] auto\b/i, feature: 'hasParking' },
  { key: 'ascensore', label: 'Ascensore', re: /\bascensore\b/i, feature: 'hasElevator' },
  { key: 'cantina', label: 'Cantina', re: /\bcantin[ae]\b/i, feature: 'hasCellar' },
  { key: 'piano alto', label: 'Piano alto', re: /\bpiano alto\b|\bpiani alti\b|\bultimo piano\b/i, text: /\b(ultimo piano|piano alto|attico|[4-9]°? piano|(quarto|quinto|sesto|settimo|ottavo) piano)\b/i },
  { key: 'luminoso', label: 'Luminoso', re: /\bluminos[oa]\b/i, text: /\bluminos/i },
  { key: 'ristrutturato', label: 'Ristrutturato', re: /\bristrutturat[oa]\b|\bnuov[oa] costruzione\b/i, text: /\bristrutturat|nuova costruzione|completamente rinnovat/i },
  { key: 'da ristrutturare', label: 'Da ristrutturare', re: /\bda ristrutturare\b/i, text: /\bda ristrutturare|da rimodernare|da riattare/i },
  { key: 'vista', label: 'Vista', re: /\bvista\b|\bpanoramic[oa]\b/i, text: /\bvista|panoramic/i },
  { key: 'doppi servizi', label: 'Doppi servizi', re: /\bdoppi servizi\b|\b2 bagni\b|\bdue bagni\b/i, text: /\bdoppi servizi|2 bagni|due bagni/i },
];

const TYPES: { re: RegExp; type: string; rooms?: number }[] = [
  { re: /\bmonolocal[ei]\b/i, type: 'APPARTAMENTO', rooms: 1 },
  { re: /\bbilocal[ei]\b/i, type: 'APPARTAMENTO', rooms: 2 },
  { re: /\btrilocal[ei]\b/i, type: 'APPARTAMENTO', rooms: 3 },
  { re: /\bquadrilocal[ei]\b/i, type: 'APPARTAMENTO', rooms: 4 },
  { re: /\b(pentalocal[ei]|plurilocal[ei])\b/i, type: 'APPARTAMENTO', rooms: 5 },
  { re: /\battic[oi]\b/i, type: 'ATTICO' },
  { re: /\bvill[ae]\b(?!\s+(san|santa|adriana|borghese|ada|glori|pamphili|torlonia|gordiani|bonelli|de sanctis|lais))/i, type: 'VILLA' },
  { re: /\bvillin[oi]\b|\bvillett[ae]\b|\bschiera\b/i, type: 'VILLINO' },
  { re: /\bloft\b|\bopen space\b/i, type: 'LOFT' },
  { re: /\buffic[io]\b|\bstudio professionale\b/i, type: 'UFFICIO' },
  { re: /\bnegozi?o?\b|\blocale commerciale\b|\bc\/1\b/i, type: 'NEGOZIO' },
  { re: /\bterren[oi]\b/i, type: 'TERRENO' },
  { re: /\bappartament[oi]\b/i, type: 'APPARTAMENTO' },
];

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "350 mila", "350k", "350.000", "1,2 milioni", "€ 350000" → euro */
function money(raw: string, unit?: string): number | null {
  const n = Number(raw.replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = (unit || '').toLowerCase();
  if (/^(mln|milion|milioni|m)$/.test(u)) return Math.round(n * 1_000_000);
  if (/^(k|mila|mille|kappa)$/.test(u)) return Math.round(n * 1000);
  // numeri piccoli senza unità: migliaia ("max 350")
  return n < 5000 ? Math.round(n * 1000) : Math.round(n);
}

const MONEY = String.raw`(?:€\s*)?(\d{1,3}(?:[.\s]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|mila|mille|mln|milioni|milione|m)?\b(?:\s*(?:€|euro))?`;

export function parseRequest(text: string, knownZones: string[] = []): ParsedRequest {
  const out: ParsedRequest = {
    contract: null,
    propertyTypes: [],
    minRooms: null,
    minBudget: null,
    maxBudget: null,
    minSqm: null,
    maxSqm: null,
    zones: [],
    mustHave: [],
    isInvestor: false,
    onlyPrivate: false,
    auctions: false,
    leftover: '',
  };
  let t = ` ${text.replace(/\s+/g, ' ')} `;

  if (/\b(affitt\w*|in locazione|canone|al mese|\/mese)\b/i.test(t)) out.contract = 'AFFITTO';
  else if (/\b(compr\w*|acquist\w*|vendita|in vendita)\b/i.test(t)) out.contract = 'VENDITA';
  if (/\binvestiment\w*|\binvestitor\w*|\bmessa a reddito|\brendit\w*/i.test(t)) out.isInvestor = true;
  if (/\bda privat[oi]\b|\bsolo privat[oi]\b|\bno agenzi\w*/i.test(t)) out.onlyPrivate = true;
  if (/\baste?\b|\ball['’]asta\b/i.test(t)) out.auctions = true;

  // superficie: "almeno 80 mq", "80-100 mq", "tra 80 e 100 metri", "max 120 mq"
  let m = /\b(?:tra|da)?\s*(\d{2,4})\s*(?:-|–|a|e)\s*(\d{2,4})\s*(?:mq|m2|m²|metri(?: quadri)?)\b/i.exec(t);
  if (m) {
    out.minSqm = Number(m[1]);
    out.maxSqm = Number(m[2]);
    t = t.replace(m[0], ' ');
  } else {
    m = /\b(max|massimo|fino a|non oltre|entro)\s*(\d{2,4})\s*(?:mq|m2|m²|metri(?: quadri)?)\b/i.exec(t);
    if (m) {
      out.maxSqm = Number(m[2]);
      t = t.replace(m[0], ' ');
    }
    m = /\b(?:(?:almeno|minimo|min|da|oltre|sopra|più di)\s*)?(\d{2,4})\s*(?:mq|m2|m²|metri(?: quadri)?)\b/i.exec(t);
    if (m) {
      out.minSqm = Number(m[1]);
      t = t.replace(m[0], ' ');
    }
  }

  // budget: "tra 300 e 400 mila", "da 250k a 320k", "max 350 mila", "budget 400.000", "fino a 1,2 milioni"
  m = new RegExp(String.raw`\b(?:tra|da)\s*${MONEY}\s*(?:e|a|-)\s*${MONEY}`, 'i').exec(t);
  if (m) {
    out.minBudget = money(m[1], m[2] || m[4]);
    out.maxBudget = money(m[3], m[4]);
    t = t.replace(m[0], ' ');
  } else {
    m = new RegExp(String.raw`\b(?:max|massimo|fino a|non oltre|entro|budget(?: di| massimo)?|spesa(?: massima)?|sotto i?|a meno di|al massimo)\s*(?:di\s*)?${MONEY}`, 'i').exec(t);
    if (m) {
      out.maxBudget = money(m[1], m[2]);
      t = t.replace(m[0], ' ');
    }
    m = new RegExp(String.raw`\b(?:almeno|minimo|da|oltre|sopra i?|più di)\s*${MONEY}`, 'i').exec(t);
    if (m && (m[2] || /€|euro/i.test(m[0]) || Number(m[1].replace(/\D/g, '')) >= 50)) {
      const v = money(m[1], m[2]);
      if (v && v >= 20000) {
        out.minBudget = v;
        t = t.replace(m[0], ' ');
      }
    }
    if (out.maxBudget === null) {
      // cifra con unità monetaria isolata: "350 mila", "€ 400.000"
      m = new RegExp(String.raw`(?:€\s*(\d{1,3}(?:[.\s]\d{3})+|\d+)|(\d+(?:[.,]\d+)?)\s*(k|mila|mln|milioni|milione)\b|(\d{1,3}(?:\.\d{3}){1,2})\s*(?:€|euro)?)`, 'i').exec(t);
      if (m) {
        const v = m[1] ? money(m[1]) : m[2] ? money(m[2], m[3]) : money(m[4]);
        if (v && v >= 20000) {
          out.maxBudget = v;
          t = t.replace(m[0], ' ');
        }
      }
    }
  }
  if (out.contract === 'AFFITTO') {
    // canoni: "max 1200 euro" non sono migliaia
    const raw = /\b(?:max|massimo|fino a|budget|entro)\s*(?:di\s*)?(\d{3,5})\b/i.exec(text);
    if (raw && Number(raw[1]) < 20000) out.maxBudget = Number(raw[1]);
  }

  // locali: "3 locali", "almeno 2 camere", "tre camere da letto"
  const words: Record<string, number> = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6 };
  m = /\b(?:almeno\s*)?(\d|un[oa]?|due|tre|quattro|cinque|sei)\s*(?:locali|vani)\b/i.exec(t);
  if (m) {
    out.minRooms = Number(m[1]) || words[m[1].toLowerCase()] || null;
    t = t.replace(m[0], ' ');
  }
  m = /\b(?:almeno\s*)?(\d|un[oa]?|due|tre|quattro|cinque)\s*(?:camer[ae](?: da letto)?|stanz[ae] da letto)\b/i.exec(t);
  if (m) {
    const beds = Number(m[1]) || words[m[1].toLowerCase()] || 0;
    if (beds) out.minRooms = Math.max(out.minRooms ?? 0, beds + 1);
    t = t.replace(m[0], ' ');
  }

  for (const ty of TYPES) {
    const mm = ty.re.exec(t);
    if (!mm) continue;
    if (!out.propertyTypes.includes(ty.type)) out.propertyTypes.push(ty.type);
    if (ty.rooms && (out.minRooms === null || ty.rooms < out.minRooms)) out.minRooms = out.minRooms ?? ty.rooms;
    t = t.replace(mm[0], ' ');
  }

  for (const f of MUST_HAVE) {
    const mm = f.re.exec(t);
    if (!mm) continue;
    out.mustHave.push(f.key);
    t = t.replace(mm[0], ' ');
  }

  // zone: nomi noti (quartieri e comuni), i più lunghi prima; "zona Prati", "a Monteverde", "vicino Eur"
  const tl = strip(t);
  const names = [...new Set(knownZones.filter((z) => z && z.length >= 3))].sort((a, b) => b.length - a.length);
  let used = tl;
  for (const z of names) {
    const zz = strip(z).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9])${zz}(?=$|[^a-z0-9])`, 'i');
    if (re.test(used)) {
      // "Roma" da sola non restringe se ci sono altre zone
      out.zones.push(z);
      used = used.replace(re, ' ');
    }
  }
  if (out.zones.length > 1) out.zones = out.zones.filter((z) => strip(z) !== 'roma');

  out.leftover = used
    .replace(/\b(cerca|cerco|cerchiamo|vorrebbe|vuole|cliente|un|una|uno|il|la|lo|le|gli|i|di|da|a|in|con|e|per|zona|zone|quartiere|vicino|nei pressi|pressi|o|oppure|max|massimo|budget|euro|mq|almeno|possibilmente|anche|meglio|se|ok|tipo|tra|fino|al|alla|del|della|dei|delle|che|sia|non|piu|più|preferibilmente|appartamento|casa|vendita|acquisto|comprare|affitto|investimento|privato|privati)\b/gi, ' ')
    .replace(/[^\p{L}\d' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

/** Riassunto leggibile dei criteri ("Trilocale · Monteverde, Gianicolense · fino a €350.000 · ≥ 80 mq · terrazzo, box"). */
export function describeRequest(p: Pick<ParsedRequest, 'contract' | 'propertyTypes' | 'minRooms' | 'minBudget' | 'maxBudget' | 'minSqm' | 'maxSqm' | 'zones' | 'mustHave' | 'isInvestor'>): string {
  const eur = (n: number) => `€${n.toLocaleString('it-IT')}`;
  const parts: string[] = [];
  if (p.contract === 'AFFITTO') parts.push('Locazione');
  if (p.propertyTypes.length) parts.push(p.propertyTypes.map((t) => t.charAt(0) + t.slice(1).toLowerCase()).join(' o '));
  if (p.minRooms) parts.push(`≥ ${p.minRooms} locali`);
  if (p.zones.length) parts.push(p.zones.join(', '));
  if (p.minBudget && p.maxBudget) parts.push(`${eur(p.minBudget)}–${eur(p.maxBudget)}`);
  else if (p.maxBudget) parts.push(`fino a ${eur(p.maxBudget)}`);
  else if (p.minBudget) parts.push(`da ${eur(p.minBudget)}`);
  if (p.minSqm && p.maxSqm) parts.push(`${p.minSqm}–${p.maxSqm} mq`);
  else if (p.minSqm) parts.push(`≥ ${p.minSqm} mq`);
  else if (p.maxSqm) parts.push(`≤ ${p.maxSqm} mq`);
  if (p.mustHave.length) parts.push(p.mustHave.join(', '));
  if (p.isInvestor) parts.push('investimento');
  return parts.join(' · ') || 'Nessun criterio';
}
