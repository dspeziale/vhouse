import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { zoneLiquidity } from '@/lib/liquidity';
import { getOmiZone } from '@/lib/omi-zones';

/** Indice di liquidità per zona OMI. ?zona=B12 per una sola zona. */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const zone = new URL(req.url).searchParams.get('zona');
    const all = await zoneLiquidity();
    const withName = (z: NonNullable<ReturnType<typeof all.get>>) => {
      const omi = getOmiZone(z.zone);
      return { ...z, name: omi?.name ?? null, quartiere: omi?.quartiere ?? null };
    };
    if (zone) {
      const z = all.get(zone);
      return NextResponse.json({ zone: z ? withName(z) : null });
    }
    const zones = [...all.values()].map(withName).sort((a, b) => (b.indexPct ?? -1) - (a.indexPct ?? -1));
    return NextResponse.json({ zones });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('[liquidita]', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
