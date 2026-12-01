import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { applySale, rankCandidates, scoreCandidate } from '@/lib/deeds/match';

type Ctx = { params: Promise<{ id: string }> };

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm') }),
  z.object({ action: z.literal('reject') }),
  z.object({ action: z.literal('choose'), propertyId: z.string().min(5) }),
  z.object({ action: z.literal('unlink') }),
]);

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
  console.error('/api/deeds/[id] error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Dettaglio dell'atto con i candidati aggiornati. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    await requireAuth();
    const { id } = await params;
    const deed = await prisma.saleDeed.findUnique({ where: { id } });
    if (!deed) return NextResponse.json({ error: 'Atto non trovato' }, { status: 404 });
    const candidates = await rankCandidates(deed, new Set());
    const props = await prisma.property.findMany({
      where: { id: { in: candidates.map((c) => c.propertyId) } },
      select: { id: true, title: true, price: true, surfaceSqm: true, rooms: true, address: true, quartiere: true, status: true, images: true, publishedAt: true },
    });
    const byId = new Map(props.map((p) => [p.id, p]));
    return NextResponse.json({ deed, candidates: candidates.map((c) => ({ ...c, property: byId.get(c.propertyId) })) });
  } catch (err) {
    return fail(err);
  }
}

/**
 * Decisione manuale sull'abbinamento: conferma, rifiuta (nessun annuncio corrisponde),
 * scegli un altro annuncio, oppure scollega e torna da verificare.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await params;
    const parsed = actionSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Azione non valida' }, { status: 400 });
    const deed = await prisma.saleDeed.findUnique({ where: { id } });
    if (!deed) return NextResponse.json({ error: 'Atto non trovato' }, { status: 404 });
    const a = parsed.data;

    if (a.action === 'confirm') {
      if (!deed.propertyId) return NextResponse.json({ error: 'Nessun annuncio da confermare' }, { status: 400 });
      await prisma.saleDeed.update({ where: { id }, data: { matchStatus: 'CONFIRMED' } });
      await applySale(deed.propertyId, deed);
    } else if (a.action === 'reject' || a.action === 'unlink') {
      if (deed.propertyId) await applySale(deed.propertyId, null);
      await prisma.saleDeed.update({
        where: { id },
        data: a.action === 'reject' ? { matchStatus: 'REJECTED', propertyId: null } : { matchStatus: 'REVIEW', propertyId: null },
      });
    } else {
      const property = await prisma.property.findUnique({
        where: { id: a.propertyId },
        select: { id: true, title: true, address: true, comune: true, quartiere: true, locationId: true, surfaceSqm: true, rooms: true, price: true, status: true, publishedAt: true, lastVerifiedAt: true },
      });
      if (!property) return NextResponse.json({ error: 'Annuncio non trovato' }, { status: 404 });
      const other = await prisma.saleDeed.findFirst({ where: { propertyId: property.id, matchStatus: 'CONFIRMED', id: { not: id } }, select: { id: true } });
      if (other) return NextResponse.json({ error: 'Questo annuncio è già abbinato a un altro atto confermato' }, { status: 409 });
      if (deed.propertyId && deed.propertyId !== property.id) await applySale(deed.propertyId, null);
      const sc = scoreCandidate(deed, property);
      await prisma.saleDeed.update({
        where: { id },
        data: { matchStatus: 'CONFIRMED', propertyId: property.id, matchScore: sc?.score ?? null, matchReasons: [...(sc?.reasons || []), 'scelto a mano'] },
      });
      await applySale(property.id, deed);
    }
    await logAudit({ userId: session.userId, action: `DEED_${a.action.toUpperCase()}`, entityType: 'SALE_DEED', entityId: id, details: { propertyId: 'propertyId' in a ? a.propertyId : deed.propertyId } });
    const updated = await prisma.saleDeed.findUnique({ where: { id } });
    return NextResponse.json({ deed: updated });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await params;
    const deed = await prisma.saleDeed.findUnique({ where: { id }, select: { propertyId: true, matchStatus: true } });
    if (!deed) return NextResponse.json({ error: 'Atto non trovato' }, { status: 404 });
    if (deed.propertyId && ['AUTO', 'CONFIRMED'].includes(deed.matchStatus)) await applySale(deed.propertyId, null);
    await prisma.saleDeed.delete({ where: { id } });
    await logAudit({ userId: session.userId, action: 'DELETE_DEED', entityType: 'SALE_DEED', entityId: id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
