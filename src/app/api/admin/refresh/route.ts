import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { getRefreshConfig, isRefreshRunning, startPropertyRefresh } from '@/lib/refresh/engine';
import { getRefreshSchedule } from '@/lib/refresh/scheduler';

/** Stato dell'aggiornamento periodico degli immobili (GET) e avvio manuale (POST, solo ADMIN). */
export async function GET() {
  try {
    await requireAuth();
    const config = getRefreshConfig();
    const { next } = getRefreshSchedule();
    const runs = await prisma.refreshRun.findMany({ orderBy: { startedAt: 'desc' }, take: 10 });
    return NextResponse.json({
      config: { ...config, seeds: config.seeds.map((s) => new URL(s).hostname.replace(/^www\./, '')) },
      nextRunAt: config.enabled ? next : null,
      running: isRefreshRunning(),
      runs,
    });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}

export async function POST() {
  try {
    const session = await requireAuth(['ADMIN']);
    const res = await startPropertyRefresh('MANUAL', session.userId);
    if (!res.started) return NextResponse.json({ error: res.reason }, { status: 409 });
    return NextResponse.json(res, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/admin/refresh error:', err);
    return NextResponse.json({ error: 'Errore avvio aggiornamento' }, { status: 500 });
  }
}
