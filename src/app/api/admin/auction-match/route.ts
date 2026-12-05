import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { matchHiddenAuctions } from '@/lib/auction-match';

/** Ricalcola subito i collegamenti tra annunci normali che parlano di un'asta e le aste caricate (solo amministratori). */
export async function POST() {
  try {
    await requireAuth(['ADMIN']);
    return NextResponse.json(await matchHiddenAuctions());
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('[aste nascoste]', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
