import crypto from 'crypto';

export interface DedupCandidateInput {
  comune: string;
  quartiere?: string | null;
  address?: string | null;
  surfaceSqm: number;
  price: number;
  rooms?: number | null;
  description?: string | null;
}

export function normalizeText(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildDedupFingerprint(input: DedupCandidateInput): string {
  const comune = normalizeText(input.comune);
  const quartiere = normalizeText(input.quartiere || 'roma');
  // Bucket surface to nearest 5 sqm to catch minor rounding differences across portals
  const surfaceBucket = Math.round(input.surfaceSqm / 5) * 5;
  const rooms = input.rooms ?? 0;
  const raw = `${comune}|${quartiere}|${surfaceBucket}|${rooms}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = new Set(normalizeText(a).split(' ').filter((w) => w.length > 3));
  const setB = new Set(normalizeText(b).split(' ').filter((w) => w.length > 3));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Testo scritto dall'inserzionista (non generato dall'app dal titolo o dall'avviso email). */
export function isRealDescription(d: string | null | undefined): d is string {
  const t = (d || '').replace(/annuncio (ricevuto con l.avviso email|pubblicato su)[\s\S]*$/i, '').replace(/canone mensile/i, '').trim();
  return t.length >= 150;
}

/**
 * Due annunci si uniscono solo con una prova che sono lo stesso immobile: via corrispondente, descrizione simile
 * o stesso telefono. Zona, superficie e prezzo simili da soli non bastano: in un quartiere ci sono decine di
 * appartamenti di 90 m² allo stesso prezzo.
 */
export function hasStrongEvidence(reasons: string[], samePhone: boolean): boolean {
  return samePhone || reasons.includes('Indirizzo corrispondente') || reasons.includes('Descrizione simile');
}

export function computeDedupConfidence(a: DedupCandidateInput, b: DedupCandidateInput): {
  confidence: number;
  needsReview: boolean;
  reasons: string[];
} {
  let score = 0;
  const reasons: string[] = [];

  if (normalizeText(a.comune) === normalizeText(b.comune)) {
    score += 0.15;
  } else {
    return { confidence: 0, needsReview: false, reasons: ['Comune diverso'] };
  }

  if (a.quartiere && b.quartiere && normalizeText(a.quartiere) === normalizeText(b.quartiere)) {
    score += 0.15;
    reasons.push('Stesso quartiere');
  }

  const surfDiff = Math.abs(a.surfaceSqm - b.surfaceSqm) / Math.max(a.surfaceSqm, b.surfaceSqm, 1);
  if (surfDiff <= 0.03) {
    score += 0.25;
    reasons.push('Superficie quasi identica');
  } else if (surfDiff <= 0.08) {
    score += 0.15;
    reasons.push('Superficie compatibile');
  }

  const priceDiff = Math.abs(a.price - b.price) / Math.max(a.price, b.price, 1);
  if (priceDiff <= 0.02) {
    score += 0.2;
    reasons.push('Prezzo richiesto allineato');
  } else if (priceDiff <= 0.08) {
    score += 0.1;
    reasons.push('Fascia di prezzo simile');
  }

  if (a.address && b.address) {
    const addrSim = jaccardSimilarity(a.address, b.address);
    if (addrSim >= 0.5) {
      score += 0.15;
      reasons.push('Indirizzo corrispondente');
    }
  }

  // descrizioni generate dal titolo o dagli avvisi email ("Appartamento di 90 m² · Annuncio ricevuto con l'avviso email…"):
  // sono tutte uguali tra loro e non dicono niente sull'immobile
  if (isRealDescription(a.description) && isRealDescription(b.description)) {
    const descSim = jaccardSimilarity(a.description, b.description);
    if (descSim >= 0.4) {
      score += 0.15;
      reasons.push('Descrizione simile');
    }
  }

  const clamped = Math.min(1, Number(score.toFixed(2)));
  const needsReview = clamped >= 0.65 && clamped < 0.9;
  return { confidence: clamped, needsReview, reasons };
}
