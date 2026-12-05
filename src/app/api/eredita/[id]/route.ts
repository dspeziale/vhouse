import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

const STATUSES = ['NUOVA', 'DA_CONTATTARE', 'CONTATTATO', 'SCARTATA'];

/** Stato di lavorazione e note di un'eredità giacente. */
export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await context.params;
    const body = await req.json();
    const data: { status?: string; notes?: string } = {};
    if (typeof body.status === 'string' && STATUSES.includes(body.status)) data.status = body.status;
    if (typeof body.notes === 'string') data.notes = body.notes.slice(0, 2000);
    const updated = await prisma.inheritanceNotice.update({ where: { id }, data });
    await logAudit({ userId: session.userId, action: 'UPDATE_INHERITANCE', entityType: 'INHERITANCE', entityId: id, details: data });
    return NextResponse.json({ item: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
