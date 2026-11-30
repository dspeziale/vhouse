import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export async function GET() {
  try {
    await requireAuth();
    const [sources, syncLogs, dedupReviews] = await Promise.all([
      prisma.source.findMany({
        orderBy: { name: 'asc' },
        include: {
          _count: { select: { listings: true, syncLogs: true } },
        },
      }),
      prisma.sourceSyncLog.findMany({
        include: { source: { select: { name: true, code: true } } },
        orderBy: { startedAt: 'desc' },
        take: 25,
      }),
      prisma.propertyListing.findMany({
        where: { needsDedupReview: true },
        include: {
          property: { select: { id: true, title: true, price: true, surfaceSqm: true, quartiere: true } },
          source: { select: { name: true } },
        },
        take: 20,
      }),
    ]);

    return NextResponse.json({ sources, syncLogs, dedupReviews });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    await requireAuth(['ADMIN', 'AGENT']);
    const { code, status, syncFrequencyMins, endpointUrl } = await req.json();
    const source = await prisma.source.update({
      where: { code },
      data: {
        ...(status ? { status } : {}),
        ...(typeof syncFrequencyMins === 'number' ? { syncFrequencyMins } : {}),
        ...(typeof endpointUrl === 'string' ? { endpointUrl } : {}),
      },
    });
    return NextResponse.json({ source });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
