import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { normText } from './normalize';

/**
 * Abbinamento atto ↔ annuncio, solo con regole (nessuna AI). Punteggio 0–100:
 *   via presente nell'indirizzo o nel titolo +35, stesso civico +15, stessa zona/CAP +10,
 *   superficie entro il 4% +20 (entro il 10% +12, oltre il 20% −15), stessi vani +5,
 *   prezzo dell'atto tra l'80% e il 102% del richiesto +20 (70–108% +10, altrimenti −10),
 *   annuncio ritirato entro 4 mesi dall'atto +10.
 * Un annuncio pubblicato più di 30 giorni dopo l'atto non è mai candidato.
 * ≥75 abbinamento probabile (AUTO), 50–74 da verificare (REVIEW), sotto: nessun abbinamento.
 */
export const AUTO_THRESHOLD = 75;
export const REVIEW_THRESHOLD = 50;

export interface DeedForMatch {
  id: string;
  deedDate: Date;
  street: string | null;
  civic: string | null;
  comune: string;
  cap: string | null;
  zone: string | null;
  locationId: string | null;
  surfaceSqm: number | null;
  rooms: number | null;
  price: number;
}

export interface Candidate {
  propertyId: string;
  score: number;
  reasons: string[];
  title?: string;
  price?: number;
}

const PROPERTY_SELECT = {
  id: true,
  title: true,
  address: true,
  comune: true,
  quartiere: true,
  locationId: true,
  surfaceSqm: true,
  rooms: true,
  price: true,
  status: true,
  publishedAt: true,
  lastVerifiedAt: true,
} satisfies Prisma.PropertySelect;
type Prop = Prisma.PropertyGetPayload<{ select: typeof PROPERTY_SELECT }>;

const DAY = 86400000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function scoreCandidate(d: DeedForMatch, p: Prop): Candidate | null {
  if (p.publishedAt.getTime() > d.deedDate.getTime() + 30 * DAY) return null;
  let score = 0;
  const reasons: string[] = [];
  const text = ` ${normText(`${p.address || ''} ${p.title}`)} `;

  if (d.street && text.includes(` ${d.street} `)) {
    score += 35;
    reasons.push('stessa via');
    // "12a" deve trovare anche "12 a"
    const civicRe = d.civic ? escapeRe(d.civic).replace(/^(\d+)([a-z])$/, '$1\\s?$2') : '';
    if (d.civic && new RegExp(`\\b${escapeRe(d.street)}\\s+(n\\s+)?${civicRe}\\b`).test(text)) {
      score += 15;
      reasons.push(`civico ${d.civic}`);
    }
  }
  const sameZone =
    (d.locationId && p.locationId === d.locationId) ||
    (d.zone && p.quartiere && normText(d.zone) === normText(p.quartiere)) ||
    (d.cap && text.includes(` ${d.cap} `));
  if (sameZone) {
    score += 10;
    reasons.push('stessa zona');
  }
  if (d.surfaceSqm && p.surfaceSqm) {
    const diff = Math.abs(d.surfaceSqm - p.surfaceSqm) / Math.max(d.surfaceSqm, p.surfaceSqm);
    if (diff <= 0.04) {
      score += 20;
      reasons.push('superficie uguale');
    } else if (diff <= 0.1) {
      score += 12;
      reasons.push('superficie simile');
    } else if (diff > 0.2) score -= 15;
  }
  if (d.rooms && p.rooms && Math.round(d.rooms) === p.rooms) {
    score += 5;
    reasons.push('stessi vani');
  }
  if (p.price > 0) {
    const ratio = d.price / p.price;
    if (ratio >= 0.8 && ratio <= 1.02) {
      score += 20;
      reasons.push(`prezzo ${Math.round((ratio - 1) * 100)}% sul richiesto`);
    } else if (ratio >= 0.7 && ratio <= 1.08) {
      score += 10;
      reasons.push(`prezzo ${Math.round((ratio - 1) * 100)}% sul richiesto`);
    } else score -= 10;
  }
  if (p.status === 'REMOVED' && Math.abs(p.lastVerifiedAt.getTime() - d.deedDate.getTime()) <= 120 * DAY) {
    score += 10;
    reasons.push('annuncio ritirato vicino alla data dell’atto');
  }
  return { propertyId: p.id, score: Math.max(0, Math.min(100, score)), reasons, title: p.title, price: p.price };
}

/** Candidati: stessa via nel testo dell'annuncio, oppure stessa zona con superficie e prezzo compatibili. */
async function findCandidates(d: DeedForMatch): Promise<Prop[]> {
  const base: Prisma.PropertyWhereInput = {
    contractType: 'VENDITA',
    isDemoData: false,
    comune: { equals: d.comune, mode: 'insensitive' },
    publishedAt: { lte: new Date(d.deedDate.getTime() + 30 * DAY) },
  };
  const or: Prisma.PropertyWhereInput[] = [];
  if (d.street && d.street.length >= 5) {
    // la parola più lunga della via basta per filtrare; il controllo esatto è nel punteggio
    const word = d.street.split(' ').sort((a, b) => b.length - a.length)[0];
    if (word.length >= 4) or.push({ OR: [{ address: { contains: word, mode: 'insensitive' } }, { title: { contains: word, mode: 'insensitive' } }] });
  }
  const zoneOr: Prisma.PropertyWhereInput[] = [];
  if (d.locationId) zoneOr.push({ locationId: d.locationId });
  if (d.zone) zoneOr.push({ quartiere: { equals: d.zone, mode: 'insensitive' } });
  if (zoneOr.length) {
    or.push({
      AND: [
        { OR: zoneOr },
        d.surfaceSqm ? { surfaceSqm: { gte: Math.floor(d.surfaceSqm * 0.9), lte: Math.ceil(d.surfaceSqm * 1.1) } } : {},
        { price: { gte: Math.floor(d.price / 1.08), lte: Math.ceil(d.price / 0.7) } },
      ],
    });
  }
  if (!or.length) return [];
  return prisma.property.findMany({ where: { ...base, OR: or }, select: PROPERTY_SELECT, take: 80 });
}

export async function rankCandidates(d: DeedForMatch, exclude: Set<string>): Promise<Candidate[]> {
  const props = await findCandidates(d);
  return props
    .filter((p) => !exclude.has(p.id))
    .map((p) => scoreCandidate(d, p))
    .filter((c): c is Candidate => Boolean(c && c.score >= 35))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

/** Annunci già abbinati con certezza a un altro atto: non si riusano. */
async function lockedProperties(exceptDeedId?: string): Promise<Set<string>> {
  const rows = await prisma.saleDeed.findMany({
    where: { matchStatus: { in: ['CONFIRMED', 'AUTO'] }, propertyId: { not: null }, ...(exceptDeedId ? { id: { not: exceptDeedId } } : {}) },
    select: { propertyId: true },
  });
  return new Set(rows.map((r) => r.propertyId!));
}

/** Segna l'immobile come venduto (o toglie il segno se l'atto non è più abbinato). */
export async function applySale(propertyId: string, deed: { price: number; deedDate: Date } | null) {
  await prisma.property.update({
    where: { id: propertyId },
    data: deed ? { soldPrice: deed.price, soldAt: deed.deedDate } : { soldPrice: null, soldAt: null },
  });
}

/** Calcola l'abbinamento di un elenco di atti (non tocca quelli confermati o rifiutati a mano). */
export async function matchDeeds(ids: string[]): Promise<{ auto: number; review: number; none: number }> {
  const out = { auto: 0, review: 0, none: 0 };
  const locked = await lockedProperties();
  const deeds = await prisma.saleDeed.findMany({
    where: { id: { in: ids }, matchStatus: { in: ['NONE', 'REVIEW', 'AUTO'] } },
    orderBy: { deedDate: 'asc' },
  });
  for (const d of deeds) {
    if (d.matchStatus === 'AUTO' && d.propertyId) locked.delete(d.propertyId);
    const ranked = await rankCandidates(d, locked);
    const best = ranked[0];
    const status = !best ? 'NONE' : best.score >= AUTO_THRESHOLD ? 'AUTO' : best.score >= REVIEW_THRESHOLD ? 'REVIEW' : 'NONE';
    const propertyId = status === 'NONE' ? null : best.propertyId;
    if (d.propertyId && d.propertyId !== propertyId && d.matchStatus === 'AUTO') await applySale(d.propertyId, null);
    await prisma.saleDeed.update({
      where: { id: d.id },
      data: {
        matchStatus: status,
        matchScore: best?.score ?? null,
        matchReasons: status === 'NONE' ? [] : best.reasons,
        propertyId,
        candidates: ranked.length ? (ranked as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      },
    });
    if (status === 'AUTO') {
      locked.add(best.propertyId);
      await applySale(best.propertyId, d);
      out.auto++;
    } else if (status === 'REVIEW') out.review++;
    else out.none++;
  }
  return out;
}
