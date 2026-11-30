import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth();
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    const latestAnalysis = await prisma.aiAnalysis.findFirst({
      where: { propertyId: id },
      orderBy: { analyzedAt: 'desc' },
    });

    const opportunity = await prisma.opportunity.upsert({
      where: { propertyId_userId: { propertyId: id, userId: session.userId } },
      update: {
        ...(body.status ? { status: body.status } : {}),
        ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
      },
      create: {
        propertyId: id,
        userId: session.userId,
        score: latestAnalysis?.opportunityScore ?? 60,
        status: body.status || 'NEW',
        notes: body.notes || null,
      },
    });

    return NextResponse.json({ opportunity });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('Opportunity error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
