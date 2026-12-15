import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canMaintainIdeas, canWriteIdeas, IDEA_CATEGORIES, IDEA_PRIORITIES } from '@/lib/ideas';
import { requireIdeasAccess } from '@/lib/ideas-auth';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Pagina riservata' }, { status: 403 });
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Elenco delle idee (più recenti prima), con i permessi di chi guarda. ?status=NUOVA per le sole nuove. */
export async function GET(req: Request) {
  try {
    const session = await requireIdeasAccess();
    const status = new URL(req.url).searchParams.get('status');
    const items = await prisma.idea.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 500,
      // allegati senza il contenuto: si scaricano uno per uno
      include: { attachments: { select: { id: true, fileName: true, mimeType: true, size: true, uploadedBy: true, createdAt: true }, orderBy: { createdAt: 'asc' } } },
    });
    return NextResponse.json({
      items,
      me: { email: session.email, canWrite: canWriteIdeas(session.email), canMaintain: canMaintainIdeas(session.email) },
    });
  } catch (err) {
    return fail(err);
  }
}

/** Nuova idea (solo Vito e Daniele). */
export async function POST(req: Request) {
  try {
    const session = await requireIdeasAccess();
    if (!canWriteIdeas(session.email)) throw new Error('FORBIDDEN');
    const b = await req.json();
    const title = typeof b.title === 'string' ? b.title.trim().slice(0, 200) : '';
    const body = typeof b.body === 'string' ? b.body.trim().slice(0, 20000) : '';
    if (title.length < 3 || body.length < 3) return NextResponse.json({ error: 'Scrivi un titolo e una descrizione' }, { status: 400 });
    const item = await prisma.idea.create({
      data: {
        authorEmail: session.email.toLowerCase(),
        authorName: session.name || session.email,
        title,
        body,
        category: typeof b.category === 'string' && b.category in IDEA_CATEGORIES ? b.category : 'NUOVA_FUNZIONE',
        priority: IDEA_PRIORITIES.includes(b.priority) ? b.priority : 'MEDIA',
      },
    });
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
