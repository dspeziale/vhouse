import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getScouting, portalLinks, startScouting } from '@/lib/scouting';
import type { ChatCriteria } from '@/lib/nl-search';

/** GET ?id= → stato dello scouting su internet (siti visitati, annunci nuovi, risultati quando finito). */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const id = new URL(req.url).searchParams.get('id') || '';
    const job = getScouting(id);
    if (!job) return NextResponse.json({ error: 'Scouting non trovato (forse il server è stato riavviato)' }, { status: 404 });
    return NextResponse.json(job);
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

/** POST { criteria } → avvia a mano uno scouting (anche se in archivio qualcosa c'è). */
export async function POST(req: Request) {
  try {
    const session = await requireAuth();
    const body = (await req.json().catch(() => ({}))) as { criteria?: ChatCriteria };
    if (!body.criteria) return NextResponse.json({ error: 'Criteri mancanti' }, { status: 400 });
    const job = startScouting(body.criteria, session.userId);
    if (!job) return NextResponse.json({ error: 'Nessun sito autorizzato da visitare per questi criteri' }, { status: 400 });
    return NextResponse.json({ id: job.id, sites: job.sites.map((s) => s.url), portals: portalLinks(body.criteria) });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
