import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await context.params;
    const body = await req.json();

    const updated = await prisma.deal.update({
      where: { id },
      data: {
        ...(body.stageId ? { stageId: body.stageId } : {}),
        ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
        lastActivity: new Date(),
      },
      include: { stage: true, contact: true },
    });

    return NextResponse.json({ deal: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
