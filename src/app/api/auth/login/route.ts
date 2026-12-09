import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  verifyPassword,
  createSessionToken,
  SESSION_COOKIE_NAME,
} from '@/lib/auth';
import { logAudit } from '@/lib/audit';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      await logAudit({ action: 'LOGIN_FAILED', entityType: 'USER', details: { email: String(body?.email ?? '').slice(0, 120), reason: 'dati non validi' } });
      return NextResponse.json(
        { error: 'Credenziali non valide' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
    });

    if (!user || !user.isActive) {
      await logAudit({
        userId: user?.id ?? null,
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: user?.id ?? null,
        details: { email: parsed.data.email.toLowerCase().slice(0, 120), reason: user ? 'utente disattivato' : 'utente inesistente' },
      });
      return NextResponse.json(
        { error: 'Email o password errati' },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      await logAudit({ userId: user.id, action: 'LOGIN_FAILED', entityType: 'USER', entityId: user.id, details: { email: user.email, reason: 'password errata' } });
      return NextResponse.json(
        { error: 'Email o password errati' },
        { status: 401 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    await logAudit({
      userId: user.id,
      action: 'LOGIN',
      entityType: 'USER',
      entityId: user.id,
    });

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });

    const isHttps =
      req.url.startsWith('https://') ||
      req.headers.get('x-forwarded-proto') === 'https';

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
