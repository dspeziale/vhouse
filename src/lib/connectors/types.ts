import type { ListingContact } from './contact-extract';
import type { ListingDocument } from './document-extract';
import type { PropertyCondition, PropertyType } from '@prisma/client';

export interface NormalizedPropertyInput {
  externalId: string;
  originalUrl?: string;
  title: string;
  propertyType: PropertyType;
  price: number;
  surfaceSqm: number;
  rooms?: number;
  bedrooms?: number;
  bathrooms?: number;
  floor?: string;
  condition?: PropertyCondition;
  energyClass?: string;
  address?: string;
  isAddressVerified?: boolean;
  comune: string;
  municipio?: string;
  quartiere?: string;
  zona?: string;
  latitude?: number;
  longitude?: number;
  description: string;
  images?: string[];
  publishedAt?: Date;
  hasElevator?: boolean;
  hasBalcony?: boolean;
  hasTerrace?: boolean;
  hasGarden?: boolean;
  hasGarage?: boolean;
  hasParking?: boolean;
  isDemoData?: boolean;
  /** contatti reali dell'annuncio (agente, agenzia, delegato...) */
  contacts?: ListingContact[];
  /** documenti allegati (aste: perizia, avviso, ordinanza, planimetrie...) */
  documents?: ListingDocument[];
  /** vendita (default) o affitto: per gli affitti price è il canone mensile */
  contractType?: 'VENDITA' | 'AFFITTO';
  /** metri quadri accessori, spese condominiali, servizi, scritte dell'annuncio */
  extras?: import('./listing-extras').ListingExtras;
  /** aste giudiziarie: prezzi, date, ribassi, occupazione, stato, composizione, procedura */
  auction?: import('./auction-extract').AuctionDetails;
  /** chi pubblica l'annuncio (default agenzia) */
  advertiserType?: 'AGENZIA' | 'PRIVATO';
  advertiserName?: string;
  advertiserPhone?: string;
  otherPhones?: string;
  /** portale d'origine (es. immobiliare, idealista) per gli import da elenchi */
  portal?: string;
  /** annuncio già ritirato dal portale (elenchi dei ritirati): entra come immobile uscito dal mercato */
  withdrawnAt?: Date;
  /** annuncio già presente con lo stesso codice del portale (import da elenchi): si aggiorna quello */
  linkedListingId?: string;
  /** false se il comune non è stato riconosciuto nella Città Metropolitana di Roma */
  areaDetected?: boolean;
}

export interface ConnectorDefinition {
  code: string;
  name: string;
  type: 'OFFICIAL_API' | 'AUTHORIZED_FEED' | 'CSV_IMPORT' | 'MANUAL' | 'OPEN_DATA' | 'PARTNER_PORTAL';
  defaultStatus: 'ACTIVE' | 'DISABLED' | 'REQUIRES_AUTH';
  authorizationStatus: string;
  authRequirements: string;
  envKeyRequired?: string;
}
