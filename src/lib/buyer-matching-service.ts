import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hasUsefulCriteria, scoreMatch, type BuyerCriteria, type MatchProperty, type MatchResult } from '@/lib/buyer-match';

/**
 * Abbinamenti clienti ↔ immobili (pagina Abbinamenti, scheda immobile "A chi proporlo").
 * Prefiltro nel database con tolleranze larghe, poi punteggio e motivi con scoreMatch.
 */

/** clienti chiusi, persi o archiviati: niente abbinamenti */
const inactive = (status: string | null | undefined) => /PERS|CHIUS|ARCHIV|NON.?INTERESS|ACQUISTATO/i.test(status || '');

const ACTIVE = { notIn: ['ARCHIVED', 'REMOVED'] } as Prisma.EnumPropertyStatusFilter;

const norm = (s: string | null | undefined) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const MATCH_PROPERTY_SELECT = {
  id: true,
  title: true,
  price: true,
  surfaceSqm: true,
  pricePerSqm: true,
  rooms: true,
  propertyType: true,
  contractType: true,
  comune: true,
  quartiere: true,
  municipio: true,
  zona: true,
  description: true,
  floor: true,
  advertiserType: true,
  advertiserPhone: true,
  zoneDeviationPct: true,
  omiZone: true,
  latestScore: true,
  createdAt: true,
  images: true,
  status: true,
  features: { select: { hasTerrace: true, hasBalcony: true, hasGarden: true, hasGarage: true, hasParking: true, hasElevator: true, hasCellar: true } },
  listings: { select: { originalUrl: true }, take: 1, orderBy: { lastSeenAt: 'desc' as const } },
} satisfies Prisma.PropertySelect;

export type MatchPropertyRow = Prisma.PropertyGetPayload<{ select: typeof MATCH_PROPERTY_SELECT }>;

type BuyerWithContact = Prisma.BuyerGetPayload<{ include: { contact: { select: { id: true; firstName: true; lastName: true; phone: true; phone2: true; email: true; commercialStatus: true; contractIntent: true; rating: true } } } }>;

export function criteriaOf(b: BuyerWithContact): BuyerCriteria {
  const intent = b.contact.contractIntent || '';
  return {
    minBudget: b.minBudget,
    maxBudget: b.maxBudget,
    minSurfaceSqm: b.minSurfaceSqm,
    minRooms: b.minRooms,
    preferredZones: b.preferredZones,
    mustHave: b.mustHave,
    propertyTypes: b.propertyTypes,
    contractType: b.contractType || (/^(LOCAZIONE|AFFITTO|R)$/i.test(intent) ? 'AFFITTO' : 'VENDITA'),
    isInvestor: b.isInvestor,
  };
}

let municipiCache: { at: number; map: Map<string, string> } | null = null;
/** quartiere/zona → municipio, per le "zone vicine" */
export async function zoneMunicipi(): Promise<Map<string, string>> {
  if (municipiCache && Date.now() - municipiCache.at < 3600_000) return municipiCache.map;
  const locs = await prisma.location.findMany({ where: { municipio: { not: null } }, select: { name: true, municipio: true } });
  const map = new Map(locs.map((l) => [norm(l.name), l.municipio as string]));
  municipiCache = { at: Date.now(), map };
  return map;
}

/** Prefiltro largo nel database (le tolleranze esatte le applica scoreMatch). */
function candidateWhere(c: BuyerCriteria, municipi: Map<string, string>, widen: boolean): Prisma.PropertyWhereInput {
  const and: Prisma.PropertyWhereInput[] = [];
  const where: Prisma.PropertyWhereInput = { status: ACTIVE, contractType: (c.contractType || 'VENDITA') as 'VENDITA' | 'AFFITTO' };
  if (c.maxBudget) where.price = { lte: Math.round(c.maxBudget * 1.16) };
  if (c.minSurfaceSqm) where.surfaceSqm = { gte: Math.floor(c.minSurfaceSqm * 0.85) };
  if (c.propertyTypes.length) {
    const types = new Set(c.propertyTypes);
    if (types.has('APPARTAMENTO')) ['ALTRO', 'ATTICO'].forEach((t) => types.add(t));
    if (types.has('VILLA') || types.has('VILLINO')) ['VILLA', 'VILLINO'].forEach((t) => types.add(t));
    where.propertyType = { in: [...types] } as Prisma.EnumPropertyTypeFilter;
  }
  const zones = c.preferredZones.filter((z) => norm(z) && norm(z) !== 'roma');
  if (zones.length) {
    const or: Prisma.PropertyWhereInput[] = zones.flatMap((z) => [
      { quartiere: { contains: z, mode: 'insensitive' as const } },
      { comune: { equals: z, mode: 'insensitive' as const } },
      { zona: { contains: z, mode: 'insensitive' as const } },
    ]);
    if (widen) {
      const muns = [...new Set(zones.map((z) => municipi.get(norm(z))).filter(Boolean) as string[])];
      if (muns.length) or.push({ municipio: { in: muns } });
    }
    and.push({ OR: or });
  }
  if (and.length) where.AND = and;
  return where;
}

export interface MatchItem {
  property: MatchPropertyRow;
  match: MatchResult;
  proposal: { status: string; notes: string | null; proposedAt: Date; auto: boolean } | null;
}

const buyerInclude = {
  contact: { select: { id: true, firstName: true, lastName: true, phone: true, phone2: true, email: true, commercialStatus: true, contractIntent: true, rating: true } },
} as const;

export async function matchesForBuyer(buyerId: string, opts: { widen?: boolean; limit?: number } = {}) {
  const buyer = await prisma.buyer.findUnique({ where: { id: buyerId }, include: { ...buyerInclude, proposals: { select: { propertyId: true, status: true, notes: true, proposedAt: true } } } });
  if (!buyer) return null;
  const criteria = criteriaOf(buyer);
  const municipi = await zoneMunicipi();
  const useful = hasUsefulCriteria(criteria);
  const candidates = useful
    ? await prisma.property.findMany({ where: candidateWhere(criteria, municipi, Boolean(opts.widen)), select: MATCH_PROPERTY_SELECT, orderBy: { createdAt: 'desc' }, take: 800 })
    : [];
  const props = new Map(buyer.proposals.map((p) => [p.propertyId, p]));
  // gli immobili già proposti restano visibili anche se nel frattempo non rientrano più nei criteri
  const missing = buyer.proposals.map((p) => p.propertyId).filter((id) => !candidates.some((c) => c.id === id));
  const proposedRows = missing.length ? await prisma.property.findMany({ where: { id: { in: missing } }, select: MATCH_PROPERTY_SELECT }) : [];
  const items: MatchItem[] = [];
  for (const p of [...candidates, ...proposedRows]) {
    const match = scoreMatch(criteria, p as unknown as MatchProperty, { widen: opts.widen, zoneMunicipi: municipi });
    const pr = props.get(p.id);
    if (match.excluded && !pr) continue;
    items.push({ property: p, match, proposal: pr ? { status: pr.status, notes: pr.notes, proposedAt: pr.proposedAt, auto: /^Proposta automatica/i.test(pr.notes || '') } : null });
  }
  items.sort((a, b) => b.match.score - a.match.score || +new Date(b.property.createdAt) - +new Date(a.property.createdAt));
  return { buyer, criteria, useful, items: items.slice(0, opts.limit ?? 120) };
}

/** Clienti con profilo utile e conteggi per la colonna di sinistra. */
export async function buyerSummaries() {
  const buyers = await prisma.buyer.findMany({
    include: { ...buyerInclude, proposals: { select: { propertyId: true, status: true, notes: true } } },
    orderBy: [{ profileUpdatedAt: { sort: 'desc', nulls: 'last' } }],
  });
  const municipi = await zoneMunicipi();
  const out = [];
  for (const b of buyers) {
    const criteria = criteriaOf(b);
    const useful = hasUsefulCriteria(criteria);
    let fresh = 0;
    let total = 0;
    if (useful && !inactive(b.contact.commercialStatus)) {
      const cands = await prisma.property.findMany({ where: candidateWhere(criteria, municipi, false), select: MATCH_PROPERTY_SELECT, take: 400, orderBy: { createdAt: 'desc' } });
      const proposed = new Set(b.proposals.filter((p) => !/^Proposta automatica/i.test(p.notes || '')).map((p) => p.propertyId));
      for (const p of cands) {
        const m = scoreMatch(criteria, p as unknown as MatchProperty, { zoneMunicipi: municipi });
        if (m.excluded) continue;
        total++;
        if (!proposed.has(p.id) && Date.now() - +new Date(p.createdAt) < 7 * 86400000) fresh++;
      }
    }
    out.push({
      id: b.id,
      contactId: b.contact.id,
      name: `${b.contact.firstName} ${b.contact.lastName}`.trim(),
      phone: b.contact.phone || b.contact.phone2,
      status: b.contact.commercialStatus,
      rating: b.contact.rating,
      requestText: b.requestText,
      criteria,
      useful,
      total,
      fresh,
      proposed: b.proposals.filter((p) => p.status === 'PROPOSTO' && !/^Proposta automatica/i.test(p.notes || '')).length,
      interested: b.proposals.filter((p) => p.status === 'INTERESSATO' || p.status === 'VISITATO').length,
      profileUpdatedAt: b.profileUpdatedAt,
    });
  }
  return out;
}

/** Clienti a cui proporre un immobile (scheda immobile). */
export async function buyersForProperty(propertyId: string) {
  const p = await prisma.property.findUnique({ where: { id: propertyId }, select: MATCH_PROPERTY_SELECT });
  if (!p) return null;
  const buyers = await prisma.buyer.findMany({ include: { ...buyerInclude, proposals: { where: { propertyId }, select: { status: true, notes: true } } } });
  const municipi = await zoneMunicipi();
  const out = [];
  for (const b of buyers) {
    if (inactive(b.contact.commercialStatus)) continue;
    const c = criteriaOf(b);
    if (!hasUsefulCriteria(c)) continue;
    const match = scoreMatch(c, p as unknown as MatchProperty, { widen: true, zoneMunicipi: municipi });
    if (match.excluded) continue;
    const pr = b.proposals[0];
    out.push({ buyerId: b.id, contactId: b.contact.id, name: `${b.contact.firstName} ${b.contact.lastName}`.trim(), phone: b.contact.phone || b.contact.phone2, match, proposal: pr ? { status: pr.status, auto: /^Proposta automatica/i.test(pr.notes || '') } : null });
  }
  out.sort((a, b) => b.match.score - a.match.score);
  return out.slice(0, 30);
}
