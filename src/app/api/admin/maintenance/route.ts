import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { analyzePropertyOpportunity } from '@/lib/ai/opportunity';
import { matchNewProperties } from '@/lib/matching';

export const maxDuration = 600;

/**
 * Manutenzione dati (solo ADMIN), eseguita in background:
 * - collega zona/comune (Location) e municipio agli immobili che ne sono privi
 * - aggiorna i giorni online
 * - ricalcola l'Opportunity Score (e latestScore)
 * - opzionale: abbinamento a profili acquirente e ricerche salvate
 */
interface MaintenanceJob {
  status: 'RUNNING' | 'DONE' | 'FAILED';
  startedAt: string;
  finishedAt?: string;
  progress: string;
  result?: Record<string, number>;
  error?: string;
}
const state = globalThis as unknown as { __maintenanceJob?: MaintenanceJob | null };

async function runMaintenance(match: boolean, job: MaintenanceJob) {
  const result: Record<string, number> = { linked: 0, reanalyzed: 0, failed: 0 };

  // 1. Location e municipio
  const locations = await prisma.location.findMany({ select: { id: true, name: true, type: true, municipio: true } });
  const byName = new Map(locations.map((l) => [l.name.toLowerCase(), l]));
  const unlinked = await prisma.property.findMany({
    where: { locationId: null },
    select: { id: true, quartiere: true, comune: true, municipio: true },
  });
  for (const p of unlinked) {
    const loc =
      (p.quartiere && byName.get(p.quartiere.toLowerCase())) ||
      (p.comune && [...locations].find((l) => l.type === 'COMUNE' && l.name.toLowerCase() === p.comune.toLowerCase()));
    if (!loc) continue;
    await prisma.property.update({
      where: { id: p.id },
      data: { locationId: loc.id, ...(p.municipio ? {} : { municipio: loc.municipio }) },
    });
    result.linked++;
  }
  job.progress = `zone collegate: ${result.linked}`;

  // 2. Giorni online
  const updated = await prisma.$executeRaw`
    UPDATE properties
    SET days_on_market = GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - published_at)) / 86400))::int
    WHERE status <> 'ARCHIVED'`;
  result.daysUpdated = Number(updated);

  // 3. Score
  const all = await prisma.property.findMany({
    where: { status: { not: 'ARCHIVED' } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const [i, p] of all.entries()) {
    try {
      await analyzePropertyOpportunity(p.id);
      result.reanalyzed++;
    } catch {
      result.failed++;
    }
    if (i % 25 === 0) job.progress = `score ricalcolati: ${i + 1}/${all.length}`;
  }

  // 4. Abbinamenti
  if (match) {
    job.progress = 'abbinamenti in corso';
    const ids = (await prisma.property.findMany({ where: { status: { not: 'ARCHIVED' }, isDemoData: false }, select: { id: true } })).map(
      (p) => p.id
    );
    const m = await matchNewProperties(ids);
    Object.assign(result, m);
  }
  return result;
}

export async function GET() {
  try {
    await requireAuth(['ADMIN']);
    return NextResponse.json({ job: state.__maintenanceJob ?? null });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN']);
    const { match } = await req.json().catch(() => ({ match: false }));
    if (state.__maintenanceJob?.status === 'RUNNING') {
      return NextResponse.json({ error: 'Manutenzione già in corso', job: state.__maintenanceJob }, { status: 409 });
    }
    const job: MaintenanceJob = { status: 'RUNNING', startedAt: new Date().toISOString(), progress: 'avvio' };
    state.__maintenanceJob = job;
    void runMaintenance(Boolean(match), job)
      .then(async (result) => {
        job.status = 'DONE';
        job.result = result;
        await logAudit({ userId: session.userId, action: 'DATA_MAINTENANCE', entityType: 'PROPERTY', details: result });
      })
      .catch((err) => {
        console.error('[maintenance] error:', err);
        job.status = 'FAILED';
        job.error = err instanceof Error ? err.message : String(err);
      })
      .finally(() => {
        job.finishedAt = new Date().toISOString();
      });
    return NextResponse.json({ started: true, job }, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Solo ADMIN' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
