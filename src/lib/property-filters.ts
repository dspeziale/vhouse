import type { Prisma } from '@prisma/client';
import { BARE_OWNERSHIP_WHERE } from './bare-ownership';
import { excludedAdvertisersWhere } from './advertisers';

/**
 * Costruisce il filtro Prisma degli immobili a partire dai parametri di ricerca.
 * Condiviso da GET /api/properties e dalla verifica delle ricerche salvate dopo ogni import.
 */
export function buildPropertyWhere(
  input: URLSearchParams | Record<string, unknown>,
  userId?: string
): Prisma.PropertyWhereInput {
  const get = (k: string): string | undefined => {
    const v = input instanceof URLSearchParams ? input.get(k) : input[k];
    if (v === undefined || v === null || v === false) return undefined;
    const s = String(v).trim();
    return s ? s : undefined;
  };
  const num = (k: string) => (get(k) !== undefined && !Number.isNaN(Number(get(k))) ? Number(get(k)) : undefined);
  const flag = (k: string) => get(k) === 'true';

  const q = get('q');
  const comune = get('comune');
  const municipio = get('municipio');
  const quartiere = get('quartiere');
  const zona = get('zona');
  const omiZone = get('omiZone');
  const propertyType = get('propertyType');
  const condition = get('condition');
  const energyClass = get('energyClass');
  const floor = get('floor');
  const minPrice = num('minPrice');
  const maxPrice = num('maxPrice');
  const minSqm = num('minSqm');
  const maxSqm = num('maxSqm');
  const maxPriceSqm = num('maxPriceSqm');
  const minRooms = num('minRooms');
  const minBedrooms = num('minBedrooms');
  const minBathrooms = num('minBathrooms');
  const minScore = num('minScore');

  // gli annunci ritirati (REMOVED, rilevati dall'aggiornamento periodico) si vedono solo su richiesta
  const where: Prisma.PropertyWhereInput = {
    status: flag('includeRemoved') ? { not: 'ARCHIVED' } : { notIn: ['ARCHIVED', 'REMOVED'] },
  };
  // vendita (predefinito) / affitto / tutti: i canoni non si mescolano con i prezzi di vendita
  const contract = (get('contract') || 'VENDITA').toUpperCase();
  if (contract === 'VENDITA' || contract === 'AFFITTO') where.contractType = contract;
  // agenzie / privati
  const advertiser = get('advertiser')?.toUpperCase();
  if (advertiser === 'AGENZIA' || advertiser === 'PRIVATO') where.advertiserType = advertiser;
  // tutti gli annunci di un'agenzia (clic sul nome nella scheda immobile)
  const agenzia = get('agenzia');
  if (agenzia) where.advertiserName = { equals: agenzia, mode: 'insensitive' };
  const and: Prisma.PropertyWhereInput[] = [];

  if (q) {
    and.push({
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { quartiere: { contains: q, mode: 'insensitive' } },
        { comune: { contains: q, mode: 'insensitive' } },
        { advertiserName: { contains: q, mode: 'insensitive' } },
        { advertiserPhone: { contains: q.replace(/\s/g, '') } },
      ],
    });
  }
  if (comune) where.comune = { equals: comune, mode: 'insensitive' };
  const regione = get('regione');
  const provincia = get('provincia');
  if (regione) where.regione = regione;
  if (provincia) where.provincia = provincia.toUpperCase();
  if (municipio) where.municipio = { equals: municipio, mode: 'insensitive' };
  if (quartiere) where.quartiere = { equals: quartiere, mode: 'insensitive' };
  if (zona) where.zona = { contains: zona, mode: 'insensitive' };
  // una o più zone OMI separate da virgola
  if (omiZone) {
    const codes = omiZone.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
    if (codes.length) where.omiZone = { in: codes };
  }
  // tipologia e stato accettano più valori separati da virgola
  const list = (v?: string) => (v ? v.split(',').map((x) => x.trim()).filter(Boolean) : []);
  const types = list(propertyType);
  if (types.length === 1) where.propertyType = types[0] as Prisma.EnumPropertyTypeFilter;
  else if (types.length > 1) where.propertyType = { in: types } as Prisma.EnumPropertyTypeFilter;
  const conditions = list(condition);
  if (conditions.length === 1) where.condition = conditions[0] as Prisma.EnumPropertyConditionFilter;
  else if (conditions.length > 1) where.condition = { in: conditions } as Prisma.EnumPropertyConditionFilter;
  if (energyClass) where.energyClass = { equals: energyClass, mode: 'insensitive' };
  if (floor) where.floor = { equals: floor, mode: 'insensitive' };

  if (minPrice !== undefined || maxPrice !== undefined) {
    where.price = {
      ...(minPrice !== undefined ? { gte: minPrice } : {}),
      ...(maxPrice !== undefined ? { lte: maxPrice } : {}),
    };
  }
  if (minSqm !== undefined || maxSqm !== undefined) {
    where.surfaceSqm = {
      ...(minSqm !== undefined ? { gte: minSqm } : {}),
      ...(maxSqm !== undefined ? { lte: maxSqm } : {}),
    };
  }
  if (maxPriceSqm !== undefined) where.pricePerSqm = { lte: maxPriceSqm };
  if (minRooms !== undefined) where.rooms = { gte: minRooms };
  if (minBedrooms !== undefined) where.bedrooms = { gte: minBedrooms };
  if (minBathrooms !== undefined) where.bathrooms = { gte: minBathrooms };

  const features = ['hasElevator', 'hasBalcony', 'hasTerrace', 'hasGarden', 'hasGarage'].filter(flag);
  if (features.length) {
    where.features = Object.fromEntries(features.map((f) => [f, true])) as Prisma.PropertyFeatureWhereInput;
  }

  if (flag('priceReduced')) where.status = 'PRICE_REDUCED';
  if (flag('onlyNew')) where.publishedAt = { gte: new Date(Date.now() - 7 * 86400000) };
  if (flag('longOnMarket')) where.daysOnMarket = { gte: 90 };
  // solo annunci con un telefono dell'inserzionista (principale o altri numeri)
  if (flag('withPhone'))
    and.push({ OR: [{ AND: [{ advertiserPhone: { not: null } }, { advertiserPhone: { not: '' } }] }, { AND: [{ otherPhones: { not: null } }, { otherPhones: { not: '' } }] }] });
  if (flag('onlyAuctions')) and.push({ title: { startsWith: '[ASTA]' } });
  // preaste: acquisto prima dell'asta (saldo e stralcio)
  if (flag('onlyPreAuctions')) and.push({ title: { startsWith: '[PREASTA]' } });
  if (flag('excludeAuctions')) and.push({ NOT: { title: { startsWith: '[ASTA]' } } });
  // nuda proprietà (riconosciuta dal testo): solo queste, oppure escluse
  if (flag('onlyBareOwnership')) and.push(BARE_OWNERSHIP_WHERE);
  if (flag('excludeBareOwnership')) and.push({ NOT: BARE_OWNERSHIP_WHERE });
  // stato del contatto con il proprietario
  const call = get('callStatus')?.toUpperCase();
  if (call === 'DA_CONTATTARE') and.push({ OR: [{ ownerContactId: null }, { ownerContact: { callStatus: { in: ['DA_CONTATTARE'] } } }, { ownerContact: { callStatus: null } }] });
  else if (call && /^[A-Z_]{4,20}$/.test(call)) where.ownerContact = { callStatus: call };
  if (flag('callDue')) {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    where.ownerContact = { ...((where.ownerContact as Prisma.ContactWhereInput) || {}), nextActivityAt: { lte: end } };
  }
  // aste: occupazione, numero di ribassi, asta entro N giorni
  const occ = get('occupancy')?.toUpperCase();
  if (occ === 'LIBERO' || occ === 'OCCUPATO_DEBITORE' || occ === 'OCCUPATO_TERZI') where.occupancy = occ;
  else if (occ === 'OCCUPATO_ANY') where.occupancy = { in: ['OCCUPATO_DEBITORE', 'OCCUPATO_TERZI', 'OCCUPATO'] };
  // vendite precedenti andate deserte: almeno N volte, oppure mai (prima asta)
  const roundsRaw = get('minRounds');
  const minRounds = Number(roundsRaw);
  if (roundsRaw?.toUpperCase() === 'NONE') and.push({ OR: [{ auctionRounds: null }, { auctionRounds: 0 }] });
  else if (minRounds > 0) where.auctionRounds = { gte: minRounds };
  // ribasso totale dal primo prezzo d'asta (%)
  const minReduction = Number(get('minReduction'));
  if (minReduction > 0) where.auctionReductionPct = { gte: minReduction };
  const within = Number(get('auctionWithin'));
  if (within > 0) where.auctionDate = { gte: new Date(), lte: new Date(Date.now() + within * 86400000) };
  if (flag('onlyFavorites') && userId) where.favorites = { some: { userId } };
  if (flag('onlyAiOpportunities')) where.latestScore = { gte: 75 };
  else if (minScore !== undefined) where.latestScore = { gte: minScore };

  // inserzionisti esclusi dalla pagina Inserzionisti (elenco caricato con loadAdvertiserFlags() dalla route)
  if (!flag('withExcluded')) {
    const ex = excludedAdvertisersWhere();
    if (ex) and.push(ex);
  }

  if (and.length) where.AND = and;
  return where;
}
