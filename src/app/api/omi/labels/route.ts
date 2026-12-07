import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { omiZoneLabels } from '@/lib/omi-zones';

/** Denominazioni delle zone OMI di Roma ({ C29: "CASAL BERTONE-PORTONACCIO", … }) per le schede immobile. */
export async function GET() {
  try {
    await requireAuth();
    return NextResponse.json({ labels: omiZoneLabels() }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
