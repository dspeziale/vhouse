import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { getRefreshConfig, isRefreshRunning, startPropertyRefresh } from '@/lib/refresh/engine';
import { getRefreshSchedule } from '@/lib/refresh/scheduler';
import { parsePaging } from '@/lib/paging';

const SORTS = ['startedAt', 'trigger', 'status'] as const;

/** Stato dell'aggiornamento periodico degli immobili (GET) e avvio manuale (POST, solo ADMIN). */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const p = parsePaging(new URL(req.url).searchParams, SORTS, 'startedAt');
    const config = getRefreshConfig();
    const { next } = getRefreshSchedule();
    const [runs, total] = await Promise.all([
      prisma.refreshRun.findMany({ orderBy: [{ [p.sort]: p.dir }, { startedAt: 'desc' }], skip: p.skip, take: p.pageSize }),
      prisma.refreshRun.count(),
    ]);
    return NextResponse.json({
      config: {
        ...config,
        seeds: config.seeds.map((s) => new URL(s).hostname.replace(/^www\./, '')),
        landSeeds: config.landSeeds.map((s) => new URL(s).hostname.replace(/^www\./, '')),
      },
      nextRunAt: config.enabled ? next : null,
      running: isRefreshRunning(),
      runs,
      total,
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
