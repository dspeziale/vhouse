import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canMaintainIdeas, canWriteIdeas, IDEA_ATTACHMENT_MAX_BYTES, IDEA_ATTACHMENT_MAX_COUNT } from '@/lib/ideas';
import { requireIdeasAccess } from '@/lib/ideas-auth';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Non consentito' }, { status: 403 });
  if (msg === 'NOT_FOUND') return NextResponse.json({ error: 'Idea non trovata' }, { status: 404 });
  console.error('/api/idee/allegati error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Allega un file a un'idea (un file per richiesta, campo "file"): Vito, Daniele e l'account dei deploy. */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireIdeasAccess();
    if (!canWriteIdeas(session.email) && !canMaintainIdeas(session.email)) throw new Error('FORBIDDEN');
    const { id } = await context.params;
    const idea = await prisma.idea.findUnique({ where: { id }, select: { id: true, _count: { select: { attachments: true } } } });
    if (!idea) throw new Error('NOT_FOUND');
    if (idea._count.attachments >= IDEA_ATTACHMENT_MAX_COUNT)
      return NextResponse.json({ error: `Al massimo ${IDEA_ATTACHMENT_MAX_COUNT} allegati per idea` }, { status: 400 });

    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: 'Nessun file' }, { status: 400 });
    if (file.size > IDEA_ATTACHMENT_MAX_BYTES)
      return NextResponse.json({ error: `File troppo grande (massimo ${Math.round(IDEA_ATTACHMENT_MAX_BYTES / 1024 / 1024)} MB)` }, { status: 413 });

    const fileName = (file.name || 'allegato').replace(/[\\/\r\n"]/g, '_').slice(0, 200);
    const item = await prisma.ideaAttachment.create({
      data: {
        ideaId: id,
        fileName,
        mimeType: (file.type || 'application/octet-stream').slice(0, 120),
        size: file.size,
        data: Buffer.from(await file.arrayBuffer()),
        uploadedBy: session.email.toLowerCase(),
      },
      select: { id: true, fileName: true, mimeType: true, size: true, uploadedBy: true, createdAt: true },
    });
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
