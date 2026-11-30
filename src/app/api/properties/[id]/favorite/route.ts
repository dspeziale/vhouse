import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth();
    const { id } = await context.params;

    const existing = await prisma.favorite.findUnique({
      where: { userId_propertyId: { userId: session.userId, propertyId: id } },
    });

    if (existing) {
      await prisma.favorite.delete({ where: { id: existing.id } });
      return NextResponse.json({ isFavorite: false });
    } else {
      await prisma.favorite.create({
        data: { userId: session.userId, propertyId: id },
      });
      return NextResponse.json({ isFavorite: true });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
