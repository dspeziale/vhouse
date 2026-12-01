import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { loadZoneSummary } from '@/lib/market';
import { paginateInMemory, parsePaging } from '@/lib/paging';

const SORTS = ['name', 'municipio', 'activeCount', 'avgAskingSqm', 'omiMaxSqm'] as const;

/** Zone a confronto (analisi di mercato), con ricerca, ordinamento e paginazione lato server. */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const params = new URL(req.url).searchParams;
    const p = parsePaging(params, SORTS, 'activeCount');
    const q = params.get('q')?.trim().toLowerCase();
    const all = (await loadZoneSummary(params)).filter(
      (z) => !q || z.name.toLowerCase().includes(q) || (z.municipio || '').toLowerCase().includes(q)
    );
    const { rows, total } = paginateInMemory(all, p, (z, k) => z[k]);
    // scala comune per le barre OMI di tutte le pagine
    const scaleMax = Math.max(1, ...all.map((z) => Math.max(z.avgAskingSqm || 0, z.omiMaxSqm || 0)));
    return NextResponse.json({ rows, total, scaleMax });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
