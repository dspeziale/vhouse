import { assignZonesFromStreets } from '@/lib/street-zones';
import { keepUploadedPhotos } from '@/lib/property-photos';
import { hasLandline } from '@/lib/phone-type';
import { assignOmiZones } from '@/lib/omi-zones';
import { geocodeProperties } from '@/lib/geocode-run';
import { cleanAdvertiserName } from './advertiser-name';
import { createPrivateOwners } from '@/lib/owner-contacts';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { buildDedupFingerprint, computeDedupConfidence, hasStrongEvidence } from '@/lib/dedup';
import { analyzePropertyOpportunity } from '@/lib/ai/opportunity';
import type { NormalizedPropertyInput } from './types';
import { approximateCoordinates } from './geo-fallback';
import { matchNewProperties } from '@/lib/matching';
import { cleanText, markAuctionTitle, ROMA_PROVINCE_COMUNI } from './listing-extract';
import { applyAuctionDetails, fillMissingDetails } from './fill-details';
import { areaOf } from '@/lib/geo/regioni';
import { notifyTeam } from '@/lib/team-notify';
import { flushDropDigest, recordPriceDrop } from '@/lib/price-drop-digest';
import { statusFromLabels, type ListingExtras } from './listing-extras';

export interface ImportSummary {
  fetched: number;
  created: number;
  updated: number;
  merged: number;
  errors: number;
  /** id degli immobili creati (per abbinamenti fatti a fine import a blocchi) */
  createdIds?: string[];
}

/** Ultime 9 cifre del numero: confronta lo stesso telefono scritto con o senza prefisso. */
/**
 * Immobile ritirato che torna online (stesso annuncio, nuovo codice o altro sito): avviso al team.
 * Servono per i "furbetti" che tolgono l'annuncio e lo ripubblicano per tornare in cima alle liste.
 */
async function notifyRelisted(propertyId: string, item: { title: string; price: number; comune?: string; quartiere?: string }, removedAt: Date | null) {
  const days = removedAt ? Math.max(0, Math.round((Date.now() - removedAt.getTime()) / 86400000)) : null;
  await notifyTeam({
    type: 'ANNUNCIO_RIPUBBLICATO',
    title: days !== null ? `Ripubblicato dopo ${days} ${days === 1 ? 'giorno' : 'giorni'}` : 'Annuncio ripubblicato',
    message: `${item.title} (${item.quartiere || item.comune || ''}) era stato ritirato ed è tornato online a €${item.price.toLocaleString('it-IT')}.`,
    linkUrl: `/immobili/${propertyId}`,
  });
}

/** Indirizzo non verificato: si tiene solo se è davvero una via ("Via Appia Nuova 120"), non testo qualsiasi. */
function streetOnly(address: string | null | undefined): string | null {
  const a = address?.replace(/\s+/g, ' ').trim();
  if (!a || a.length > 120) return null;
  return /^(via|viale|piazza|piazzale|largo|corso|vicolo|lungotevere|circonvallazione|strada|località|loc\.)\s+[a-zà-ù'’.]{2,}/i.test(a) ? a : null;
}

function phoneKeyOf(phone: string | null | undefined): string | null {
  const d = (phone || '').replace(/\D/g, '');
  return d.length >= 6 ? d.slice(-9) : null;
}

const DAY = 86400000;
const ACTIVE_STATUSES = ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] as const;

/**
 * Annuncio dall'elenco dei ritirati, se l'immobile c'è già:
 *  - stesso codice del portale tra gli annunci importati, o stesso annuncio ritirato già caricato;
 *  - stesso immobile riconosciuto dall'impronta (altro portale o altro codice).
 * Non rimette mai online un immobile: l'annuncio entra come non più attivo. Se l'immobile è ancora
 * in vendita con un annuncio pubblicato dopo il ritiro, è un ritiro con ripubblicazione (non venduto).
 * Restituisce null se l'immobile è nuovo (lo crea l'importer, già ritirato).
 */
async function ingestWithdrawn(
  item: NormalizedPropertyInput,
  sourceId: string,
  candidates: { id: string; status: string; removedAt: Date | null; publishedAt: Date; advertiserPhone: string | null }[],
  matchedId: string | null,
  confidence: number,
  needsReview: boolean
): Promise<'updated' | 'merged' | null> {
  const w = item.withdrawnAt!;
  const pricePerSqm = Math.round(item.price / Math.max(item.surfaceSqm, 1));
  const exitData = (p: { status: string; removedAt: Date | null; publishedAt: Date }) => {
    // ancora (o di nuovo) in vendita: lo stato resta, il ritiro si registra solo come data
    if ((ACTIVE_STATUSES as readonly string[]).includes(p.status)) return p.removedAt ? {} : { removedAt: w };
    if (p.removedAt && p.removedAt.getTime() >= w.getTime()) return {};
    return {
      status: 'REMOVED' as const,
      removedAt: w,
      lastVerifiedAt: w,
      daysOnMarket: Math.max(0, Math.round((w.getTime() - p.publishedAt.getTime()) / DAY)),
    };
  };

  // 1. stesso annuncio: codice del portale tra gli annunci importati, o ritirato già caricato
  const listing = item.linkedListingId
    ? await prisma.propertyListing.findUnique({ where: { id: item.linkedListingId }, include: { property: true } })
    : await prisma.propertyListing.findUnique({ where: { sourceId_externalId: { sourceId, externalId: item.externalId } }, include: { property: true } });
  if (listing) {
    // visto online più di un giorno e mezzo dopo la data di ritiro: è tornato in vendita con lo stesso codice
    const seenAfter = listing.lastSeenAt.getTime() > w.getTime() + 36 * 3600000 && listing.isActive;
    if (!seenAfter) {
      await prisma.propertyListing.update({ where: { id: listing.id }, data: { isActive: false, rawPrice: item.price } });
      const otherActive = await prisma.propertyListing.count({ where: { propertyId: listing.propertyId, isActive: true } });
      if (otherActive === 0) {
        const prop = listing.property;
        const priceChanged = prop.price !== item.price && (ACTIVE_STATUSES as readonly string[]).includes(prop.status);
        await prisma.property.update({
          where: { id: prop.id },
          data: {
            ...exitData({ ...prop, status: 'REMOVED' }),
            ...(priceChanged ? { price: item.price, pricePerSqm } : {}),
          },
        });
        if (priceChanged)
          await prisma.propertyPriceHistory.create({
            data: { propertyId: prop.id, price: item.price, pricePerSqm, changePct: Number((((item.price - prop.price) / prop.price) * 100).toFixed(1)), note: 'Prezzo all’uscita dal mercato' },
          });
      }
    }
    return 'updated';
  }

  // 2. stesso immobile riconosciuto dall'impronta
  if (!matchedId) return null;
  const m = candidates.find((c) => c.id === matchedId)!;
  await prisma.propertyListing.create({
    data: {
      propertyId: m.id,
      sourceId,
      externalId: item.externalId,
      rawTitle: item.title,
      rawPrice: item.price,
      dedupConfidence: confidence,
      needsDedupReview: needsReview,
      isActive: false,
      publishedAt: item.publishedAt ?? w,
      lastSeenAt: w,
    },
  });
  const active = (ACTIVE_STATUSES as readonly string[]).includes(m.status);
  // in vendita con un annuncio pubblicato dopo il ritiro: tolto e rimesso (non venduto)
  const relisted = active && m.publishedAt.getTime() > w.getTime();
  await prisma.property.update({
    where: { id: m.id },
    data: {
      ...exitData(m),
      ...(relisted ? { relistCount: { increment: 1 }, lastRelistedAt: m.publishedAt, removedAt: w } : {}),
    },
  });
  return 'merged';
}

export async function ingestPropertiesForSource(
  sourceCode: string,
  items: NormalizedPropertyInput[],
  notifyUserId?: string,
  options: { skipMatching?: boolean } = {}
): Promise<ImportSummary> {
  const source = await prisma.source.findUnique({ where: { code: sourceCode } });
  if (!source) {
    throw new Error(`Fonte "${sourceCode}" non trovata`);
  }

  const syncLog = await prisma.sourceSyncLog.create({
    data: {
      sourceId: source.id,
      status: 'RUNNING',
      itemsFetched: items.length,
    },
  });

  let created = 0;
  let updated = 0;
  let merged = 0;
  let errors = 0;
  const createdIds: string[] = [];

  for (const raw of items) {
    // titoli e descrizioni senza entità HTML (es. "d&#8217;epoca")
    const item = { ...raw, title: cleanText(raw.title), description: cleanText(raw.description || '') };
    // aste pubblicate da portali e agenzie: riconosciute dal testo
    item.title = markAuctionTitle(item.title, item.description);
    try {
      const pricePerSqm = Math.round(item.price / Math.max(item.surfaceSqm, 1));
      const fingerprint = buildDedupFingerprint({
        comune: item.comune,
        quartiere: item.quartiere,
        address: item.address,
        surfaceSqm: item.surfaceSqm,
        price: item.price,
        rooms: item.rooms,
        description: item.description,
      });

      // ritirati: percorso a parte (mai rimessi online), poi eventuale creazione già ritirato
      const withdrawn = item.withdrawnAt ?? null;

      // 1. Check if this exact source listing already exists
      const existingListing = withdrawn ? null : await prisma.propertyListing.findUnique({
        where: {
          sourceId_externalId: {
            sourceId: source.id,
            externalId: item.externalId,
          },
        },
        include: { property: true },
      });

      if (existingListing) {
        const oldPrice = existingListing.property.price;
        const priceChanged = oldPrice !== item.price;
        const labelStatus = statusFromLabels(item.extras?.labels);

        // scritta "venduto" / "just sold" (o "affittato" per un affitto): l'annuncio esce come per un ritiro
        if (labelStatus === 'SOLD' || (labelStatus === 'RENTED' && item.contractType === 'AFFITTO')) {
          await prisma.propertyListing.update({ where: { id: existingListing.id }, data: { isActive: false, lastCheckedAt: new Date() } });
          const otherActive = await prisma.propertyListing.count({ where: { propertyId: existingListing.propertyId, isActive: true } });
          await prisma.property.update({
            where: { id: existingListing.propertyId },
            data: {
              ...(item.extras ? { listingExtras: item.extras as unknown as Prisma.InputJsonValue } : {}),
              ...(otherActive === 0 && existingListing.property.status !== 'REMOVED' ? { status: 'REMOVED', removedAt: new Date() } : {}),
              ...(labelStatus === 'SOLD' && !existingListing.property.soldAt ? { soldAt: new Date() } : {}),
            },
          });
          updated++;
          continue;
        }

        const wasRemoved = existingListing.property.status === 'REMOVED';
        const prevLabelStatus = statusFromLabels((existingListing.property.listingExtras as ListingExtras | null)?.labels);
        let status = existingListing.property.status;
        if (priceChanged && item.price < oldPrice) status = 'PRICE_REDUCED';
        else if (wasRemoved) status = 'ACTIVE'; // annuncio tornato online
        // "in trattativa" sull'annuncio; quando la scritta sparisce l'immobile torna disponibile
        if (labelStatus === 'UNDER_OFFER') status = 'UNDER_OFFER';
        else if (status === 'UNDER_OFFER' && prevLabelStatus === 'UNDER_OFFER') status = 'ACTIVE';

        await prisma.propertyListing.update({
          where: { id: existingListing.id },
          data: {
            rawPrice: item.price,
            rawTitle: item.title,
            lastSeenAt: new Date(),
            lastCheckedAt: new Date(),
            isActive: true,
            ...(item.contacts?.length ? { contacts: item.contacts as unknown as Prisma.InputJsonValue } : {}),
            ...(item.documents?.length ? { documents: item.documents as unknown as Prisma.InputJsonValue } : {}),
          },
        });

        await prisma.property.update({
          where: { id: existingListing.propertyId },
          data: {
            price: item.price,
            pricePerSqm,
            lastVerifiedAt: new Date(),
            // provincia e regione per gli immobili creati prima dell'apertura alle regioni
            ...(!existingListing.property.regione ? (areaOf(existingListing.property.comune, ROMA_PROVINCE_COMUNI) ?? {}) : {}),
            // foto nuove dal portale, senza perdere quelle caricate a mano nella scheda
            ...(item.images?.length ? { images: keepUploadedPhotos(item.images, existingListing.property.images) } : {}),
            // via mancante (immobili importati prima che si conservassero le vie non verificate)
            ...(!existingListing.property.address && streetOnly(item.address) ? { address: streetOnly(item.address) } : {}),
            ...(item.advertiserPhone ? { advertiserPhone: item.advertiserPhone, advertiserName: cleanAdvertiserName(item.advertiserName) ?? null, otherPhones: item.otherPhones } : {}),
            ...(item.extras ? { listingExtras: item.extras as unknown as Prisma.InputJsonValue } : {}),
            ...(wasRemoved ? { relistCount: { increment: 1 }, lastRelistedAt: new Date() } : {}),
            status,
          },
        });
        if (wasRemoved) await notifyRelisted(existingListing.propertyId, item, existingListing.property.removedAt);

        // caratteristiche nuove dalla scheda (locali, bagni, piano, dotazioni…): solo i campi vuoti
        await fillMissingDetails(existingListing.propertyId, item).catch(() => undefined);

        if (priceChanged) {
          const changePct = Number((((item.price - oldPrice) / oldPrice) * 100).toFixed(1));
          await prisma.propertyPriceHistory.create({
            data: {
              propertyId: existingListing.propertyId,
              price: item.price,
              pricePerSqm,
              changePct,
              note: changePct < 0 ? 'Ribasso rilevato durante sincronizzazione' : 'Variazione prezzo rilevata',
            },
          });

          // ribassi raccolti in un unico riepilogo (non una notifica per ciascuno)
          if (changePct < 0 && notifyUserId)
            recordPriceDrop(notifyUserId, {
              propertyId: existingListing.propertyId,
              title: item.title,
              where: item.quartiere || item.comune || '',
              price: item.price,
              changePct,
            });
          // prezzo cambiato: lo score va ricalcolato (es. un ribasso aumenta l'opportunità)
          await analyzePropertyOpportunity(existingListing.propertyId).catch((e) =>
            console.error('Ricalcolo score fallito:', e)
          );
        }
        updated++;
        continue;
      }

      // annuncio nuovo ma già venduto/affittato: non entra
      const newLabelStatus = statusFromLabels(item.extras?.labels);
      if (!withdrawn && (newLabelStatus === 'SOLD' || (newLabelStatus === 'RENTED' && item.contractType === 'AFFITTO'))) continue;

      // 2. Check for cross-portal duplicate by fingerprint
      // stesso contratto: un affitto non è mai lo stesso immobile di una vendita
      const candidates = await prisma.property.findMany({
        where: { dedupFingerprint: fingerprint, contractType: item.contractType ?? 'VENDITA' },
        take: 5,
      });
      const itemPhone = phoneKeyOf(item.advertiserPhone);

      let matchedPropertyId: string | null = null;
      let matchConfidence = 1.0;
      let needsReview = false;

      for (const candidate of candidates) {
        // due privati con telefoni diversi sono due immobili diversi, anche se simili
        const candPhone = phoneKeyOf(candidate.advertiserPhone);
        if (itemPhone && candPhone && itemPhone !== candPhone) continue;
        const res = computeDedupConfidence(
          {
            comune: item.comune,
            quartiere: item.quartiere,
            address: item.address,
            surfaceSqm: item.surfaceSqm,
            price: item.price,
            rooms: item.rooms,
            description: item.description,
          },
          {
            comune: candidate.comune,
            quartiere: candidate.quartiere,
            address: candidate.address,
            surfaceSqm: candidate.surfaceSqm,
            price: candidate.price,
            rooms: candidate.rooms,
            description: candidate.description,
          }
        );
        if (res.confidence >= 0.65 && hasStrongEvidence(res.reasons, Boolean(itemPhone && candPhone && itemPhone === candPhone))) {
          matchedPropertyId = candidate.id;
          matchConfidence = res.confidence;
          needsReview = res.needsReview;
          break;
        }
      }

      if (withdrawn) {
        const r = await ingestWithdrawn(item, source.id, candidates, matchedPropertyId, matchConfidence, needsReview);
        if (r === 'updated') {
          updated++;
          continue;
        }
        if (r === 'merged') {
          merged++;
          continue;
        }
      } else if (matchedPropertyId) {
        await prisma.propertyListing.create({
          data: {
            propertyId: matchedPropertyId,
            sourceId: source.id,
            externalId: item.externalId,
            originalUrl: item.originalUrl,
            rawTitle: item.title,
            rawPrice: item.price,
            dedupConfidence: matchConfidence,
            needsDedupReview: needsReview,
            publishedAt: item.publishedAt ?? new Date(),
            contacts: item.contacts?.length ? (item.contacts as unknown as Prisma.InputJsonValue) : undefined,
            documents: item.documents?.length ? (item.documents as unknown as Prisma.InputJsonValue) : undefined,
          },
        });
        // stesso immobile ritirato e ripubblicato (con un altro codice o su un altro sito): torna attivo e si avvisa
        const matched = candidates.find((c) => c.id === matchedPropertyId);
        if (matched?.status === 'REMOVED') {
          await prisma.property.update({
            where: { id: matchedPropertyId },
            data: {
              status: statusFromLabels(item.extras?.labels) === 'UNDER_OFFER' ? 'UNDER_OFFER' : 'ACTIVE',
              relistCount: { increment: 1 },
              lastRelistedAt: new Date(),
              ...(item.extras ? { listingExtras: item.extras as unknown as Prisma.InputJsonValue } : {}),
            },
          });
          await notifyRelisted(matchedPropertyId, item, matched.removedAt);
        }
        merged++;
        continue;
      }

      // 3. Collegamento alla zona (quartiere) o, in mancanza, al comune: la zona non è un indirizzo,
      // quindi non dipende dalla verifica dell'indirizzo. Fornisce OMI e municipio.
      let locationId: string | null = null;
      let locationMunicipio: string | null = null;
      const loc =
        (item.quartiere
          ? await prisma.location.findFirst({ where: { name: { equals: item.quartiere, mode: 'insensitive' } } })
          : null) ??
        (item.comune
          ? await prisma.location.findFirst({
              where: { name: { equals: item.comune, mode: 'insensitive' }, type: 'COMUNE' },
            })
          : null);
      if (loc) {
        locationId = loc.id;
        locationMunicipio = loc.municipio;
      }

      // Senza coordinate dalla fonte: centroide approssimativo di zona/comune (per la mappa)
      const coords =
        item.latitude != null && item.longitude != null
          ? { latitude: item.latitude, longitude: item.longitude }
          : approximateCoordinates(item.comune, item.quartiere, `${sourceCode}:${item.externalId}`);

      const daysOnMarket = item.publishedAt
        ? Math.max(0, Math.floor(((withdrawn ?? new Date()).getTime() - item.publishedAt.getTime()) / (1000 * 60 * 60 * 24)))
        : 0;

      const createdProperty = await prisma.property.create({
        data: {
          title: item.title,
          propertyType: item.propertyType,
          price: item.price,
          surfaceSqm: item.surfaceSqm,
          pricePerSqm,
          contractType: item.contractType ?? 'VENDITA',
          ...(item.extras ? { listingExtras: item.extras as unknown as Prisma.InputJsonValue } : {}),
          ...(statusFromLabels(item.extras?.labels) === 'UNDER_OFFER' ? { status: 'UNDER_OFFER' as const } : {}),
          // dall'elenco dei ritirati: entra già uscito dal mercato
          ...(withdrawn ? { status: 'REMOVED' as const, removedAt: withdrawn, lastVerifiedAt: withdrawn } : {}),
          // con un telefono fisso l'annuncio si considera di un'agenzia (i privati lasciano il cellulare)
          advertiserType: item.advertiserType === 'PRIVATO' && hasLandline(item.advertiserPhone, item.otherPhones) ? 'AGENZIA' : (item.advertiserType ?? 'AGENZIA'),
          advertiserName: cleanAdvertiserName(item.advertiserName),
          advertiserPhone: item.advertiserPhone,
          otherPhones: item.otherPhones,
          portal: item.portal,
          rooms: item.rooms,
          bedrooms: item.bedrooms,
          bathrooms: item.bathrooms,
          floor: item.floor,
          condition: item.condition ?? 'BUONO',
          energyClass: item.energyClass,
          // la via dell'annuncio si conserva anche se non verificata (serve a zona OMI, eredità sulla stessa via, atti):
          // resta isAddressVerified=false, quindi niente posizione esatta sulla mappa
          address: item.isAddressVerified ? item.address : streetOnly(item.address),
          isAddressVerified: Boolean(item.isAddressVerified),
          locationId,
          comune: item.comune,
          ...(areaOf(item.comune, ROMA_PROVINCE_COMUNI) ?? {}),
          municipio: item.municipio ?? locationMunicipio,
          // la zona (quartiere) non è un indirizzo: si conserva anche se l'indirizzo non è verificato
          quartiere: item.quartiere ?? null,
          zona: item.zona,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          // coordinate date dalla fonte (inserimento a mano): non si ricalcolano dalla via
          geoPrecision: item.latitude != null && item.longitude != null ? 'MANUALE' : null,
          description: item.description,
          images: item.images ?? [],
          publishedAt: item.publishedAt ?? new Date(),
          daysOnMarket,
          dedupFingerprint: fingerprint,
          isDemoData: Boolean(item.isDemoData),
          features: {
            create: {
              hasElevator: Boolean(item.hasElevator),
              hasBalcony: Boolean(item.hasBalcony),
              hasTerrace: Boolean(item.hasTerrace),
              hasGarden: Boolean(item.hasGarden),
              hasGarage: Boolean(item.hasGarage),
              hasParking: Boolean(item.hasParking),
            },
          },
          listings: {
            create: {
              sourceId: source.id,
              externalId: item.externalId,
              originalUrl: item.originalUrl,
              rawTitle: item.title,
              rawPrice: item.price,
              publishedAt: item.publishedAt ?? new Date(),
              ...(withdrawn ? { isActive: false, lastSeenAt: withdrawn } : {}),
              contacts: item.contacts?.length ? (item.contacts as unknown as Prisma.InputJsonValue) : undefined,
            documents: item.documents?.length ? (item.documents as unknown as Prisma.InputJsonValue) : undefined,
            },
          },
          priceHistory: {
            create: {
              price: item.price,
              pricePerSqm,
              note: 'Prezzo iniziale rilevato',
            },
          },
        },
      });

      // i ritirati non sono opportunità da segnalare: lo score si calcola se tornano in vendita
      if (!withdrawn) await analyzePropertyOpportunity(createdProperty.id);
      if (item.auction) await applyAuctionDetails(createdProperty.id, item.auction).catch(() => undefined);
      createdIds.push(createdProperty.id);

      created++;
    } catch (err) {
      console.error('Import item error:', err);
      errors++;
    }
  }

  // Immobili nuovi senza quartiere: si prova dalla via; privati con telefono → contatto in Clienti → Venditori
  if (createdIds.length) {
    await assignZonesFromStreets(createdIds).catch((err) => console.error('Quartiere dalla via fallito:', err));
    // posizione sulla mappa dalla via e dal civico scritti nell'annuncio (prima della zona OMI: il civico la rende esatta)
    await geocodeProperties(createdIds).catch((err) => console.error('Posizione dalla via fallita:', err));
    await assignOmiZones(createdIds).catch((err) => console.error('Zona OMI fallita:', err));
    await createPrivateOwners(undefined, true).catch((err) => console.error('Contatti venditori privati falliti:', err));
  }

  // Abbinamenti automatici: profili acquirente, ricerche salvate, nuove opportunità
  try {
    if (!options.skipMatching) await matchNewProperties(createdIds);
  } catch (err) {
    console.error('Matching dopo import fallito:', err);
  }

  await prisma.sourceSyncLog.update({
    where: { id: syncLog.id },
    data: {
      status: errors > 0 ? 'PARTIAL' : 'SUCCESS',
      itemsCreated: created,
      itemsUpdated: updated,
      itemsMerged: merged,
      finishedAt: new Date(),
    },
  });

  await prisma.source.update({
    where: { id: source.id },
    data: {
      lastSyncAt: new Date(),
      importedCount: { increment: created + merged },
      errorCount: { increment: errors },
    },
  });
  // import singolo: riepilogo dei ribassi subito (durante un aggiornamento completo parte alla fine)
  if (notifyUserId) await flushDropDigest(notifyUserId).catch((e) => console.error('Riepilogo ribassi fallito:', e));

  return {
    fetched: items.length,
    created,
    updated,
    merged,
    errors,
    createdIds,
  };
}
