import { NextResponse } from 'next/server';
import { SELLER_TYPES } from '@/lib/seller-type';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { isRating, nextRecall } from '@/lib/contact-rating';
import { sanitizeCustomFields } from '@/lib/custom-fields';
import type { Prisma } from '@prisma/client';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await context.params;

    const contact = await prisma.contact.findUnique({
      where: { id },
      include: {
        buyerProfile: {
          include: {
            proposals: {
              include: { property: true },
              orderBy: { proposedAt: 'desc' },
            },
          },
        },
        sellerProfile: true,
        ownedProperties: {
          select: { id: true, title: true, price: true, surfaceSqm: true, quartiere: true, comune: true, contractType: true, status: true, images: true, latestScore: true },
          take: 20,
        },
        interactions: {
          include: { user: { select: { name: true } } },
          orderBy: { occurredAt: 'desc' },
        },
        appointments: { orderBy: { startsAt: 'desc' } },
        deals: { include: { stage: true, property: true } },
        tasks: { orderBy: { dueDate: 'asc' } },
      },
    });

    if (!contact) {
      return NextResponse.json({ error: 'Contatto non trovato' }, { status: 404 });
    }

    return NextResponse.json({ contact });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await context.params;
    const body = await req.json();

    // Support proposing a property to a buyer
    if (body.proposePropertyId) {
      const contact = await prisma.contact.findUnique({
        where: { id },
        include: { buyerProfile: true },
      });
      if (!contact?.buyerProfile) {
        return NextResponse.json({ error: 'Profilo acquirente non presente' }, { status: 400 });
      }
      const proposal = await prisma.buyerPropertyProposal.upsert({
        where: {
          buyerId_propertyId: {
            buyerId: contact.buyerProfile.id,
            propertyId: body.proposePropertyId,
          },
        },
        update: { notes: body.proposalNotes || undefined },
        create: {
          buyerId: contact.buyerProfile.id,
          propertyId: body.proposePropertyId,
          notes: body.proposalNotes || null,
        },
      });
      return NextResponse.json({ proposal });
    }

    const updated = await prisma.contact.update({
      where: { id },
      data: {
        ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
        ...(typeof body.commercialStatus === 'string' ? { commercialStatus: body.commercialStatus } : {}),
        ...(typeof body.phone === 'string' ? { phone: body.phone.trim() || null } : {}),
        ...(typeof body.phone2 === 'string' ? { phone2: body.phone2.trim() || null } : {}),
        ...(typeof body.firstName === 'string' && body.firstName.trim() ? { firstName: body.firstName.trim().slice(0, 80) } : {}),
        ...(typeof body.lastName === 'string' ? { lastName: body.lastName.trim().slice(0, 80) } : {}),
        ...(typeof body.linkedin === 'string' ? { linkedin: body.linkedin.trim().slice(0, 300) || null } : {}),
        ...(typeof body.facebook === 'string' ? { facebook: body.facebook.trim().slice(0, 300) || null } : {}),
        ...(typeof body.instagram === 'string' ? { instagram: body.instagram.trim().slice(0, 300) || null } : {}),
        // tipo di venditore scelto a mano ("" = torna al calcolo automatico)
        ...(typeof body.sellerType === 'string'
          ? (SELLER_TYPES as readonly string[]).includes(body.sellerType)
            ? { sellerType: body.sellerType, sellerTypeManual: true }
            : { sellerTypeManual: false }
          : {}),
        ...(typeof body.contractIntent === 'string' ? { contractIntent: ['VENDITA', 'LOCAZIONE'].includes(body.contractIntent) ? body.contractIntent : null } : {}),
        ...(body.customFields !== undefined ? { customFields: (sanitizeCustomFields(body.customFields) ?? []) as unknown as Prisma.InputJsonValue } : {}),
        ...(typeof body.email === 'string' ? { email: body.email } : {}),
        ...(typeof body.address === 'string' ? { address: body.address } : {}),
        ...(typeof body.zoneOfInterest === 'string' ? { zoneOfInterest: body.zoneOfInterest } : {}),
        // nuova classe: il prossimo richiamo riparte dall'ultimo contatto (o da oggi)
        ...(body.rating !== undefined
          ? {
              rating: isRating(body.rating) ? body.rating.toUpperCase() : null,
              nextActivityAt: isRating(body.rating) ? nextRecall(body.rating, (await prisma.contact.findUnique({ where: { id }, select: { lastContactedAt: true } }))?.lastContactedAt ?? new Date()) : null,
            }
          : {}),
        ...(body.nextActivityAt !== undefined ? { nextActivityAt: body.nextActivityAt ? new Date(body.nextActivityAt) : null } : {}),
      },
    });

    await logAudit({
      userId: session.userId,
      action: 'UPDATE_CONTACT',
      entityType: 'CONTACT',
      entityId: id,
    });

    return NextResponse.json({ contact: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await context.params;
    await prisma.contact.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      action: 'GDPR_DELETE_CONTACT',
      entityType: 'CONTACT',
      entityId: id,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
