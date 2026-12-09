import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { logPageView } from '@/lib/activity-log';

/** Pagina mostrata nel browser: voce "pagina aperta" del registro attività. */
export async function POST(req: Request) {
  try {
    const session = await requireAuth();
    const body = (await req.json().catch(() => null)) as { path?: unknown } | null;
    const path = typeof body?.path === 'string' ? body.path.split('?')[0] : '';
    if (!path.startsWith('/') || path.length > 300 || path.startsWith('/api/')) return NextResponse.json({ ok: false }, { status: 400 });
    await logPageView(session.userId, path, req.headers);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
