import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { describe, interpret, searchByCriteria, type ChatCriteria } from '@/lib/nl-search';

/**
 * Ricerca a parole. POST { text, previous? } → criteri capiti, riassunto e immobili trovati.
 * `previous` sono i criteri del messaggio precedente: il nuovo messaggio li affina.
 */
export async function POST(req: Request) {
  try {
    await requireAuth();
    const body = (await req.json().catch(() => ({}))) as { text?: string; previous?: ChatCriteria | null };
    const text = String(body.text || '').slice(0, 500).trim();
    if (!text) return NextResponse.json({ error: 'Scrivi cosa cerchi' }, { status: 400 });
    const { criteria, understood, leftover } = await interpret(text, body.previous ?? null);
    const summary = describe(criteria);
    const empty = !criteria.maxBudget && !criteria.minBudget && !criteria.propertyTypes.length && !criteria.zones.length && !criteria.areas.length && !criteria.streets.length && !criteria.mustHave.length && !criteria.minRooms && !criteria.minSqm && !criteria.maxSqm;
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
    const res = await searchByCriteria(criteria, 100);
    return NextResponse.json({ criteria, summary, understood, leftover, ...res });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('[cerca]', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
