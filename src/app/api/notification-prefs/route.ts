import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { readPrefs } from '@/lib/notification-prefs';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  console.error('/api/notification-prefs error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Preferenze di notifica dell'utente corrente (con i valori predefiniti). */
export async function GET() {
  try {
    const session = await requireAuth();
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { notificationPrefs: true } });
    return NextResponse.json({ prefs: readPrefs(user?.notificationPrefs) });
  } catch (err) {
    return fail(err);
  }
}

/** Salva le preferenze: i valori non validi tornano ai predefiniti. */
export async function PUT(req: Request) {
  try {
    const session = await requireAuth();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Dati non validi' }, { status: 400 });
    const prefs = readPrefs((body as { prefs?: unknown }).prefs ?? body);
    await prisma.user.update({ where: { id: session.userId }, data: { notificationPrefs: JSON.parse(JSON.stringify(prefs)) } });
    return NextResponse.json({ prefs });
  } catch (err) {
    return fail(err);
  }
}
