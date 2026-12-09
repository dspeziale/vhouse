import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { allDeals, type Deal } from '@/lib/deals';
import { excludedKeys, loadAdvertiserFlags } from '@/lib/advertisers';

const norm = (s: string | null | undefined) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** Affari: immobili sotto il loro valore, con il perché. Filtri: tipo, sconto minimo, budget, zona, giudizio, ordinamento. */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const sp = new URL(req.url).searchParams;
    const { deals, computedAt } = await allDeals(sp.get('refresh') === 'true');

    const kind = sp.get('kind') || 'tutti';
    const minDiscount = Number(sp.get('minDiscount') || 0);
    const maxPrice = Number(sp.get('maxPrice') || 0);
    const q = norm(sp.get('q'));
    const verdict = sp.get('verdict') || '';
    const hideBait = sp.get('hideBait') === 'true';
    const sort = sp.get('sort') || 'score';
    // inserzionisti esclusi dalla pagina Inserzionisti
    await loadAdvertiserFlags();
    const excluded = sp.get('withExcluded') === 'true' ? new Set<string>() : excludedKeys();

    const base = deals.filter(
      (d) =>
        (!minDiscount || d.discountPct <= -minDiscount) &&
        (!maxPrice || d.price <= maxPrice) &&
        (!q || norm(`${d.quartiere || ''} ${d.comune} ${d.title}`).includes(q)) &&
        (!verdict || d.verdict === verdict) &&
        (!hideBait || d.bait?.level !== 'ALTO') &&
        !(d.advertiser && excluded.has(d.advertiser.key))
    );
    const byKind: Record<string, (d: Deal) => boolean> = {
      tutti: () => true,
      mercato: (d) => d.kind === 'MERCATO',
      aste: (d) => d.kind === 'ASTA' || d.kind === 'PREASTA',
      privati: (d) => d.isPrivate,
      ribassati: (d) => d.priceDropPct !== null && d.priceDropPct <= -5,
      nuovi: (d) => Date.now() - new Date(d.createdAt).getTime() < 7 * 86400000,
    };
    const counts = Object.fromEntries(Object.entries(byKind).map(([k, f]) => [k, base.filter(f).length]));
    const list = base.filter(byKind[kind] || byKind.tutti);
    const sorters: Record<string, (a: Deal, b: Deal) => number> = {
      score: (a, b) => b.score - a.score,
      discount: (a, b) => a.discountPct - b.discountPct,
      saving: (a, b) => (b.saving || 0) - (a.saving || 0),
      new: (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt),
      price: (a, b) => a.price - b.price,
    };
    list.sort(sorters[sort] || sorters.score);
    const verdicts = {
      AFFARE: base.filter((d) => d.verdict === 'AFFARE').length,
      BUON_PREZZO: base.filter((d) => d.verdict === 'BUON_PREZZO').length,
      DA_VERIFICARE: base.filter((d) => d.verdict === 'DA_VERIFICARE').length,
    };
    // possibili specchietti per le allodole tra gli affari (prima del filtro che li nasconde)
    const bait = { ALTO: deals.filter((d) => d.bait?.level === 'ALTO').length, MEDIO: deals.filter((d) => d.bait?.level === 'MEDIO').length };
    return NextResponse.json({ items: list.slice(0, 150), total: list.length, counts, verdicts, bait, computedAt });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('GET /api/affari error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
