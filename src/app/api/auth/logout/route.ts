import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, getCurrentSession } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

export async function POST() {
  const session = await getCurrentSession();
  if (session) {
    await logAudit({
      userId: session.userId,
      action: 'LOGOUT',
      entityType: 'USER',
      entityId: session.userId,
    });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    path: '/',
    maxAge: 0,
  });
  return res;
}
