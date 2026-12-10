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

const center = (z: { bbox: [number, number, number, number] }) => [(z.bbox[0] + z.bbox[2]) / 2, (z.bbox[1] + z.bbox[3]) / 2];

/**
 * 3. Forchetta del canone concordato della zona OMI, già maggiorata (minimo e massimo dell'Allegato 1).
 * Zone senza valori (agro, zone nuove): come dice l'accordo, quelli della zona attigua (la più vicina che li ha).
 */
export function concordatoBand(omiZone: string | null | undefined): (RentBand & { maggiorazionePct: number; zone: string; adiacente: boolean }) | null {
  const d = concordatoData();
  if (!d || !omiZone) return null;
  let code = omiZone;
  let b = d.zones[omiZone];
  if (!b) {
    const z = getOmiZone(omiZone);
    if (!z) return null;
    const [x, y] = center(z);
    let best = Infinity;
    for (const k of Object.keys(d.zones)) {
      const o = getOmiZone(k);
      if (!o) continue;
      const [ox, oy] = center(o);
      const dist = (ox - x) ** 2 * 0.55 + (oy - y) ** 2;
      if (dist < best) {
        best = dist;
        code = k;
      }
    }
    b = d.zones[code];
    if (!b || code === omiZone) return null;
  }
  const k = 1 + (d.maggiorazionePct || 0) / 100;
  return { min: Math.round(b[0] * k * 100) / 100, max: Math.round(b[1] * k * 100) / 100, maggiorazionePct: d.maggiorazionePct || 0, zone: code, adiacente: code !== omiZone };
}

export interface RentReference {
  /** canone richiesto al m² al mese, se l'immobile è in affitto */
  canoneSqm: number | null;
  surfaceSqm: number;
  concordato: (RentBand & { maggiorazionePct: number; zone: string; adiacente: boolean }) | null;
  omi: RentBand | null;
  market: { sqm: number; n: number } | null;
}

/** I tre riferimenti per il canone di un immobile residenziale a Roma, nell'ordine d'importanza. */
export async function rentReference(p: {
  comune: string;
  omiZone: string | null;
  propertyType: string;
  condition?: string | null;
  surfaceSqm: number;
  price: number;
  contractType: string;
}): Promise<RentReference | null> {
  if (p.comune.trim().toLowerCase() !== 'roma' || !p.omiZone || !p.surfaceSqm) return null;
  if (!['APPARTAMENTO', 'ATTICO', 'VILLA', 'VILLINO', 'LOFT'].includes(p.propertyType)) return null;
  const { rentIndex } = await import('@/lib/str-potential');
  const idx = await rentIndex().catch(() => null);
  const m = idx?.byZone.get(p.omiZone);
  const ref: RentReference = {
    canoneSqm: p.contractType === 'AFFITTO' && p.price > 0 ? Math.round((p.price / p.surfaceSqm) * 100) / 100 : null,
    surfaceSqm: p.surfaceSqm,
    concordato: concordatoBand(p.omiZone),
    omi: omiRentBand(p.omiZone, p.propertyType, p.condition),
    market: m ? { sqm: m.sqm, n: m.n } : null,
  };
  return ref.concordato || ref.omi || ref.market ? ref : null;
}
