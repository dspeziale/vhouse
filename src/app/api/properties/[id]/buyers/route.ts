import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { buyersForProperty } from '@/lib/buyer-matching-service';

/** Clienti a cui proporre l'immobile, con punteggio di compatibilità. */
export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAuth();
    const { id } = await context.params;
    const buyers = await buyersForProperty(id);
    if (!buyers) return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });
    return NextResponse.json({ buyers });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('GET /api/properties/[id]/buyers error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
