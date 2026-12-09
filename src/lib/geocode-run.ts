import { prisma } from './prisma';
import { normText } from './deeds/normalize';
import { GEO_ZONE } from './connectors/geo-coords';
import { geocodeListing, hasCiviciData, type GeoResult } from './geocode';
import { isApproximatePosition, zoneCenter } from './omi-zones';
import { zoneForStreet } from './street-zones';
import { approximateCoordinates } from './connectors/geo-fallback';

type Pt = [number, number];
const km = (a: Pt, b: Pt) => Math.hypot((a[0] - b[0]) * 111.32, (a[1] - b[1]) * 111.32 * Math.cos((a[0] * Math.PI) / 180));
const zoneByNorm = new Map(Object.entries(GEO_ZONE).map(([k, v]) => [normText(k), v]));
const quartiereCenter = (q: string | null) => (q ? GEO_ZONE[q] || zoneByNorm.get(normText(q)) || null : null);

export interface GeocodeSummary {
  checked: number;
  civico: number;
  civicoVicino: number;
  via: number;
  moved: number;
  quartieriCorretti: number;
  /** senza via: riportati al centro (corretto) del loro quartiere */
  zona: number;
  skipped: number;
}

/**
 * Mette sulla mappa gli immobili di Roma nel punto della via/civico scritti nell'annuncio.
 * - onlyIds: solo questi (dopo un import); altrimenti tutti quelli di Roma.
 * - Non tocca le posizioni inserite a mano né quelle verificate con coordinate vere.
 * - Se il civico cade lontano dal quartiere riconosciuto dal testo (es. "Monti" letto in "Monti Tiburtini"),
 *   il quartiere si corregge con quello della via (non quelli assegnati a mano).
 */
export async function geocodeProperties(onlyIds?: string[]): Promise<GeocodeSummary> {
  const out: GeocodeSummary = { checked: 0, civico: 0, civicoVicino: 0, via: 0, moved: 0, quartieriCorretti: 0, zona: 0, skipped: 0 };
  if (!hasCiviciData()) return out;
  const manual = new Map((await prisma.streetZone.findMany({ select: { street: true, quartiere: true } })).map((s) => [s.street, s.quartiere]));
  const locations = await prisma.location.findMany({ where: { type: { in: ['QUARTIERE', 'ZONA_URBANISTICA'] } }, select: { id: true, name: true, municipio: true } });
  const locByName = new Map(locations.map((l) => [normText(l.name), l]));

  let cursor: string | undefined;
  for (;;) {
    const batch = await prisma.property.findMany({
      where: { comune: 'Roma', ...(onlyIds ? { id: { in: onlyIds } } : {}) },
      select: {
        id: true, title: true, address: true, description: true, quartiere: true, quartiereSource: true, omiZone: true,
        latitude: true, longitude: true, isAddressVerified: true, geoPrecision: true,
      },
      orderBy: { id: 'asc' },
      take: 1000,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!batch.length) break;
    cursor = batch[batch.length - 1].id;
    const updates: { id: string; data: Record<string, unknown> }[] = [];
    for (const p of batch) {
      out.checked++;
      // posizioni inserite a mano o verificate con coordinate vere: restano
      if (p.geoPrecision === 'MANUALE' || (p.isAddressVerified && p.latitude != null && p.longitude != null && !isApproximatePosition(p.latitude, p.longitude))) {
        out.skipped++;
        continue;
      }
      const anchor = quartiereCenter(p.quartiere) || (p.omiZone ? zoneCenter(p.omiZone) : null);
      let g: GeoResult | null = null;
      try {
        g = geocodeListing({ address: p.address, title: p.title, description: p.description, anchor });
      } catch {
        g = null;
      }
      if (!g) {
        // nessuna via: posizione approssimativa lontana dal suo quartiere (centro sbagliato, o quartiere trovato dopo l'import)
        // → centro del quartiere con il solito piccolo scostamento
        const qc0 = quartiereCenter(p.quartiere);
        const approx = p.latitude == null || p.longitude == null || p.geoPrecision != null || isApproximatePosition(p.latitude, p.longitude);
        if (qc0 && approx && (p.latitude == null || p.longitude == null || km(qc0, [p.latitude, p.longitude]) > 1)) {
          const c = approximateCoordinates('Roma', p.quartiere, p.id);
          if (c) {
            updates.push({ id: p.id, data: { latitude: c.latitude, longitude: c.longitude, geoPrecision: null } });
            out.zona++;
            out.moved++;
          }
        }
        continue;
      }
      if (g.precision === 'CIVICO') out.civico++;
      else if (g.precision === 'CIVICO_VICINO') out.civicoVicino++;
      else out.via++;
      const data: Record<string, unknown> = {};
      const moved = p.latitude == null || p.longitude == null || Math.abs(p.latitude - g.lat) > 1e-5 || Math.abs(p.longitude - g.lon) > 1e-5;
      if (moved) {
        data.latitude = g.lat;
        data.longitude = g.lon;
      }
      if (p.geoPrecision !== g.precision) data.geoPrecision = g.precision;
      // quartiere letto dal testo ma lontano dal civico: si prende quello della via
      const qc = quartiereCenter(p.quartiere);
      if (g.precision !== 'VIA' && p.quartiereSource !== 'MANUALE' && (!qc || km(qc, [g.lat, g.lon]) > 3)) {
        const z = await zoneForStreet(g.street, manual);
        if (z && z.quartiere !== p.quartiere) {
          const loc = locByName.get(normText(z.quartiere));
          data.quartiere = z.quartiere;
          data.quartiereSource = z.source === 'MANUALE' ? 'MANUALE' : 'STRADA';
          if (loc) {
            data.locationId = loc.id;
            data.municipio = loc.municipio;
          }
          out.quartieriCorretti++;
        }
      }
      if (Object.keys(data).length) {
        if (moved) out.moved++;
        updates.push({ id: p.id, data });
      }
    }
    for (let i = 0; i < updates.length; i += 200) {
      await prisma.$transaction(updates.slice(i, i + 200).map((u) => prisma.property.update({ where: { id: u.id }, data: u.data })));
    }
    if (batch.length < 1000) break;
  }
  return out;
}
