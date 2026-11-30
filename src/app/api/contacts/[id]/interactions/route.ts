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
    const { channel, summary, outcome } = await req.json();

    if (!summary || !channel) {
      return NextResponse.json({ error: 'Canale e riepilogo obbligatori' }, { status: 400 });
    }

    const interaction = await prisma.contactInteraction.create({
      data: {
        contactId: id,
        userId: session.userId,
        channel,
        summary,
        outcome: outcome || null,
      },
      include: { user: { select: { name: true } } },
    });

    return NextResponse.json({ interaction }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
