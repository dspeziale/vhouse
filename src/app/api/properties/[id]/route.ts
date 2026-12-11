import type { Prisma } from '@prisma/client';
import { sanitizeCustomFields } from '@/lib/custom-fields';
import { setPropertyZone } from '@/lib/street-zones';
import { valueProperty, valueRental } from '@/lib/valuation';
import { assessBait, baitContextFor } from '@/lib/bait';
import { zoneLiquidity } from '@/lib/liquidity';
import { strPotential } from '@/lib/str-potential';
import { rentReference } from '@/lib/rent-reference';
import { getOmiZone } from '@/lib/omi-zones';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth();
    const { id } = await context.params;

    const property = await prisma.property.findUnique({
      where: { id },
      include: {
        features: true,
        location: true,
        listings: {
          include: { source: { select: { name: true, code: true, type: true } } },
        },
        priceHistory: { orderBy: { recordedAt: 'desc' } },
        aiAnalyses: { orderBy: { analyzedAt: 'desc' }, take: 1 },
        favorites: { where: { userId: session.userId }, select: { id: true } },
        opportunities: { where: { userId: session.userId } },
        ownerContact: {
          select: {
            id: true, firstName: true, lastName: true, phone: true, phone2: true, email: true, linkedin: true, facebook: true, instagram: true, rating: true, callStatus: true, motivation: true,
            lastContactedAt: true, nextActivityAt: true, category: true,
            interactions: { orderBy: { occurredAt: 'desc' }, take: 12, select: { id: true, channel: true, outcome: true, summary: true, phoneNumber: true, occurredAt: true } },
          },
        },
      },
    });

    if (!property) {
      return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });
    }

    const comparables = await prisma.property.findMany({
      where: {
        id: { not: property.id },
        comune: property.comune,
        ...(property.quartiere ? { quartiere: property.quartiere } : {}),
        status: { in: ['ACTIVE', 'PRICE_REDUCED'] },
        propertyType: property.propertyType,
      },
      include: {
        aiAnalyses: { orderBy: { analyzedAt: 'desc' }, take: 1 },
      },
      // stessa tipologia e zona, prima i migliori per score
      orderBy: { latestScore: { sort: 'desc', nulls: 'last' } },
      take: 6,
    });

    // vendita: valore in euro; affitto: canone al mese (OMI di locazione, affitti conclusi, annunci in affitto)
    const valuation = await (property.contractType === 'AFFITTO' ? valueRental(property) : valueProperty(property)).catch(() => null);
    // rischio "specchietto per le allodole" (solo vendite: sconto dalla quotazione OMI, altrimenti dagli annunci della zona)
    const bait =
      property.contractType === 'VENDITA'
        ? await baitContextFor(property)
            .then((ctx) => assessBait(property, ctx, valuation?.omi?.dealPct ?? null))
            .catch(() => null)
        : null;
    // indice di liquidità della zona OMI (compravendite dell'anno ÷ immobili in vendita)
    const liquidity = property.omiZone ? ((await zoneLiquidity().catch(() => null))?.get(property.omiZone) ?? null) : null;
    // adatto a B&B / affitto breve? (stima a regole)
    const str = await strPotential(property).catch(() => null);
    // canone di riferimento (concordato, OMI di locazione, annunci della zona)
    const rent = await rentReference(property).catch(() => null);
    // nome della zona OMI (es. "Garbatella") accanto al codice
    const omiZoneName = property.omiZone ? (getOmiZone(property.omiZone)?.name ?? null) : null;
    return NextResponse.json({ property, comparables, valuation, bait, liquidity, str, rent, omiZoneName });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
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

    const existing = await prisma.property.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    let zoneResult: { street: string | null; others: number } | null = null;
    if (typeof body.privateNotes === 'string') updateData.privateNotes = body.privateNotes;
    if (typeof body.status === 'string') updateData.status = body.status;
    if (body.customFields !== undefined) updateData.customFields = (sanitizeCustomFields(body.customFields) ?? []) as unknown as Prisma.InputJsonValue;
    // quartiere scelto a mano: si ricorda la via e, se richiesto, vale anche per gli altri immobili sulla stessa via
    if (typeof body.quartiere === 'string' && body.quartiere.trim()) {
      const r = await setPropertyZone(id, body.quartiere.trim(), session.userId, Boolean(body.applyToStreet));
      zoneResult = r;
    }
    if (typeof body.isAddressVerified === 'boolean') updateData.isAddressVerified = body.isAddressVerified;

    if (typeof body.price === 'number' && body.price > 0 && body.price !== existing.price) {
      const pricePerSqm = Math.round(body.price / Math.max(existing.surfaceSqm, 1));
      const changePct = Number((((body.price - existing.price) / existing.price) * 100).toFixed(1));
      updateData.price = body.price;
      updateData.pricePerSqm = pricePerSqm;
      if (changePct < 0) updateData.status = 'PRICE_REDUCED';

      await prisma.propertyPriceHistory.create({
        data: {
          propertyId: id,
          price: body.price,
          pricePerSqm,
          changePct,
          note: 'Aggiornamento manuale prezzo',
        },
      });
    }

    const updated = await prisma.property.update({
      where: { id },
      data: updateData,
    });

    await logAudit({
      userId: session.userId,
      action: 'UPDATE_PROPERTY',
      entityType: 'PROPERTY',
      entityId: id,
      details: updateData as Record<string, string | number | boolean>,
    });

    return NextResponse.json({ property: updated, zone: zoneResult });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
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
    await prisma.property.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      action: 'DELETE_PROPERTY',
      entityType: 'PROPERTY',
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
