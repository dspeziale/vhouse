import type { PropertyCondition } from '@prisma/client';
import { prisma } from '@/lib/prisma';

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
  return Object.keys(data).length > 0 || featureOn.length > 0;
}
