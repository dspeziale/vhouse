import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { parsePaging, paginateInMemory } from '@/lib/paging';
import { streetKeyFromText } from '@/lib/street-zones';
import { ROMA_ZONE } from '@/lib/connectors/listing-extract';

const SORTS = ['street', 'sameStreet', 'price', 'publishedAt', 'title'] as const;

/**
 * Immobili di Roma senza quartiere, da assegnare a mano. Per ciascuno la via letta dall'annuncio e quanti
 * altri immobili senza quartiere sono sulla stessa via (assegnandone uno si possono sistemare tutti).
 * Filtri: q (testo), withStreet=1 (solo con via riconosciuta). Restituisce anche l'elenco dei nomi di quartiere.
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const params = new URL(req.url).searchParams;
    const paging = parsePaging(params, SORTS, 'sameStreet');
    const q = params.get('q')?.trim().toLowerCase();

    const [props, zoneValues, locations] = await Promise.all([
      prisma.property.findMany({
        // solo gli immobili ancora sul mercato: i ritirati non servono da assegnare a mano
        where: { comune: 'Roma', status: { notIn: ['ARCHIVED', 'REMOVED'] }, isDemoData: false, OR: [{ quartiere: null }, { quartiere: '' }] },
        select: { id: true, title: true, address: true, price: true, surfaceSqm: true, contractType: true, advertiserType: true, publishedAt: true, images: true, description: true },
      }),
      prisma.property.groupBy({ by: ['quartiere'], where: { quartiere: { not: null } }, _count: { id: true } }),
      prisma.location.findMany({ where: { type: 'QUARTIERE' }, select: { name: true } }),
    ]);

    // la descrizione serve solo a trovare la via: non va nella risposta
    const rows = props.map(({ description, ...p }) => ({ ...p, street: streetKeyFromText(p.address, p.title, description), sameStreet: 0 }));
    const byStreet = new Map<string, number>();
    for (const r of rows) if (r.street) byStreet.set(r.street, (byStreet.get(r.street) || 0) + 1);
    for (const r of rows) r.sameStreet = r.street ? byStreet.get(r.street)! : 0;

    let list = rows;
    if (params.get('withStreet') === '1') list = list.filter((r) => r.street);
    if (q) list = list.filter((r) => `${r.title} ${r.address || ''} ${r.street || ''}`.toLowerCase().includes(q));

    const page = paginateInMemory(list, paging, (r, k) => (k === 'publishedAt' ? r.publishedAt.getTime() : (r[k] as string | number | null)));

    // nomi di quartiere tra cui scegliere: quelli già usati negli immobili, l'elenco delle zone note e l'anagrafica
    const names = new Set<string>([...ROMA_ZONE, ...locations.map((l) => l.name)]);
    for (const z of zoneValues) if (z.quartiere) names.add(z.quartiere);
    const zoneNames = [...names].filter((n) => n.length > 1).sort((a, b) => a.localeCompare(b, 'it'));

    return NextResponse.json({
      ...page,
      counts: { total: rows.length, withStreet: rows.filter((r) => r.street).length, streets: byStreet.size },
      zoneNames,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('/api/properties/unassigned error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
