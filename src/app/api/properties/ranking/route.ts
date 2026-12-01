import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

/** Classifica per Opportunity Score degli immobili attivi (solo gli id): per le frecce della scheda senza una ricerca. */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const contract = new URL(req.url).searchParams.get('contract');
    const rows = await prisma.property.findMany({
      where: {
        status: { notIn: ['ARCHIVED', 'REMOVED'] },
        isDemoData: false,
        ...(contract === 'AFFITTO' || contract === 'VENDITA' ? { contractType: contract } : {}),
      },
      orderBy: [{ latestScore: { sort: 'desc', nulls: 'last' } }, { publishedAt: 'desc' }],
      select: { id: true },
      take: 10000,
    });
    return NextResponse.json({ ids: rows.map((r) => r.id) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
