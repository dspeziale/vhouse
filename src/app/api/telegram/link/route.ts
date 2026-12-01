import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { getBotUsername, telegramToken } from '@/lib/telegram/client';

/** Stato del collegamento Telegram dell'utente corrente. */
export async function GET() {
  try {
    const session = await requireAuth();
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { telegramChatId: true, telegramUsername: true, telegramLinkedAt: true },
    });
    const configured = Boolean(telegramToken());
    return NextResponse.json({
      configured,
      botUsername: configured ? await getBotUsername() : null,
      linked: Boolean(user?.telegramChatId),
      username: user?.telegramUsername || null,
      linkedAt: user?.telegramLinkedAt || null,
    });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}

/** Genera un link monouso (valido 15 minuti) per collegare la chat Telegram. */
export async function POST() {
  try {
    const session = await requireAuth();
    if (!telegramToken()) return NextResponse.json({ error: 'Bot Telegram non configurato (TELEGRAM_BOT_TOKEN)' }, { status: 400 });
    const bot = await getBotUsername();
    if (!bot) return NextResponse.json({ error: 'Token del bot non valido' }, { status: 400 });
    const code = crypto.randomBytes(12).toString('base64url');
    await prisma.user.update({
      where: { id: session.userId },
      data: { telegramLinkCode: code, telegramLinkExpires: new Date(Date.now() + 15 * 60 * 1000) },
    });
    return NextResponse.json({ url: `https://t.me/${bot}?start=${code}`, botUsername: bot, expiresInMinutes: 15 });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}

/** Scollega la chat. */
export async function DELETE() {
  try {
    const session = await requireAuth();
    await prisma.user.update({ where: { id: session.userId }, data: { telegramChatId: null, telegramLinkedAt: null, telegramLinkCode: null } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}
