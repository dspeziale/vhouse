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
  /** rotazione: quanto si vende nella zona rispetto alle altre (0–100) */
  rotation: ZoneRotation;
}

export type RotationLevel = 'ALTA' | 'MEDIA' | 'BASSA' | 'DATI_INSUFFICIENTI';

export interface ZoneRotation {
  /** 0–100: metà dal volume di compravendite (posizione tra le zone), metà dalla velocità con cui escono gli annunci */
  score: number | null;
  level: RotationLevel;
  /** posizione per numero di atti dell'ultimo anno (1 = la zona dove si vende di più) */
  salesRank: number | null;
  zonesRanked: number;
  /** annunci usciti dal mercato (venduti o ritirati) nella finestra osservata */
  exited: number;
  /** quota degli annunci che esce dal mercato in un anno (es. 120 = lo stock si rinnova 1,2 volte l'anno) */
  turnoverPct: number | null;
  /** giorni mediani tra la prima vista dell'annuncio e l'uscita dal mercato */
  medianDaysToExit: number | null;
}

export const ROTATION_LABEL: Record<RotationLevel, string> = {
  ALTA: 'Rotazione alta',
  MEDIA: 'Rotazione media',
  BASSA: 'Rotazione bassa',
  DATI_INSUFFICIENTI: 'Rotazione: dati insufficienti',
};

export const LIQUIDITY_LABEL: Record<LiquidityLevel, string> = {
  LIQUIDA: 'Zona liquida',
  MEDIA: 'Liquidità media',
  POCO_LIQUIDA: 'Poco liquida',
  DATI_INSUFFICIENTI: 'Liquidità: dati insufficienti',
};
