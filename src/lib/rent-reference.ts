import fs from 'node:fs';
import path from 'node:path';
import { getOmiZone } from '@/lib/omi-zones';

/**
 * Riferimenti per giudicare un canone di locazione a Roma (indicazioni di Vito, 10/12/2026), in ordine d'importanza:
 *  1. quotazione OMI di locazione della zona, per il tipo di abitazione (minimo e massimo al m² al mese);
 *  2. canone medio richiesto dagli annunci in affitto della zona;
 *  3. accordo territoriale del Comune di Roma (canone concordato, cedolare secca al 10%): minimo e massimo per zona OMI,
 *     con la maggiorazione ammessa finché manca il nuovo accordo (oggi +7,3% su minimo e massimo).
 */

export interface RentBand {
  min: number;
  max: number;
  /** tipologia OMI usata, es. "Abitazioni civili" */
  tipo?: string;
}

/** Tipologia OMI per un immobile: ville e villini, signorili per attici e immobili di pregio, economiche se da ristrutturare. */
function omiTipoFor(propertyType: string, condition?: string | null): string[] {
  if (propertyType === 'VILLA' || propertyType === 'VILLINO') return ['Ville e Villini', 'Abitazioni signorili', 'Abitazioni civili'];
  if (propertyType === 'ATTICO') return ['Abitazioni signorili', 'Abitazioni civili'];
  if (condition === 'DA_RISTRUTTURARE') return ['Abitazioni di tipo economico', 'Abitazioni civili'];
  return ['Abitazioni civili', 'Abitazioni di tipo economico'];
}

/** 1. Forchetta OMI di locazione (€/m² al mese) della zona per il tipo di abitazione. */
export function omiRentBand(omiZone: string | null | undefined, propertyType: string, condition?: string | null): RentBand | null {
  const z = getOmiZone(omiZone);
  if (!z) return null;
  for (const tipo of omiTipoFor(propertyType, condition)) {
    const r = z.rows.find((x) => x.tipo.toLowerCase() === tipo.toLowerCase() && x.locMin && x.locMax);
    if (r) return { min: r.locMin!, max: r.locMax!, tipo: r.tipo };
  }
  return z.affittoCivili ? { min: z.affittoCivili[0], max: z.affittoCivili[1], tipo: 'Abitazioni civili' } : null;
}

// ---- 3. canone concordato: src/data/roma-canone-concordato.json ----
interface ConcordatoData {
  /** maggiorazione in vigore su minimi e massimi, in % (es. 7.3) */
  maggiorazionePct: number;
  fonte?: string;
  /** zona OMI -> €/m² al mese [minimo, massimo] dell'accordo */
  zones: Record<string, [number, number]>;
}
let concordato: ConcordatoData | null | undefined;
function concordatoData(): ConcordatoData | null {
  if (concordato !== undefined) return concordato;
  try {
    concordato = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'roma-canone-concordato.json'), 'utf8')) as ConcordatoData;
  } catch {
    concordato = null; // accordo non ancora caricato
  }
  return concordato;
}

/** 3. Forchetta del canone concordato della zona OMI, già maggiorata. */
export function concordatoBand(omiZone: string | null | undefined): (RentBand & { maggiorazionePct: number }) | null {
  const d = concordatoData();
  const b = omiZone && d?.zones[omiZone];
  if (!d || !b) return null;
  const k = 1 + (d.maggiorazionePct || 0) / 100;
  return { min: Math.round(b[0] * k * 100) / 100, max: Math.round(b[1] * k * 100) / 100, maggiorazionePct: d.maggiorazionePct || 0 };
}
