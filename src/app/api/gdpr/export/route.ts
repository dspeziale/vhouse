import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

export async function GET() {
  try {
    const session = await requireAuth();
    const [user, contacts, deals, appointments, savedSearches, auditLogs] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true, email: true, name: true, role: true, createdAt: true },
      }),
      // solo i contatti legati a trattative o appuntamenti di chi chiede l'esportazione, non tutta la rubrica
      prisma.contact.findMany({
        where: { OR: [{ deals: { some: { userId: session.userId } } }, { appointments: { some: { userId: session.userId } } }, { interactions: { some: { userId: session.userId } } }] },
        include: {
          interactions: { where: { userId: session.userId } },
          buyerProfile: true,
          sellerProfile: true,
        },
      }),
      prisma.deal.findMany({ where: { userId: session.userId } }),
      prisma.appointment.findMany({ where: { userId: session.userId } }),
      prisma.savedSearch.findMany({ where: { userId: session.userId } }),
      prisma.auditLog.findMany({
        where: { userId: session.userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    await logAudit({
      userId: session.userId,
      action: 'GDPR_EXPORT',
      entityType: 'USER',
      entityId: session.userId,
    });

    return NextResponse.json({
      exportedAt: new Date().toISOString(),
      gdprNotice: 'Esportazione dati ai sensi del Regolamento UE 2016/679 (GDPR).',
      user,
      contacts,
      deals,
      appointments,
      savedSearches,
      auditLogs,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore esportazione GDPR' }, { status: 500 });
  }
}
