import { prisma } from '@/lib/prisma';
import { agencyKey } from '@/lib/mandate';
import { isJunkAdvertiserName } from '@/lib/connectors/advertiser-name';

/**
 * Separa gli immobili che uniscono per errore tanti annunci diversi (regola di unione troppo larga fino alla 1.1.86:
 * bastavano stesso quartiere, superficie e prezzo simili). Un immobile è "unito male" se i suoi annunci sono di più
 * di MAX_AGENCIES agenzie diverse o se ha più di MAX_ACTIVE annunci attivi.
 *
 * L'annuncio che ha creato l'immobile resta lì; ogni altro annuncio diventa un immobile a sé, con titolo e prezzo
 * dell'annuncio e zona, superficie, locali e contratto dell'immobile originale (sono quelli che lo avevano fatto unire).
 * Foto e descrizione non si copiano: erano di un altro annuncio. Arrivano col prossimo aggiornamento della fonte.
 * I nuovi immobili non hanno impronta di unione: non riassorbono altri annunci.
 */
const MAX_AGENCIES = 6;
const MAX_ACTIVE = 12;

type Contact = { role?: string; name?: string; mobile?: string; phone?: string };

export async function splitOvermerged(dryRun: boolean, progress?: (s: string) => void): Promise<Record<string, number>> {
  const result: Record<string, number> = { immobili_controllati: 0, immobili_uniti_male: 0, annunci_separati: 0, immobili_creati: 0 };
  // immobili con almeno 4 annunci: gli altri non possono superare le soglie
  const many = await prisma.$queryRaw<{ property_id: string }[]>`
    SELECT property_id FROM property_listings GROUP BY property_id HAVING count(*) >= 4`;
  result.immobili_controllati = many.length;
  for (const [n, { property_id }] of many.entries()) {
    if (n % 50 === 0) progress?.(`immobili uniti male: ${n}/${many.length}`);
    const p = await prisma.property.findUnique({
      where: { id: property_id },
      include: { listings: { orderBy: { createdAt: 'asc' } } },
    });
    if (!p) continue;
    const agencies = new Set<string>();
    let active = 0;
    for (const l of p.listings) {
      if (l.isActive) active++;
      const contacts = Array.isArray(l.contacts) ? (l.contacts as Contact[]) : [];
      const ag = contacts.find((c) => /^agenzia/i.test(String(c.role || '')) && !isJunkAdvertiserName(c.name));
      const k = ag ? agencyKey(ag.name, null, null) : agencyKey(null, null, l.originalUrl);
      if (k) agencies.add(k);
    }
    if (agencies.size <= MAX_AGENCIES && active <= MAX_ACTIVE) continue;
    result.immobili_uniti_male++;
    const [keep, ...others] = p.listings;
    result.annunci_separati += others.length;
    if (dryRun) continue;

    for (const l of others) {
      const contacts = Array.isArray(l.contacts) ? (l.contacts as Contact[]) : [];
      const priv = contacts.find((c) => String(c.role || '').toLowerCase() === 'privato');
      const ag = contacts.find((c) => /^agenzia/i.test(String(c.role || '')));
      const who = priv || ag;
      const mq = Number(/(\d{2,4})\s*(?:m²|mq|m2)(?![a-z0-9])/i.exec(l.rawTitle)?.[1]);
      const surfaceSqm = mq >= 10 && mq <= 5000 ? mq : p.surfaceSqm;
      const price = l.rawPrice > 0 ? l.rawPrice : p.price;
      const created = await prisma.property.create({
        data: {
          title: l.rawTitle.slice(0, 160) || p.title,
          propertyType: p.propertyType,
          price,
          surfaceSqm,
          pricePerSqm: Math.round(price / Math.max(surfaceSqm, 1)),
          contractType: p.contractType,
          rooms: p.rooms,
          comune: p.comune,
          provincia: p.provincia,
          regione: p.regione,
          municipio: p.municipio,
          quartiere: p.quartiere,
          quartiereSource: p.quartiereSource,
          zona: p.zona,
          locationId: p.locationId,
          omiZone: p.omiZone,
          omiZoneSource: p.omiZone ? 'RICERCA' : null,
          description: l.rawTitle,
          images: [],
          advertiserType: priv ? 'PRIVATO' : 'AGENZIA',
          advertiserName: who?.name && !isJunkAdvertiserName(who.name) ? who.name : null,
          advertiserPhone: who?.mobile || who?.phone || null,
          portal: p.portal,
          publishedAt: l.publishedAt,
          lastVerifiedAt: l.lastSeenAt,
          status: l.isActive ? 'ACTIVE' : 'REMOVED',
          ...(l.isActive ? {} : { removedAt: l.lastSeenAt }),
          daysOnMarket: Math.max(0, Math.round(((l.isActive ? Date.now() : l.lastSeenAt.getTime()) - l.publishedAt.getTime()) / 86400000)),
          isDemoData: false,
          features: { create: {} },
        },
        select: { id: true },
      });
      await prisma.propertyListing.update({ where: { id: l.id }, data: { propertyId: created.id, dedupConfidence: 1, needsDedupReview: false } });
      result.immobili_creati++;
    }
    // l'immobile originale torna a rappresentare il suo primo annuncio
    await prisma.property.update({
      where: { id: p.id },
      data: {
        price: keep.rawPrice > 0 ? keep.rawPrice : p.price,
        pricePerSqm: Math.round((keep.rawPrice > 0 ? keep.rawPrice : p.price) / Math.max(p.surfaceSqm, 1)),
        ...(keep.isActive ? {} : p.status !== 'REMOVED' ? { status: 'REMOVED', removedAt: keep.lastSeenAt } : {}),
        // non deve riassorbire gli annunci appena separati al prossimo import
        dedupFingerprint: null,
      },
    });
  }
  return result;
}
