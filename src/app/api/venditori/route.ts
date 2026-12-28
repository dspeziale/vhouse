import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { lastUnreliableCount, mandateGroups, type MandateGroup } from '@/lib/mandate';
import { refreshSellerTypes } from '@/lib/seller-type';

export const maxDuration = 120;

const SEGMENTS = ['PRIVATO', 'ESCLUSIVA', 'SEMI_ESCLUSIVA'] as const;
const PAGE = 30;

/**
 * Venditori sul mercato (immobili in pubblicità: privati, competitor in esclusiva o in semi-esclusiva)
 * e venditori del CRM per tipo (contatti passati, clienti passati…).
 * ?contract=VENDITA|AFFITTO  ?segment=PRIVATO|ESCLUSIVA|SEMI_ESCLUSIVA  ?zone=testo  ?alsoPrivate=1  ?page=1
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const sp = new URL(req.url).searchParams;
    const contract = sp.get('contract') === 'AFFITTO' ? 'AFFITTO' : sp.get('contract') === 'VENDITA' ? 'VENDITA' : undefined;
    const segment = (SEGMENTS as readonly string[]).includes(sp.get('segment') || '') ? (sp.get('segment') as MandateGroup['mandate']) : 'SEMI_ESCLUSIVA';
    const zone = (sp.get('zone') || '').trim().toLowerCase();
    const alsoPrivate = sp.get('alsoPrivate') === '1';
    const page = Math.max(1, Number(sp.get('page')) || 1);

    const all = await mandateGroups({ contract });
    const inZone = zone
      ? all.filter((g) => g.properties.some((p) => (p.quartiere || '').toLowerCase().includes(zone) || (p.omiZone || '').toLowerCase() === zone))
      : all;
    const counts = {
      PRIVATO: inZone.filter((g) => g.mandate === 'PRIVATO').length,
      ESCLUSIVA: inZone.filter((g) => g.mandate === 'ESCLUSIVA').length,
      SEMI_ESCLUSIVA: inZone.filter((g) => g.mandate === 'SEMI_ESCLUSIVA').length,
      alsoPrivate: inZone.filter((g) => g.alsoPrivate).length,
      twins: inZone.filter((g) => g.properties.length > 1).length,
      unreliable: zone ? 0 : lastUnreliableCount(),
    };
    const list = inZone
      .filter((g) => g.mandate === segment && (!alsoPrivate || g.alsoPrivate))
      .sort((a, b) => b.agencies.length - a.agencies.length || b.properties.length - a.properties.length || b.properties[0].publishedAt.localeCompare(a.properties[0].publishedAt));

    // tipi dei venditori del CRM (ricalcolo al massimo ogni 30 minuti, in background)
    void refreshSellerTypes().catch((e) => console.error('[venditori] tipi', e));
    const byType = await prisma.contact.groupBy({
      by: ['sellerType'],
      where: { category: { in: ['PROPRIETARIO', 'POTENZIALE_VENDITORE'] } },
      _count: { id: true },
    });

    return NextResponse.json({
      counts,
      contacts: Object.fromEntries(byType.map((t) => [t.sellerType || 'NON_CLASSIFICATO', t._count.id])),
      total: list.length,
      page,
      pageSize: PAGE,
      groups: list.slice((page - 1) * PAGE, page * PAGE),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('GET /api/venditori error:', err);
    return NextResponse.json({ error: 'Errore nel calcolo dei venditori' }, { status: 500 });
  }
}
