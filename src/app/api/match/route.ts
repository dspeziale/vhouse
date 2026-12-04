import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { buyerSummaries } from '@/lib/buyer-matching-service';

/** Clienti acquirenti con i conteggi degli abbinamenti (pagina Abbinamenti). */
export async function GET() {
  try {
    await requireAuth();
    const buyers = await buyerSummaries();
    return NextResponse.json({ buyers });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('GET /api/match error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
