import { prisma } from './prisma';
import type { Prisma } from '@prisma/client';

export async function logAudit(params: {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}) {
  try {
    // IP e dispositivo della richiesta in corso (fuori da una richiesta, es. refresh notturno, restano vuoti)
    let ip = params.ipAddress ?? null;
    let ua: string | null = null;
    try {
      const { headers } = await import('next/headers');
      const h = await headers();
      ip ??= (h.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 64) || h.get('x-real-ip') || null;
      ua = (h.get('user-agent') || '').slice(0, 300) || null;
    } catch {
      // nessuna richiesta
    }
    const details =
      ua && (params.details === undefined || (typeof params.details === 'object' && params.details !== null && !Array.isArray(params.details)))
        ? ({ ...((params.details as Record<string, unknown>) ?? {}), ua } as Prisma.InputJsonValue)
        : params.details;
    await prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        details: details ?? undefined,
        ipAddress: ip,
      },
    });
  } catch (err) {
    console.error('Audit log error:', err);
  }
}
