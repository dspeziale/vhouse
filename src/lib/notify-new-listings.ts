import { prisma } from '@/lib/prisma';
import { matchesNewListing, readPrefs } from '@/lib/notification-prefs';

import { plainTitle } from '@/lib/auction-title';
const PORTAL_NAME: Record<string, string> = { immobiliare: 'Immobiliare.it', idealista: 'Idealista', 'casa.it': 'Casa.it' };

/**
 * Notifica "Nuovo annuncio" per gli immobili appena creati dagli avvisi email dei portali,
 * a ciascun utente attivo secondo i suoi filtri (Impostazioni → Notifiche).
 * Email e Telegram partono poi dai rispettivi dispatcher.
 */
export async function notifyNewAlertListings(propertyIds: string[]): Promise<number> {
  if (!propertyIds.length) return 0;
  const [properties, users] = await Promise.all([
    prisma.property.findMany({
      where: { id: { in: propertyIds }, status: { notIn: ['ARCHIVED', 'REMOVED'] } },
      select: {
        id: true,
        title: true,
        price: true,
        surfaceSqm: true,
        pricePerSqm: true,
        rooms: true,
        propertyType: true,
        contractType: true,
        advertiserType: true,
        advertiserPhone: true,
        otherPhones: true,
        comune: true,
        quartiere: true,
        regione: true,
        zoneDeviationPct: true,
        listings: { select: { externalId: true }, take: 1 },
      },
    }),
    prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'AGENT'] } }, select: { id: true, notificationPrefs: true } }),
  ]);
  const data: { userId: string; type: 'NUOVO_ANNUNCIO'; title: string; message: string; linkUrl: string }[] = [];
  for (const u of users) {
    const prefs = readPrefs(u.notificationPrefs);
    for (const p of properties) {
      if (!matchesNewListing(prefs.newListings, p)) continue;
      const portal = PORTAL_NAME[(p.listings[0]?.externalId || '').split('-')[0]] || 'portale';
      const where = [p.quartiere, p.comune].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
      const dev = p.zoneDeviationPct;
      const parts = [
        `€${p.price.toLocaleString('it-IT')}${p.contractType === 'AFFITTO' ? '/mese' : ''}`,
        p.surfaceSqm ? `${p.surfaceSqm} m²` : '',
        p.rooms ? `${p.rooms} locali` : '',
        where,
        p.advertiserType === 'PRIVATO' ? 'privato' : '',
        dev !== null && dev !== undefined ? `${dev < 0 ? '' : '+'}${Math.round(dev)}% sul mercato della zona` : '',
      ].filter(Boolean);
      data.push({
        userId: u.id,
        type: 'NUOVO_ANNUNCIO',
        title: `Nuovo annuncio ${portal}: ${plainTitle(p.title)}`.slice(0, 180),
        message: parts.join(' · '),
        linkUrl: `/immobili/${p.id}`,
      });
    }
  }
  if (data.length) await prisma.notification.createMany({ data });
  return data.length;
}
