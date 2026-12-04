import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { omiSemester, omiZonesInBBox } from '@/lib/omi-zones';
import { italiaOmiSemester, italiaOmiZonesInBBox } from '@/lib/geo/omi-italia';

/**
 * Perimetri delle zone OMI nel riquadro visibile della mappa, come GeoJSON:
 * Roma (zone B, C, D, E, R) e comuni di provincia e regioni aperte. ?bbox=minLon,minLat,maxLon,maxLat
 * Tutti gli anelli in un solo poligono: Leaflet riempie pari/dispari, quindi buchi e zone in più pezzi vengono giusti.
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const raw = (new URL(req.url).searchParams.get('bbox') || '').split(',').map(Number);
    if (raw.length !== 4 || raw.some((n) => !Number.isFinite(n))) return NextResponse.json({ error: 'bbox non valido' }, { status: 400 });
    const bb = raw as [number, number, number, number];
    // riquadri enormi (Italia intera): niente poligoni, sarebbero illeggibili e pesanti
    if (bb[2] - bb[0] > 3 || bb[3] - bb[1] > 3) return NextResponse.json({ type: 'FeatureCollection', features: [], tooLarge: true });

    const features: unknown[] = [];
    for (const z of omiZonesInBBox(bb)) {
      features.push({
        type: 'Feature',
        properties: { code: z.code, name: z.name, comune: 'Roma', fascia: z.fascia, min: z.civili?.[0] ?? null, max: z.civili?.[1] ?? null, tipo: z.residTipo, semester: omiSemester() },
        geometry: { type: 'Polygon', coordinates: z.rings },
      });
    }
    for (const { comune, zone: z } of italiaOmiZonesInBBox(bb)) {
      features.push({
        type: 'Feature',
        properties: { code: z.k, name: z.n, comune, fascia: z.f, min: z.civ?.[0] ?? null, max: z.civ?.[1] ?? null, tipo: z.t, semester: italiaOmiSemester() },
        geometry: { type: 'Polygon', coordinates: z.r },
      });
    }
    return NextResponse.json({ type: 'FeatureCollection', features });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('GET /api/omi/polygons error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
