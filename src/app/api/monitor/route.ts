import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ensureMonitorCatalogSeeded, getNextMondayNineRome } from '@/lib/monitor/engine';

export async function GET() {
  try {
    await requireAuth();
    await ensureMonitorCatalogSeeded();

    const [sources, reports] = await Promise.all([
      prisma.dataSource.findMany({
        include: {
          license: true,
          integrationStatus: true,
          history: { orderBy: { checkedAt: 'desc' }, take: 3 },
        },
        orderBy: [{ state: 'asc' }, { name: 'asc' }],
      }),
      prisma.sourceMonitoringReport.findMany({
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    const stats = {
      totalSources: sources.length,
      activeOrIntegrated: sources.filter((s) => s.state === 'ATTIVA' || s.state === 'INTEGRATA').length,
      newSources: sources.filter((s) => s.isNew).length,
      changedSources: sources.filter((s) => s.hasRecentChanges).length,
      paidSources: sources.filter((s) => s.state === 'A_PAGAMENTO').length,
      toVerifySources: sources.filter(
        (s) => s.state === 'DA_VERIFICARE' || s.state === 'NON_DISPONIBILE'
      ).length,
      lastCheckedAt: reports[0]?.createdAt ?? null,
      nextRunAt: getNextMondayNineRome(),
    };

    return NextResponse.json({ stats, sources, reports });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('GET /api/monitor error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await requireAuth(['ADMIN']);
    const { id, isApprovedByAdmin, state } = await req.json();

    if (!id) return NextResponse.json({ error: 'ID mancante' }, { status: 400 });

    const updated = await prisma.dataSource.update({
      where: { id },
      data: {
        ...(typeof isApprovedByAdmin === 'boolean' ? { isApprovedByAdmin } : {}),
        ...(state ? { state } : {}),
      },
    });

    await logAudit({
      userId: session.userId,
      action: 'MONITOR_SOURCE_APPROVAL',
      entityType: 'DATA_SOURCE',
      entityId: id,
      details: { isApprovedByAdmin: updated.isApprovedByAdmin, state: updated.state },
    });

    return NextResponse.json({ source: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Solo Admin può approvare fonti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore aggiornamento fonte' }, { status: 500 });
  }
}
