import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { emailConfigInfo, emailLayout, explainEmailError, sendEmail, verifyEmailConnection } from '@/lib/email/mailer';
import { appUrl } from '@/lib/telegram/client';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
  console.error('/api/email error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Stato della configurazione email e preferenza dell'utente. */
export async function GET() {
  try {
    const session = await requireAuth();
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { email: true, emailNotifications: true } });
    const info = emailConfigInfo();
    return NextResponse.json({
      configured: info.configured,
      provider: info.provider,
      // l'indirizzo del mittente solo agli amministratori
      sender: session.role === 'ADMIN' ? info.sender : null,
      email: user?.email,
      enabled: Boolean(user?.emailNotifications),
    });
  } catch (err) {
    return fail(err);
  }
}

const patchSchema = z.object({ enabled: z.boolean() });

/** Attiva o disattiva le notifiche via email per l'utente corrente. */
export async function PATCH(req: Request) {
  try {
    const session = await requireAuth();
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi' }, { status: 400 });
    await prisma.user.update({
      where: { id: session.userId },
      data: { emailNotifications: parsed.data.enabled, emailEnabledAt: parsed.data.enabled ? new Date() : null },
    });
    return NextResponse.json({ enabled: parsed.data.enabled });
  } catch (err) {
    return fail(err);
  }
}

/** Email di prova all'utente corrente: verifica credenziali Gmail e consegna. */
export async function POST() {
  try {
    const session = await requireAuth();
    try {
      await verifyEmailConnection();
      await sendEmail({
        to: session.email,
        subject: 'Prova di invio da vHouse',
        html: emailLayout({
          title: 'Le email funzionano',
          intro: `Ciao ${session.name.split(' ')[0] || ''}, questa è un'email di prova: la configurazione di invio è corretta.`,
          button: { text: 'Apri vHouse', url: appUrl('/impostazioni') },
          footer: 'Email di prova inviata da Impostazioni.',
        }),
      });
      return NextResponse.json({ ok: true, to: session.email });
    } catch (err) {
      return NextResponse.json({ error: explainEmailError(err) }, { status: 502 });
    }
  } catch (err) {
    return fail(err);
  }
}
