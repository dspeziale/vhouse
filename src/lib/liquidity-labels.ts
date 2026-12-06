/** Etichette dell'indice di liquidità, usabili anche lato client (niente Prisma). */
export type LiquidityLevel = 'LIQUIDA' | 'MEDIA' | 'POCO_LIQUIDA' | 'DATI_INSUFFICIENTI';

export interface ZoneLiquidity {
  zone: string;
  forSale: number;
  sold12m: number;
  indexPct: number | null;
  medianDeedSqm: number | null;
  realisticPct: number | null;
  level: LiquidityLevel;
  note: string;
}

export const LIQUIDITY_LABEL: Record<LiquidityLevel, string> = {
  LIQUIDA: 'Zona liquida',
  MEDIA: 'Liquidità media',
  POCO_LIQUIDA: 'Poco liquida',
  DATI_INSUFFICIENTI: 'Liquidità: dati insufficienti',
};
