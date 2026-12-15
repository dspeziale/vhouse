import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canMaintainIdeas } from '@/lib/ideas';
import { requireIdeasAccess } from '@/lib/ideas-auth';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Non consentito' }, { status: 403 });
  if (msg === 'NOT_FOUND') return NextResponse.json({ error: 'Allegato non trovato' }, { status: 404 });
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

// si aprono nel browser solo immagini e PDF; tutto il resto (anche HTML e SVG) si scarica
const INLINE = /^(image\/(png|jpe?g|gif|webp)|application\/pdf)$/i;

/** Scarica (o apre, per immagini e PDF) un allegato. */
export async function GET(_req: Request, context: { params: Promise<{ id: string; aid: string }> }) {
  try {
    await requireIdeasAccess();
    const { id, aid } = await context.params;
    const a = await prisma.ideaAttachment.findFirst({ where: { id: aid, ideaId: id } });
    if (!a) throw new Error('NOT_FOUND');
    const inline = INLINE.test(a.mimeType);
    return new Response(new Uint8Array(a.data), {
      headers: {
        'Content-Type': inline ? a.mimeType : 'application/octet-stream',
        'Content-Length': String(a.data.length),
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${a.fileName.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(a.fileName)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    return fail(err);
  }
}

/** Toglie un allegato: chi l'ha caricato, oppure Daniele. */
export async function DELETE(_req: Request, context: { params: Promise<{ id: string; aid: string }> }) {
  try {
    const session = await requireIdeasAccess();
    const { id, aid } = await context.params;
    const a = await prisma.ideaAttachment.findFirst({ where: { id: aid, ideaId: id }, select: { id: true, uploadedBy: true } });
    if (!a) throw new Error('NOT_FOUND');
    if (a.uploadedBy !== session.email.toLowerCase() && !canMaintainIdeas(session.email)) throw new Error('FORBIDDEN');
    await prisma.ideaAttachment.delete({ where: { id: a.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
