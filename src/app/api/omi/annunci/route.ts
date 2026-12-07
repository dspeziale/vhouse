import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { askingQuotes } from '@/lib/asking-omi';
import { getOmiZone } from '@/lib/omi-zones';
import { italiaOmiZones } from '@/lib/geo/omi-italia';

/** Quotazioni da annunci (zone OMI di Roma e comuni fuori Roma) accanto alla quotazione OMI ufficiale, se c'è. */
export async function GET() {
  try {
    await requireAuth();
    const q = await askingQuotes();
    const median = (xs: number[]) => {
      const s = [...xs].sort((a, b) => a - b);
      return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
    };
    const rows = [
      ...[...q.byZone.values()].map((a) => {
        const z = getOmiZone(a.key);
        return { kind: 'ZONA' as const, name: z?.name ?? null, quartiere: z?.quartiere ?? null, omi: z?.civili ?? null, ...a };
      }),
      ...[...q.byComune.values()]
        .filter((a) => a.key !== 'Roma')
        .map((a) => {
          // OMI del comune: mediana dei minimi e dei massimi delle zone con quotazione
          const zs = italiaOmiZones(a.key).filter((z) => z.civ);
          const lo = median(zs.map((z) => z.civ![0]));
          const hi = median(zs.map((z) => z.civ![1]));
          return { kind: 'COMUNE' as const, name: a.key, quartiere: null, omi: lo && hi ? ([lo, hi] as [number, number]) : null, ...a };
        }),
    ].sort((x, y) => Number(!!x.omi) - Number(!!y.omi) || y.count - x.count);
    return NextResponse.json({ rows, ratio: q.ratio, ratioZones: q.ratioZones });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('[omi/annunci]', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
