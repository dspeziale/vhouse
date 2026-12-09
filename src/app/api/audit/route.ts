import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { ACCESS_ACTIONS, describeAudit, deviceOf, kindOf, KIND_LABEL } from '@/lib/audit-labels';

const PAGE = 50;

/**
 * Registro degli accessi e delle attività (solo amministratori).
 * ?tipo=ACCESSI|FALLITI|MODIFICHE|DOWNLOAD|PAGINE · utente · q (percorso, azione, email, IP) · da, a (AAAA-MM-GG) · page · format=csv
 */
export async function GET(req: Request) {
  try {
    await requireAuth(['ADMIN']);
    const sp = new URL(req.url).searchParams;
    const tipo = sp.get('tipo') || '';
    const userId = sp.get('utente') || '';
    const q = (sp.get('q') || '').trim();
    const from = sp.get('da') ? new Date(`${sp.get('da')}T00:00:00`) : null;
    const to = sp.get('a') ? new Date(`${sp.get('a')}T23:59:59.999`) : null;
    const page = Math.max(1, Number(sp.get('page')) || 1);
    const csv = sp.get('format') === 'csv';

    const kindWhere: Prisma.AuditLogWhereInput =
      tipo === 'ACCESSI'
        ? { action: { in: ACCESS_ACTIONS } }
        : tipo === 'FALLITI'
          ? { action: 'LOGIN_FAILED' }
          : tipo === 'PAGINE'
            ? { action: 'PAGE_VIEW' }
            : tipo === 'DOWNLOAD'
              ? { OR: [{ action: 'DOWNLOAD' }, { action: { contains: 'EXPORT' } }] }
              : tipo === 'MODIFICHE'
                ? { action: { notIn: [...ACCESS_ACTIONS, 'PAGE_VIEW', 'DOWNLOAD'] }, NOT: { action: { contains: 'EXPORT' } } }
                : {};
    const where: Prisma.AuditLogWhereInput = {
      ...kindWhere,
      ...(userId ? { userId } : {}),
      ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { action: { contains: q.toUpperCase() } },
                  { ipAddress: { contains: q } },
                  { entityId: q },
                  { details: { path: ['path'], string_contains: q } },
                  { details: { path: ['email'], string_contains: q.toLowerCase() } },
                ],
              },
            ],
          }
        : {}),
    };

    const select = {
      id: true,
      createdAt: true,
      action: true,
      entityType: true,
      entityId: true,
      details: true,
      ipAddress: true,
      user: { select: { id: true, name: true, email: true } },
    } satisfies Prisma.AuditLogSelect;
    const shape = (r: Prisma.AuditLogGetPayload<{ select: typeof select }>) => {
      const d = (r.details && typeof r.details === 'object' && !Array.isArray(r.details) ? r.details : null) as Record<string, unknown> | null;
      return {
        id: r.id,
        at: r.createdAt,
        action: r.action,
        kind: kindOf(r.action),
        text: describeAudit(r.action, d),
        path: typeof d?.path === 'string' ? d.path : null,
        method: typeof d?.method === 'string' ? d.method : null,
        entityId: r.entityId,
        user: r.user ? { id: r.user.id, name: r.user.name, email: r.user.email } : null,
        attemptedEmail: r.action === 'LOGIN_FAILED' && typeof d?.email === 'string' ? d.email : null,
        ip: r.ipAddress,
        device: deviceOf(typeof d?.ua === 'string' ? d.ua : null),
      };
    };

    if (csv) {
      const rows = await prisma.auditLog.findMany({ where, select, orderBy: { createdAt: 'desc' }, take: 50000 });
      // l'export è registrato dal proxy come download
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [
        ['Data e ora', 'Utente', 'Email', 'Tipo', 'Attività', 'Percorso', 'IP', 'Dispositivo'].map(esc).join(';'),
        ...rows.map(shape).map((r) =>
          [
            new Date(r.at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' }),
            r.user?.name ?? '',
            r.user?.email ?? r.attemptedEmail ?? '',
            KIND_LABEL[r.kind].label,
            r.text,
            r.path ?? '',
            r.ip ?? '',
            r.device,
          ]
            .map(esc)
            .join(';')
        ),
      ];
      return new NextResponse('﻿' + lines.join('\r\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="registro-attivita-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    const dayAgo = new Date(Date.now() - 86400000);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const [rows, total, users, loginsToday, failed24h, activeToday, lastLogins] = await Promise.all([
      prisma.auditLog.findMany({ where, select, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE, take: PAGE }),
      prisma.auditLog.count({ where }),
      prisma.user.findMany({ select: { id: true, name: true, email: true, lastLoginAt: true, isActive: true }, orderBy: { name: 'asc' } }),
      prisma.auditLog.count({ where: { action: 'LOGIN', createdAt: { gte: todayStart } } }),
      prisma.auditLog.count({ where: { action: 'LOGIN_FAILED', createdAt: { gte: dayAgo } } }),
      prisma.auditLog.groupBy({ by: ['userId'], where: { createdAt: { gte: todayStart }, userId: { not: null } } }),
      // ultima attività di ogni utente
      prisma.auditLog.groupBy({ by: ['userId'], where: { userId: { not: null } }, _max: { createdAt: true } }),
    ]);
    const lastSeen = new Map(lastLogins.map((r) => [r.userId!, r._max.createdAt]));

    return NextResponse.json({
      page,
      pageSize: PAGE,
      total,
      items: rows.map(shape),
      users: users.map((u) => ({ ...u, lastSeenAt: lastSeen.get(u.id) ?? null })),
      summary: { loginsToday, failed24h, activeToday: activeToday.length },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Solo gli amministratori vedono il registro' }, { status: 403 });
    console.error('[audit]', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
