import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { isRefreshRunning } from '@/lib/refresh/engine';

export const dynamic = 'force-dynamic';

/** Stato leggero del caricamento annunci in background (indicatore nel piè di pagina). */
export async function GET() {
  try {
    await requireAuth();
    if (!isRefreshRunning()) return NextResponse.json({ running: false });
    const run = await prisma.refreshRun.findFirst({ where: { status: 'RUNNING' }, orderBy: { startedAt: 'desc' }, select: { trigger: true, progress: true, startedAt: true } });
    return NextResponse.json({ running: true, trigger: run?.trigger ?? null, progress: run?.progress ?? null, startedAt: run?.startedAt ?? null });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}
