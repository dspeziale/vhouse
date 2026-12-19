import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { canMaintainIdeas, IDEA_CATEGORIES, IDEA_PRIORITIES, IDEA_STATUSES } from '@/lib/ideas';
import { requireIdeasAccess } from '@/lib/ideas-auth';
import { notifyIdeaUpdate } from '@/lib/ideas-notify';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Non consentito' }, { status: 403 });
  if (msg === 'NOT_FOUND') return NextResponse.json({ error: 'Idea non trovata' }, { status: 404 });
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/**
 * Modifica: l'autore cambia testo, categoria e priorità finché l'idea non è stata presa in carico;
 * Daniele (e l'account tecnico dei deploy) cambiano stato, risposta e versione.
 */
export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireIdeasAccess();
    const { id } = await context.params;
    const idea = await prisma.idea.findUnique({ where: { id } });
    if (!idea) throw new Error('NOT_FOUND');
    const b = await req.json();
    const data: Prisma.IdeaUpdateInput = {};
    const isAuthor = idea.authorEmail === session.email.toLowerCase();
    if (isAuthor && idea.status === 'NUOVA') {
      if (typeof b.title === 'string' && b.title.trim().length >= 3) data.title = b.title.trim().slice(0, 200);
      if (typeof b.body === 'string' && b.body.trim().length >= 3) data.body = b.body.trim().slice(0, 20000);
      if (typeof b.category === 'string' && b.category in IDEA_CATEGORIES) data.category = b.category;
      if (IDEA_PRIORITIES.includes(b.priority)) data.priority = b.priority;
    }
    if (canMaintainIdeas(session.email)) {
      if (typeof b.status === 'string' && b.status in IDEA_STATUSES) data.status = b.status;
      if (typeof b.reply === 'string') data.reply = b.reply.trim().slice(0, 20000) || null;
      if (typeof b.implementedIn === 'string') data.implementedIn = b.implementedIn.trim().slice(0, 30) || null;
    }
    if (!Object.keys(data).length) throw new Error('FORBIDDEN');
    const item = await prisma.idea.update({ where: { id }, data });
    // stato o risposta cambiati da Daniele: avviso via email a Vito e Daniele (notify: false per non avvisare)
    const changed = (data.status !== undefined && data.status !== idea.status) || (data.reply !== undefined && data.reply !== idea.reply);
    if (changed && b.notify !== false) await notifyIdeaUpdate(item);
    return NextResponse.json({ item });
  } catch (err) {
    return fail(err);
  }
}

/** L'autore può cancellare un'idea non ancora presa in carico. */
export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireIdeasAccess();
    const { id } = await context.params;
    const idea = await prisma.idea.findUnique({ where: { id } });
    if (!idea) throw new Error('NOT_FOUND');
    if (idea.authorEmail !== session.email.toLowerCase() || idea.status !== 'NUOVA') throw new Error('FORBIDDEN');
    await prisma.idea.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
