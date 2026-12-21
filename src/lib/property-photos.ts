/**
 * Foto caricate a mano nella scheda immobile. Gli elenchi importati (export BetterPlace) arrivano senza foto
 * e i portali da cui provengono non si leggono in automatico: le foto le aggiunge chi lavora l'immobile.
 * L'indirizzo della foto entra in Property.images, così card, mappa, galleria e PDF la trovano come le altre.
 */
export const PROPERTY_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const PROPERTY_PHOTO_MAX_COUNT = 30;
export const PROPERTY_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export const propertyPhotoUrl = (propertyId: string, photoId: string) => `/api/properties/${propertyId}/foto/${photoId}`;
export const isUploadedPhoto = (url: string) => /^\/api\/properties\/[^/]+\/foto\/[^/]+$/.test(url);

/** Foto nuove dal portale + quelle caricate a mano, che un aggiornamento dell'annuncio non deve cancellare. */
export function keepUploadedPhotos(incoming: string[], existing: string[] | null | undefined): string[] {
  const own = (existing || []).filter(isUploadedPhoto);
  return [...incoming.filter((u) => !own.includes(u)), ...own];
}
