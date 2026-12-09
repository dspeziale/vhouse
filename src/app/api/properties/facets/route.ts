import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { buildPropertyWhere } from '@/lib/property-filters';
import { loadAdvertiserFlags } from '@/lib/advertisers';

// Flag delle "viste rapide": esclusivi tra loro, si contano a parità degli altri filtri
const VIEW_FLAGS = ['onlyAuctions', 'onlyPreAuctions', 'onlyBareOwnership', 'excludeAuctions', 'priceReduced', 'onlyNew', 'onlyFavorites'] as const;

/** Conteggi per le viste rapide della ricerca (Tutti, Mercato, Aste, Ribassati, Nuovi, Salvati). */
export async function GET(req: Request) {
  try {
    const session = await requireAuth();
    await loadAdvertiserFlags();
    const base = new URL(req.url).searchParams;
    for (const f of VIEW_FLAGS) base.delete(f);

    const countWith = (flag?: (typeof VIEW_FLAGS)[number]) => {
      const p = new URLSearchParams(base);
      if (flag) p.set(flag, 'true');
      return prisma.property.count({ where: buildPropertyWhere(p, session.userId) });
    };
    const [all, auctions, preauctions, bareownership, market, reduced, fresh, favorites] = await Promise.all([
      countWith(),
      countWith('onlyAuctions'),
      countWith('onlyPreAuctions'),
      countWith('onlyBareOwnership'),
      countWith('excludeAuctions'),
      countWith('priceReduced'),
      countWith('onlyNew'),
      countWith('onlyFavorites'),
    ]);
    return NextResponse.json({ all, auctions, preauctions, bareownership, market, reduced, new: fresh, favorites });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('GET /api/properties/facets error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
