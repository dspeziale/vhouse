import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { nextRecall } from '@/lib/contact-rating';
import { CALL_OUTCOMES, MOTIVATIONS, ensureOwnerContact, type CallOutcome } from '@/lib/owner-contacts';

type Ctx = { params: Promise<{ id: string }> };

const schema = z.object({
  /** esito della chiamata; senza esito si aggiornano solo classe o motivazione */
  outcome: z.enum(Object.keys(CALL_OUTCOMES) as [CallOutcome, ...CallOutcome[]]).optional(),
  phone: z.string().max(40).optional(),
  note: z.string().max(2000).optional(),
  rating: z.enum(['A', 'B', 'C', 'D']).nullable().optional(),
  motivation: z.enum(Object.keys(MOTIVATIONS) as [keyof typeof MOTIVATIONS, ...(keyof typeof MOTIVATIONS)[]]).nullable().optional(),
  /** data del prossimo richiamo scelta a mano (ISO) */
  nextAt: z.string().datetime().nullable().optional(),
});

/**
 * Registra una chiamata al proprietario dell'immobile (tel 1, tel 2…) e aggiorna lo stato del contatto:
 * esito, data, classe A–D, motivazione e prossimo richiamo. Il contatto viene creato al primo uso.
 */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await params;
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi', details: parsed.error.flatten() }, { status: 400 });
    const d = parsed.data;

    const contactId = await ensureOwnerContact(id);
    const contact = await prisma.contact.findUnique({ where: { id: contactId }, select: { rating: true } });
    const rating = d.rating !== undefined ? d.rating : contact?.rating ?? null;
    const now = new Date();

    if (d.outcome) {
      const meta = CALL_OUTCOMES[d.outcome];
      await prisma.contactInteraction.create({
        data: {
          contactId,
          userId: session.userId,
          channel: 'TELEFONO',
          outcome: d.outcome,
          phoneNumber: d.phone || null,
          propertyId: id,
          summary: d.note?.trim() || meta.label,
        },
      });
    }

    // prossimo richiamo: data scelta, altrimenti domani se non ha risposto, altrimenti dalla classe
    let nextActivityAt: Date | null | undefined;
    if (d.nextAt !== undefined) nextActivityAt = d.nextAt ? new Date(d.nextAt) : null;
    else if (d.outcome === 'NON_RISPONDE') {
      nextActivityAt = new Date(now);
      nextActivityAt.setDate(nextActivityAt.getDate() + 1);
      nextActivityAt.setHours(10, 0, 0, 0);
    } else if (d.outcome === 'NON_INTERESSATO' || d.outcome === 'NUMERO_ERRATO') nextActivityAt = rating ? nextRecall(rating, now) : null;
    else if (d.outcome || d.rating !== undefined) nextActivityAt = nextRecall(rating, now);

    const updated = await prisma.contact.update({
      where: { id: contactId },
      data: {
        ...(d.outcome ? { callStatus: d.outcome, lastContactedAt: now } : {}),
        ...(d.rating !== undefined ? { rating: d.rating } : {}),
        ...(d.motivation !== undefined ? { motivation: d.motivation } : {}),
        ...(nextActivityAt !== undefined ? { nextActivityAt } : {}),
      },
      select: {
        id: true, firstName: true, lastName: true, phone: true, phone2: true, email: true, linkedin: true, facebook: true, instagram: true, rating: true, callStatus: true, motivation: true, lastContactedAt: true, nextActivityAt: true, category: true,
        interactions: { orderBy: { occurredAt: 'desc' }, take: 12, select: { id: true, channel: true, outcome: true, summary: true, phoneNumber: true, occurredAt: true } },
      },
    });
    return NextResponse.json({ owner: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    if (msg === 'NOT_FOUND') return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });
    console.error('POST /api/properties/[id]/calls error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
