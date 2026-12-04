import crypto from 'crypto';
import { GEO_COMUNI, GEO_ZONE } from './geo-coords';
import { extraComune } from '../geo/regioni';

/**
 * Coordinate approssimative per gli annunci senza geolocalizzazione: centroide della zona
 * (Roma) o del comune, con uno scostamento deterministico per non sovrapporre i marker.
 * Non è la posizione reale dell'immobile (isAddressVerified resta false).
 */
export function approximateCoordinates(
  comune: string | null | undefined,
  quartiere: string | null | undefined,
  seedKey: string
): { latitude: number; longitude: number } | null {
  const zoneHit = quartiere && (!comune || comune === 'Roma') ? findKey(GEO_ZONE, quartiere) : undefined;
  // comuni delle regioni aperte: centro dalla zona OMI centrale
  const base = zoneHit ? GEO_ZONE[zoneHit] : comune ? GEO_COMUNI[findKey(GEO_COMUNI, comune) ?? ''] ?? extraComune(comune)?.center : undefined;
  if (!base) return null;

  // Roma senza zona: il centroide del comune è troppo concentrato, si allarga lo scostamento
  const spread = zoneHit ? 0.004 : comune === 'Roma' ? 0.03 : 0.006;
  const h = crypto.createHash('sha1').update(seedKey).digest();
  const dx = (h.readUInt16BE(0) / 65535 - 0.5) * 2 * spread;
  const dy = (h.readUInt16BE(2) / 65535 - 0.5) * 2 * spread;
  return { latitude: Number((base[0] + dy).toFixed(6)), longitude: Number((base[1] + dx * 1.3).toFixed(6)) };
}

function findKey(table: Record<string, [number, number]>, name: string): string | undefined {
  if (table[name]) return name;
  const n = name.toLowerCase();
  return Object.keys(table).find((k) => k.toLowerCase() === n);
}
