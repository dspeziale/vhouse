/** Tipi di venditore e loro nomi (usabili anche nelle pagine). Calcolo in seller-type.ts. */
export const SELLER_TYPES = ['PRIVATO', 'CONTATTO', 'CLIENTE', 'COMPETITOR_ESCLUSIVA', 'COMPETITOR_SEMI'] as const;
export type SellerType = (typeof SELLER_TYPES)[number];

export const SELLER_TYPE_LABEL: Record<SellerType, string> = {
  PRIVATO: 'Privato in pubblicità',
  CONTATTO: 'Contatto passato',
  CLIENTE: 'Cliente passato',
  COMPETITOR_ESCLUSIVA: 'Competitor in esclusiva',
  COMPETITOR_SEMI: 'Competitor in semi-esclusiva',
};
