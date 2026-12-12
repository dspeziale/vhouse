import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { describe, interpret, searchByCriteria, type ChatCriteria } from '@/lib/nl-search';
import { portalLinks, startScouting } from '@/lib/scouting';

/**
 * Ricerca a parole. POST { text, previous? } → criteri capiti, riassunto e immobili trovati.
 * `previous` sono i criteri del messaggio precedente: il nuovo messaggio li affina.
 */
export async function POST(req: Request) {
  try {
    const session = await requireAuth();
    const body = (await req.json().catch(() => ({}))) as { text?: string; previous?: ChatCriteria | null; contract?: string; advertiser?: string; withPhone?: boolean };
    const text = String(body.text || '').slice(0, 500).trim();
    if (!text) return NextResponse.json({ error: 'Scrivi cosa cerchi' }, { status: 400 });
    // pulsante Vendite / Locazioni / Tutti della pagina di ricerca, se la frase non dice il contratto
    const defaultContract = body.contract === 'AFFITTO' || body.contract === 'VENDITA' || body.contract === 'ALL' ? body.contract : null;
    const { criteria, understood, leftover } = await interpret(text, body.previous ?? null, defaultContract);
    const summary = describe(criteria);
    const empty = !criteria.maxBudget && !criteria.minBudget && !criteria.propertyTypes.length && !criteria.zones.length && !criteria.places?.length && !criteria.areas.length && !criteria.streets.length && !criteria.mustHave.length && !criteria.minRooms && !criteria.minSqm && !criteria.maxSqm;
    if (empty)
      return NextResponse.json({
        criteria,
        summary: '',
        understood,
        leftover,
        total: 0,
        items: [],
        relaxed: false,
        hint: 'Non ho capito cosa cerchi. Prova con tipologia, zona e prezzo, per esempio: "trilocale a Monteverde sotto 350k con balcone".',
      });
    const advertiser = body.advertiser === 'AGENZIA' || body.advertiser === 'PRIVATO' ? body.advertiser : null;
    const res = await searchByCriteria(criteria, 100, { advertiser, withPhone: body.withPhone === true });
    // niente in archivio: parte subito lo scouting sui siti autorizzati
    let scouting = null;
    if (!res.total) {
      const job = startScouting(criteria, session.userId);
      if (job) scouting = { id: job.id, sites: job.sites.map((s) => s.url), sameCriteria: job.summary === summary };
    }
    return NextResponse.json({ criteria, summary, understood, leftover, ...res, scouting, portals: res.total ? undefined : portalLinks(criteria) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('[cerca]', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
