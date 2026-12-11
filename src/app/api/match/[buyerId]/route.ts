import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { matchesForBuyer } from '@/lib/buyer-matching-service';

import { plainTitle } from '@/lib/auction-title';
function fail(err: unknown, where: string) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
  console.error(`${where} error:`, err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Immobili compatibili con la richiesta del cliente, con punteggio, motivi e stato della proposta. */
export async function GET(req: Request, context: { params: Promise<{ buyerId: string }> }) {
  try {
    await requireAuth();
    const { buyerId } = await context.params;
    const widen = new URL(req.url).searchParams.get('widen') === 'true';
    const res = await matchesForBuyer(buyerId, { widen });
    if (!res) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
    const { buyer, criteria, useful, items } = res;
    return NextResponse.json({
      buyer: {
        id: buyer.id,
        contactId: buyer.contact.id,
        name: `${buyer.contact.firstName} ${buyer.contact.lastName}`.trim(),
        phone: buyer.contact.phone || buyer.contact.phone2,
        email: buyer.contact.email,
        requestText: buyer.requestText,
        profileUpdatedAt: buyer.profileUpdatedAt,
      },
      criteria,
      useful,
      items: items.map((i) => ({
        ...i,
        property: { ...i.property, description: undefined, url: i.property.listings[0]?.originalUrl || null, image: i.property.images?.[0] || null, images: undefined, listings: undefined },
      })),
    });
  } catch (err) {
    return fail(err, 'GET /api/match/[buyerId]');
  }
}

const profileSchema = z.object({
  requestText: z.string().max(2000).optional(),
  minBudget: z.number().int().positive().nullable().optional(),
  maxBudget: z.number().int().positive().nullable().optional(),
  minSurfaceSqm: z.number().int().positive().nullable().optional(),
  minRooms: z.number().int().positive().max(20).nullable().optional(),
  preferredZones: z.array(z.string().min(1).max(80)).max(30).optional(),
  mustHave: z.array(z.string().min(1).max(40)).max(20).optional(),
  propertyTypes: z.array(z.string().regex(/^[A-Z_]{3,20}$/)).max(10).optional(),
  contractType: z.enum(['VENDITA', 'AFFITTO']).nullable().optional(),
  isInvestor: z.boolean().optional(),
});

/** Aggiorna la richiesta del cliente (criteri interpretati dal testo e corretti a mano). */
export async function PUT(req: Request, context: { params: Promise<{ buyerId: string }> }) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { buyerId } = await context.params;
    const parsed = profileSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi' }, { status: 400 });
    const d = parsed.data;
    const buyer = await prisma.buyer.update({
      where: { id: buyerId },
      data: { ...d, preferredZones: d.preferredZones ?? undefined, mustHave: d.mustHave ?? undefined, propertyTypes: d.propertyTypes ?? undefined, profileUpdatedAt: new Date() },
    });
    await logAudit({ userId: session.userId, action: 'UPDATE_BUYER_REQUEST', entityType: 'CONTACT', entityId: buyer.contactId, details: { requestText: d.requestText?.slice(0, 200) } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err, 'PUT /api/match/[buyerId]');
  }
}

const proposalSchema = z.object({
  propertyIds: z.array(z.string().min(5)).min(1).max(30),
  status: z.enum(['PROPOSTO', 'VISITATO', 'INTERESSATO', 'SCARTATO', 'NESSUNO']),
  channel: z.enum(['WHATSAPP', 'EMAIL', 'TELEFONO']).optional(),
  notes: z.string().max(500).optional(),
});

/** Stato delle proposte (proposto, interessato, visitato, scartato); con il canale registra anche l'invio nello storico del cliente. */
export async function POST(req: Request, context: { params: Promise<{ buyerId: string }> }) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { buyerId } = await context.params;
    const parsed = proposalSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi' }, { status: 400 });
    const { propertyIds, status, channel, notes } = parsed.data;
    const buyer = await prisma.buyer.findUnique({ where: { id: buyerId }, select: { id: true, contactId: true } });
    if (!buyer) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
    if (status === 'NESSUNO') {
      await prisma.buyerPropertyProposal.deleteMany({ where: { buyerId, propertyId: { in: propertyIds } } });
    } else {
      for (const propertyId of propertyIds) {
        await prisma.buyerPropertyProposal.upsert({
          where: { buyerId_propertyId: { buyerId, propertyId } },
          update: { status, notes: notes ?? null, ...(status === 'PROPOSTO' ? { proposedAt: new Date() } : {}) },
          create: { buyerId, propertyId, status, notes: notes ?? null },
        });
      }
    }
    if (channel && status === 'PROPOSTO') {
      const props = await prisma.property.findMany({ where: { id: { in: propertyIds } }, select: { id: true, title: true, price: true } });
      await prisma.contactInteraction.create({
        data: {
          contactId: buyer.contactId,
          userId: session.userId,
          channel,
          summary: `Proposti ${props.length} immobili: ${props.map((p) => `${plainTitle(p.title)} (€${p.price.toLocaleString('it-IT')})`).join('; ')}`.slice(0, 2000),
          outcome: 'PROPOSTA_INVIATA',
          propertyId: props.length === 1 ? props[0].id : null,
        },
      });
      await prisma.contact.update({ where: { id: buyer.contactId }, data: { lastContactedAt: new Date() } }).catch(() => undefined);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err, 'POST /api/match/[buyerId]');
  }
}
