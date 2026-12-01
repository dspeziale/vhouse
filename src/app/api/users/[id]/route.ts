import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth, hashPassword } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { USER_SELECT } from '@/lib/users';
import { sendCredentialsEmail } from '@/lib/email/account';
import { explainEmailError } from '@/lib/email/mailer';

const updateSchema = z
  .object({
    email: z.string().trim().email().optional(),
    name: z.string().trim().min(2).max(120).optional(),
    role: z.enum(['ADMIN', 'AGENT', 'ANALYST']).optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(8).max(200).optional(),
    /** scollega la chat Telegram dell'utente */
    unlinkTelegram: z.literal(true).optional(),
    /** con una nuova password: inviala all'utente via email */
    sendEmail: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, 'Nessuna modifica');

type Ctx = { params: Promise<{ id: string }> };

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Accesso riservato agli amministratori' }, { status: 403 });
  console.error('/api/users/[id] error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Quanti amministratori attivi restano escludendo l'utente indicato. */
function otherActiveAdmins(id: string) {
  return prisma.user.count({ where: { role: 'ADMIN', isActive: true, id: { not: id } } });
}

export async function GET(_req: Request, { params }: Ctx) {
  try {
    await requireAuth(['ADMIN']);
    const { id } = await params;
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        ...USER_SELECT,
        _count: { select: { appointments: true, deals: true, tasks: true, savedSearches: true, interactions: true } },
      },
    });
    if (!user) return NextResponse.json({ error: 'Utente non trovato' }, { status: 404 });
    return NextResponse.json({ user });
  } catch (err) {
    return fail(err);
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const session = await requireAuth(['ADMIN']);
    const { id } = await params;
    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi', details: parsed.error.flatten() }, { status: 400 });
    const { sendEmail: emailIt, ...d } = parsed.data;

    const current = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, role: true, isActive: true } });
    if (!current) return NextResponse.json({ error: 'Utente non trovato' }, { status: 404 });

    const self = id === session.userId;
    if (self && d.isActive === false) return NextResponse.json({ error: 'Non puoi disattivare il tuo account' }, { status: 400 });
    if (self && d.role && d.role !== 'ADMIN') return NextResponse.json({ error: 'Non puoi toglierti il ruolo di amministratore' }, { status: 400 });

    // resta sempre almeno un amministratore attivo
    const losesAdmin = current.role === 'ADMIN' && current.isActive && ((d.role && d.role !== 'ADMIN') || d.isActive === false);
    if (losesAdmin && (await otherActiveAdmins(id)) === 0) {
      return NextResponse.json({ error: 'Deve restare almeno un amministratore attivo' }, { status: 400 });
    }

    const data: Prisma.UserUpdateInput = {};
    if (d.name !== undefined) data.name = d.name;
    if (d.role !== undefined) data.role = d.role;
    if (d.isActive !== undefined) data.isActive = d.isActive;
    if (d.email !== undefined) {
      const email = d.email.toLowerCase();
      if (email !== current.email) {
        const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
        if (taken) return NextResponse.json({ error: 'Email già registrata' }, { status: 409 });
        data.email = email;
      }
    }
    if (d.password) data.passwordHash = await hashPassword(d.password);
    if (d.unlinkTelegram) {
      data.telegramChatId = null;
      data.telegramUsername = null;
      data.telegramLinkedAt = null;
      data.telegramLinkCode = null;
      data.telegramLinkExpires = null;
    }

    const user = await prisma.user.update({ where: { id }, data, select: USER_SELECT });
    await logAudit({
      userId: session.userId,
      action: d.password && Object.keys(d).length === 1 ? 'RESET_USER_PASSWORD' : 'UPDATE_USER',
      entityType: 'USER',
      entityId: id,
      // mai la password nei log
      details: { ...d, password: d.password ? '***' : undefined },
    });
    let emailSent: boolean | undefined;
    let emailError: string | undefined;
    if (emailIt && d.password) {
      try {
        await sendCredentialsEmail({ to: user.email, name: user.name, password: d.password, reason: 'reset', by: session.name || 'L’amministratore' });
        emailSent = true;
      } catch (e) {
        emailSent = false;
        emailError = explainEmailError(e);
      }
    }
    return NextResponse.json({ user, emailSent, emailError });
  } catch (err) {
    return fail(err);
  }
}

/**
 * Elimina un utente. Se ha dati collegati (contatti, appuntamenti, trattative…) non si può cancellare
 * senza perdere lo storico: in quel caso l'account viene disattivato e la risposta lo dice (deactivated: true).
 */
export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const session = await requireAuth(['ADMIN']);
    const { id } = await params;
    if (id === session.userId) return NextResponse.json({ error: 'Non puoi eliminare il tuo account' }, { status: 400 });

    const current = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, role: true, isActive: true } });
    if (!current) return NextResponse.json({ error: 'Utente non trovato' }, { status: 404 });
    if (current.role === 'ADMIN' && current.isActive && (await otherActiveAdmins(id)) === 0) {
      return NextResponse.json({ error: 'Deve restare almeno un amministratore attivo' }, { status: 400 });
    }

    try {
      await prisma.user.delete({ where: { id } });
      await logAudit({ userId: session.userId, action: 'DELETE_USER', entityType: 'USER', entityId: id, details: { email: current.email } });
      return NextResponse.json({ ok: true, deleted: true });
    } catch (e) {
      // vincoli sui dati collegati: si disattiva invece di cancellare
      if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === 'P2003' || e.code === 'P2014')) {
        await prisma.user.update({ where: { id }, data: { isActive: false, telegramChatId: null } });
        await logAudit({
          userId: session.userId,
          action: 'DEACTIVATE_USER',
          entityType: 'USER',
          entityId: id,
          details: { email: current.email, reason: 'dati collegati' },
        });
        return NextResponse.json({ ok: true, deleted: false, deactivated: true });
      }
      throw e;
    }
  } catch (err) {
    return fail(err);
  }
}
