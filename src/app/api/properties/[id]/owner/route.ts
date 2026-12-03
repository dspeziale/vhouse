import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ensureOwnerContact } from '@/lib/owner-contacts';

type Ctx = { params: Promise<{ id: string }> };

const text = (max: number) => z.string().max(max).optional();
const schema = z.object({
  firstName: text(80),
  lastName: text(80),
  phone: text(40),
  phone2: text(40),
  email: z.union([z.literal(''), z.string().email().max(200)]).optional(),
  linkedin: text(300),
  facebook: text(300),
  instagram: text(300),
});

/**
 * Dati del proprietario dalla scheda immobile: telefono (anche se l'annuncio non ce l'ha), secondo numero,
 * email e profili social. Il contatto viene creato in Clienti se non esiste ancora.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await params;
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi: controlla email e lunghezza dei campi' }, { status: 400 });
    const d = parsed.data;
    const contactId = await ensureOwnerContact(id);
    const clean = (v: string | undefined) => (v === undefined ? undefined : v.trim() || null);
    const owner = await prisma.contact.update({
      where: { id: contactId },
      data: {
        ...(d.firstName !== undefined && d.firstName.trim() ? { firstName: d.firstName.trim() } : {}),
        ...(d.lastName !== undefined ? { lastName: d.lastName.trim() } : {}),
        ...(d.phone !== undefined ? { phone: clean(d.phone) } : {}),
        ...(d.phone2 !== undefined ? { phone2: clean(d.phone2) } : {}),
        ...(d.email !== undefined ? { email: clean(d.email) } : {}),
        ...(d.linkedin !== undefined ? { linkedin: clean(d.linkedin) } : {}),
        ...(d.facebook !== undefined ? { facebook: clean(d.facebook) } : {}),
        ...(d.instagram !== undefined ? { instagram: clean(d.instagram) } : {}),
      },
      select: {
        id: true, firstName: true, lastName: true, phone: true, phone2: true, email: true, linkedin: true, facebook: true, instagram: true,
        rating: true, callStatus: true, motivation: true, lastContactedAt: true, nextActivityAt: true, category: true,
        interactions: { orderBy: { occurredAt: 'desc' }, take: 12, select: { id: true, channel: true, outcome: true, summary: true, phoneNumber: true, occurredAt: true } },
      },
    });
    await logAudit({ userId: session.userId, action: 'UPDATE_PROPERTY_OWNER', entityType: 'CONTACT', entityId: contactId, details: { propertyId: id } });
    return NextResponse.json({ owner });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    if (msg === 'NOT_FOUND') return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });
    console.error('PATCH /api/properties/[id]/owner error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
