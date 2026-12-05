import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { syncNplAssets } from '@/lib/npl/nplimmobiliare';

/** Lettura di NPL Immobiliare in background (solo amministratori). */
export async function POST(req: Request) {
  try {
    await requireAuth(['ADMIN']);
    const url = new URL(req.url);
    const maxPages = Math.min(Math.max(Number(url.searchParams.get('max')) || 300, 1), 3000);
    void syncNplAssets({ maxPages }).then((r) => console.log('[npl] lettura NPL Immobiliare', JSON.stringify(r)));
    return NextResponse.json({ started: true, maxPages }, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
