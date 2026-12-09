import { prisma } from '@/lib/prisma';
import { buildPropertyWhere } from '@/lib/property-filters';
import { loadAdvertiserFlags } from '@/lib/advertisers';
import { strPotentialMany } from '@/lib/str-potential';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

export interface MatchSummary {
  buyerProposals: number;
  savedSearchAlerts: number;
  opportunityAlerts: number;
  bnbAlerts: number;
}

/**
 * Dopo un import: abbina i nuovi immobili ai profili acquirente (proposte automatiche),
 * verifica le ricerche salvate con alert e segnala le nuove opportunità ad alto score.
 */
export async function matchNewProperties(propertyIds: string[]): Promise<MatchSummary> {
  const summary: MatchSummary = { buyerProposals: 0, savedSearchAlerts: 0, opportunityAlerts: 0, bnbAlerts: 0 };
  if (propertyIds.length === 0) return summary;

  const properties = await prisma.property.findMany({
    where: { id: { in: propertyIds }, status: { not: 'ARCHIVED' } },
    select: {
      id: true,
      title: true,
      price: true,
      surfaceSqm: true,
      rooms: true,
      quartiere: true,
      comune: true,
      municipio: true,
      latestScore: true,
    },
  });
  if (properties.length === 0) return summary;

  const agents = await prisma.user.findMany({
    where: { isActive: true, role: { in: ['ADMIN', 'AGENT'] } },
    select: { id: true },
  });
  const notifyAll = async (data: { type: 'NUOVO_ANNUNCIO' | 'NUOVA_OPPORTUNITA' | 'POSSIBILE_BNB'; title: string; message: string; linkUrl: string }) => {
    if (agents.length === 0) return;
    await prisma.notification.createMany({ data: agents.map((a) => ({ userId: a.id, ...data })) });
  };

  // 1. Profili acquirente
  const buyers = await prisma.buyer.findMany({
    where: { contact: { commercialStatus: 'ATTIVO' } },
    include: { contact: { select: { id: true, firstName: true, lastName: true } } },
  });
  for (const buyer of buyers) {
    const zones = buyer.preferredZones.map(norm).filter(Boolean);
    const matches = properties.filter((p) => {
      if (buyer.maxBudget && p.price > buyer.maxBudget * 1.05) return false;
      if (buyer.minBudget && p.price < buyer.minBudget * 0.8) return false;
      if (buyer.minSurfaceSqm && p.surfaceSqm < buyer.minSurfaceSqm) return false;
      if (buyer.minRooms && p.rooms && p.rooms < buyer.minRooms) return false;
      if (zones.length) {
        const where = [p.quartiere, p.comune, p.municipio].filter(Boolean).map((z) => norm(z as string));
        if (!zones.some((z) => where.some((w) => w.includes(z) || z.includes(w)))) return false;
      }
      return true;
    });
    if (matches.length === 0) continue;

    const res = await prisma.buyerPropertyProposal.createMany({
      data: matches.map((p) => ({
        buyerId: buyer.id,
        propertyId: p.id,
        status: 'PROPOSTO',
        notes: 'Proposta automatica: immobile compatibile con il profilo (budget, superficie, zona)',
      })),
      skipDuplicates: true,
    });
    if (res.count > 0) {
      summary.buyerProposals += res.count;
      const name = `${buyer.contact.firstName} ${buyer.contact.lastName}`.trim();
      await notifyAll({
        type: 'NUOVO_ANNUNCIO',
        title: `${res.count} nuov${res.count === 1 ? 'o immobile' : 'i immobili'} per ${name}`,
        message:
          res.count === 1
            ? `${matches[0].title} (${matches[0].quartiere || matches[0].comune}) a €${matches[0].price.toLocaleString('it-IT')}`
            : `Immobili compatibili con il profilo acquirente: ${matches
                .slice(0, 3)
                .map((m) => m.quartiere || m.comune)
                .join(', ')}${matches.length > 3 ? '…' : ''}`,
        linkUrl: `/contatti/${buyer.contact.id}`,
      });
    }
  }

  // 2. Ricerche salvate con alert attivo
  const searches = await prisma.savedSearch.findMany({ where: { alertEnabled: true } });
  await loadAdvertiserFlags();
  for (const s of searches) {
    const filters = (s.filters && typeof s.filters === 'object' ? s.filters : {}) as Record<string, unknown>;
    const found = await prisma.property.findMany({
      where: { AND: [buildPropertyWhere(filters, s.userId), { id: { in: properties.map((p) => p.id) } }] },
      select: { id: true, title: true, price: true, quartiere: true, comune: true },
      take: 50,
    });
    if (found.length === 0) continue;
    summary.savedSearchAlerts++;
    await prisma.notification.create({
      data: {
        userId: s.userId,
        type: 'NUOVO_ANNUNCIO',
        title: `Ricerca "${s.name}": ${found.length} nuov${found.length === 1 ? 'o annuncio' : 'i annunci'}`,
        message:
          found.length === 1
            ? `${found[0].title} (${found[0].quartiere || found[0].comune}) a €${found[0].price.toLocaleString('it-IT')}`
            : `Nuovi immobili corrispondenti ai filtri salvati`,
        linkUrl: found.length === 1 ? `/immobili/${found[0].id}` : '/ricerca',
      },
    });
  }

  // 3. Nuove opportunità ad alto score
  const hot = properties.filter((p) => (p.latestScore ?? 0) >= 75).sort((a, b) => (b.latestScore ?? 0) - (a.latestScore ?? 0));
  if (hot.length > 0) {
    summary.opportunityAlerts = hot.length;
    await notifyAll({
      type: 'NUOVA_OPPORTUNITA',
      title:
        hot.length === 1
          ? `Nuova opportunità (Score ${hot[0].latestScore}/100)`
          : `${hot.length} nuove opportunità (score ≥ 75)`,
      message:
        hot.length === 1
          ? `${hot[0].title} in ${hot[0].quartiere || hot[0].comune} a €${hot[0].price.toLocaleString('it-IT')}`
          : hot
              .slice(0, 3)
              .map((h) => `${h.quartiere || h.comune} (${h.latestScore})`)
              .join(', ') + (hot.length > 3 ? '…' : ''),
      linkUrl: hot.length === 1 ? `/immobili/${hot[0].id}` : '/opportunita',
    });
  }

  // 4. Possibili B&B: nuovi immobili in vendita che con l'affitto breve renderebbero molto più dell'affitto lungo
  try {
    const cands = await prisma.property.findMany({
      where: {
        id: { in: properties.map((p) => p.id) },
        contractType: 'VENDITA',
        propertyType: { in: ['APPARTAMENTO', 'ATTICO', 'LOFT', 'VILLINO', 'ALTRO'] },
        surfaceSqm: { gte: 28, lte: 160 },
        NOT: { title: { startsWith: '[ASTA]' } },
      },
      select: {
        id: true, title: true, comune: true, quartiere: true, omiZone: true, latitude: true, longitude: true, isAddressVerified: true, price: true, surfaceSqm: true,
        rooms: true, bedrooms: true, floor: true, propertyType: true, contractType: true, features: true,
      },
    });
    if (cands.length > 0) {
      const strs = await strPotentialMany(cands);
      const good = cands
        .map((c) => ({ c, s: strs.get(c.id) }))
        .filter((x): x is { c: (typeof cands)[number]; s: NonNullable<typeof x.s> } => x.s?.verdict === 'ADATTO')
        .sort((a, b) => (b.s.premiumPct ?? 0) - (a.s.premiumPct ?? 0));
      if (good.length > 0) {
        summary.bnbAlerts = good.length;
        const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;
        const where = (c: (typeof cands)[number]) => c.quartiere || c.comune;
        const one = good[0];
        await notifyAll({
          type: 'POSSIBILE_BNB',
          title: good.length === 1 ? `Possibile B&B: +${one.s.premiumPct ?? 0}% sull'affitto lungo` : `${good.length} nuovi immobili adatti a B&B`,
          message:
            good.length === 1
              ? `${one.c.title} in ${where(one.c)} a ${eur(one.c.price)}: circa ${eur(one.s.nightly)} a notte, netto ${eur(one.s.netYear)} l'anno se gestito bene`
              : good
                  .slice(0, 3)
                  .map((g) => `${where(g.c)} (+${g.s.premiumPct}%)`)
                  .join(', ') + (good.length > 3 ? '…' : ''),
          linkUrl: good.length === 1 ? `/immobili/${one.c.id}#b-and-b` : '/ricerca',
        });
      }
    }
  } catch (e) {
    console.error('[matching] B&B', e);
  }

  return summary;
}
