import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { ROMA_ZONE } from '@/lib/connectors/listing-extract';

/** Nomi di quartiere di Roma tra cui scegliere (elenco noto + anagrafica + quelli già usati negli immobili). */
export async function GET() {
  try {
    await requireAuth();
    const [used, locations] = await Promise.all([
      prisma.property.groupBy({ by: ['quartiere'], where: { quartiere: { not: null }, comune: 'Roma' }, _count: { id: true } }),
      prisma.location.findMany({ where: { type: 'QUARTIERE' }, select: { name: true } }),
    ]);
    const names = new Set<string>([...ROMA_ZONE, ...locations.map((l) => l.name)]);
    for (const u of used) if (u.quartiere) names.add(u.quartiere);
    return NextResponse.json({ names: [...names].filter((n) => n.length > 1).sort((a, b) => a.localeCompare(b, 'it')) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
