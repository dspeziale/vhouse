import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth, hashPassword } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { parsePaging } from '@/lib/paging';
import { USER_SELECT } from '@/lib/users';
import { sendCredentialsEmail } from '@/lib/email/account';
import { explainEmailError } from '@/lib/email/mailer';

const createUserSchema = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().min(2).max(120),
  password: z.string().min(8).max(200),
  role: z.enum(['ADMIN', 'AGENT', 'ANALYST']).default('AGENT'),
  isActive: z.boolean().default(true),
  /** invia all'utente un'email con email e password */
  sendEmail: z.boolean().optional(),
});

const SORTS = ['name', 'email', 'role', 'isActive', 'lastLoginAt', 'createdAt'] as const;

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Accesso riservato agli amministratori' }, { status: 403 });
  console.error('/api/users error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Elenco utenti paginato e ordinabile (solo amministratori). Filtri: q, role, status (active|inactive). */
export async function GET(req: Request) {
  try {
    await requireAuth(['ADMIN']);
    const params = new URL(req.url).searchParams;
    const paging = parsePaging(params, SORTS, 'createdAt');
    const q = params.get('q')?.trim();
    const role = params.get('role');
    const status = params.get('status');

    const where: Prisma.UserWhereInput = {};
    if (q) where.OR = [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }];
    if (role === 'ADMIN' || role === 'AGENT' || role === 'ANALYST') where.role = role;
    if (status === 'active') where.isActive = true;
    if (status === 'inactive') where.isActive = false;

    const [rows, total, byRole, active] = await Promise.all([
      prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: [
          // "nulls" è ammesso solo sui campi facoltativi
          paging.sort === 'lastLoginAt' ? { lastLoginAt: { sort: paging.dir, nulls: 'last' } } : { [paging.sort]: paging.dir },
          { id: 'asc' },
        ] as Prisma.UserOrderByWithRelationInput[],
        skip: paging.skip,
        take: paging.pageSize,
      }),
      prisma.user.count({ where }),
      prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      prisma.user.count({ where: { isActive: true } }),
    ]);
    const counts = {
      total: byRole.reduce((s, r) => s + r._count._all, 0),
      active,
      ...Object.fromEntries(byRole.map((r) => [r.role, r._count._all])),
    };
    // `users` resta per compatibilità con i client esistenti
    return NextResponse.json({ rows, users: rows, total, counts });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN']);
    const parsed = createUserSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dati utente non validi', details: parsed.error.flatten() }, { status: 400 });
    }
    const email = parsed.data.email.toLowerCase();
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) return NextResponse.json({ error: 'Email già registrata' }, { status: 409 });

    const created = await prisma.user.create({
      data: {
        email,
        name: parsed.data.name,
        passwordHash: await hashPassword(parsed.data.password),
        role: parsed.data.role,
        isActive: parsed.data.isActive,
      },
      select: USER_SELECT,
    });

    await logAudit({
      userId: session.userId,
      action: 'CREATE_USER',
      entityType: 'USER',
      entityId: created.id,
      details: { email: created.email, role: created.role },
    });
    let emailSent: boolean | undefined;
    let emailError: string | undefined;
    if (parsed.data.sendEmail) {
      try {
        await sendCredentialsEmail({ to: created.email, name: created.name, password: parsed.data.password, reason: 'created', by: session.name || 'L’amministratore' });
        emailSent = true;
      } catch (e) {
        emailSent = false;
        emailError = explainEmailError(e);
      }
    }
    return NextResponse.json({ user: created, emailSent, emailError }, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
