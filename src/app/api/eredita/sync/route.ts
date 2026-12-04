import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { syncInheritances } from '@/lib/inheritance/gazzetta';

/** Lettura della Gazzetta in background (solo amministratori): utile per completare lo storico subito. */
export async function POST(req: Request) {
  try {
    await requireAuth(['ADMIN']);
    const url = new URL(req.url);
    const maxIssues = Math.min(Math.max(Number(url.searchParams.get('max')) || 40, 1), 300);
    void syncInheritances({ maxIssues }).then((r) => console.log('[eredita] lettura Gazzetta', JSON.stringify(r)));
    return NextResponse.json({ started: true, maxIssues }, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
