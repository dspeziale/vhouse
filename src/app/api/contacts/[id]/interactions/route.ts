import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { nextRecall } from '@/lib/contact-rating';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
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
    // un contatto registrato è attività anche per le trattative di quella persona (niente avviso "trattativa ferma")
    await prisma.deal.updateMany({ where: { contactId: id }, data: { lastActivity: new Date() } });

    // ultimo contatto e prossimo richiamo secondo la classe (A 7 gg, B 30, C 60, D 90)
    const contact = await prisma.contact.findUnique({ where: { id }, select: { rating: true } });
    const now = new Date();
    await prisma.contact.update({
      where: { id },
      data: { lastContactedAt: now, ...(contact?.rating ? { nextActivityAt: nextRecall(contact.rating, now) } : {}) },
    });

    return NextResponse.json({ interaction }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
