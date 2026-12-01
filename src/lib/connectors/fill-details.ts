import type { PropertyCondition } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { AuctionDetails } from './auction-extract';

/** Caratteristiche lette da una scheda (sottoinsieme di NormalizedPropertyInput). */
export interface DetailsInput {
  rooms?: number;
  bedrooms?: number;
  bathrooms?: number;
  floor?: string;
  energyClass?: string;
  condition?: PropertyCondition;
  hasElevator?: boolean;
  hasBalcony?: boolean;
  hasTerrace?: boolean;
  hasGarden?: boolean;
  hasGarage?: boolean;
  hasParking?: boolean;
  auction?: AuctionDetails;
}

const FEATURE_KEYS = ['hasElevator', 'hasBalcony', 'hasTerrace', 'hasGarden', 'hasGarage', 'hasParking'] as const;

/**
 * Completa un immobile già presente con le caratteristiche lette dalla scheda: riempie solo i campi
 * vuoti (mai sovrascrive dati inseriti a mano) e accende le dotazioni presenti. Restituisce true se ha cambiato qualcosa.
 */
export async function fillMissingDetails(propertyId: string, d: DetailsInput): Promise<boolean> {
  const p = await prisma.property.findUnique({
    where: { id: propertyId },
    select: { rooms: true, bedrooms: true, bathrooms: true, floor: true, energyClass: true, condition: true, features: true },
  });
  if (!p) return false;
  const data: Record<string, unknown> = {};
  if (p.rooms == null && d.rooms) data.rooms = d.rooms;
  if (p.bedrooms == null && d.bedrooms !== undefined) data.bedrooms = d.bedrooms;
  if (p.bathrooms == null && d.bathrooms) data.bathrooms = d.bathrooms;
  if (!p.floor && d.floor) data.floor = d.floor;
  if (!p.energyClass && d.energyClass) data.energyClass = d.energyClass;
  // BUONO è il valore predefinito all'import: si sostituisce con lo stato dichiarato nella scheda
  if (p.condition === 'BUONO' && d.condition && d.condition !== 'BUONO') data.condition = d.condition;

  const featureOn = FEATURE_KEYS.filter((k) => d[k] === true && !(p.features && p.features[k]));
  if (featureOn.length) {
    const on = Object.fromEntries(featureOn.map((k) => [k, true]));
    await prisma.propertyFeature.upsert({ where: { propertyId }, update: on, create: { propertyId, ...on } });
  }
  if (Object.keys(data).length) await prisma.property.update({ where: { id: propertyId }, data });
  const auctionChanged = d.auction ? await applyAuctionDetails(propertyId, d.auction) : false;
  return Object.keys(data).length > 0 || featureOn.length > 0 || auctionChanged;
}

/**
 * Salva i dettagli d'asta: sempre aggiornati (prezzo base e data cambiano a ogni ribasso).
 * Lo storico delle vendite si unisce a quello già noto, così i ribassi non si perdono se il portale lo accorcia.
 */
export async function applyAuctionDetails(propertyId: string, a: AuctionDetails): Promise<boolean> {
  const p = await prisma.property.findUnique({ where: { id: propertyId }, select: { auctionDetails: true } });
  if (!p) return false;
  const prev = (p.auctionDetails as AuctionDetails | null) || null;
  const byDate = new Map<string, number>();
  for (const h of [...(prev?.history || []), ...(a.history || [])]) byDate.set(h.date, h.basePrice);
  // il prezzo base precedente diventa storico quando cambia la data d'asta
  if (prev?.auctionDate && prev.basePrice && prev.auctionDate !== a.auctionDate) byDate.set(prev.auctionDate.slice(0, 10), prev.basePrice);
  if (a.auctionDate && a.basePrice) byDate.set(a.auctionDate.slice(0, 10), a.basePrice);
  const history = [...byDate.entries()].map(([date, basePrice]) => ({ date, basePrice })).sort((x, y) => x.date.localeCompare(y.date));
  const current = a.basePrice ?? history[history.length - 1]?.basePrice;
  const merged: AuctionDetails = { ...prev, ...a, history: history.length ? history : undefined };
  if (current && history.length) {
    merged.rounds = history.filter((h) => h.basePrice > current).length;
    const first = history[0].basePrice;
    merged.reductionPct = first > current ? Math.round(((first - current) / first) * 1000) / 10 : 0;
  }
  if (prev && JSON.stringify(prev) === JSON.stringify(merged)) return false;
  await prisma.property.update({
    where: { id: propertyId },
    data: {
      auctionDetails: merged as unknown as Prisma.InputJsonValue,
      auctionDate: merged.auctionDate ? new Date(merged.auctionDate.length === 10 ? `${merged.auctionDate}T12:00:00Z` : `${merged.auctionDate}+01:00`) : null,
      auctionBasePrice: merged.basePrice ?? null,
      auctionMinOffer: merged.minOffer ?? null,
      auctionRounds: merged.rounds ?? null,
      auctionReductionPct: merged.reductionPct ?? null,
      occupancy: merged.occupancy ?? null,
    },
  });
  return true;
}
