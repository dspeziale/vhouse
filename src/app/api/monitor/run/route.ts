import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { runSourceMonitor } from '@/lib/monitor/engine';

export async function POST(req: Request) {
  try {
    const cronHeader = req.headers.get('x-cron-secret');
    const isCron = Boolean(process.env.CRON_SECRET && cronHeader === process.env.CRON_SECRET);

    let userId: string | null = null;
    if (!isCron) {
      const session = await requireAuth(['ADMIN', 'AGENT']);
      userId = session.userId;
    }

    const report = await runSourceMonitor(isCron ? 'SCHEDULED_CRON' : 'MANUAL');

    await logAudit({
      userId,
      action: isCron ? 'SOURCE_MONITOR_CRON' : 'SOURCE_MONITOR_MANUAL',
      entityType: 'SOURCE_MONITORING_REPORT',
      entityId: report.id,
    });

    return NextResponse.json({ report });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/monitor/run error:', err);
    return NextResponse.json({ error: 'Errore esecuzione monitoraggio' }, { status: 500 });
  }
}
