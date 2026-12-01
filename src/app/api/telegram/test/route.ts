import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { appUrl, sendMessage } from '@/lib/telegram/client';

/** Messaggio di prova sulla chat collegata dell'utente corrente. */
export async function POST() {
  try {
    const session = await requireAuth();
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { telegramChatId: true, name: true } });
    if (!user?.telegramChatId) return NextResponse.json({ error: 'Telegram non collegato' }, { status: 400 });
    await sendMessage(user.telegramChatId, `🔔 <b>Prova riuscita</b>\nCiao ${user.name}, le notifiche di vHouse arrivano qui.`, { text: 'Apri vHouse', url: appUrl('/') });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: `Invio non riuscito: ${msg}` }, { status: 500 });
  }
}
