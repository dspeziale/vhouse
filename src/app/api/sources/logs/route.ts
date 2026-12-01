import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { parsePaging } from '@/lib/paging';

const SORTS = ['startedAt', 'source', 'status', 'itemsCreated', 'itemsUpdated', 'itemsMerged'] as const;

/** Log delle sincronizzazioni, paginato e ordinabile. */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const params = new URL(req.url).searchParams;
    const p = parsePaging(params, SORTS, 'startedAt');
    const orderBy: Prisma.SourceSyncLogOrderByWithRelationInput =
      p.sort === 'source' ? { source: { name: p.dir } } : { [p.sort]: p.dir };
    const [rows, total] = await Promise.all([
      prisma.sourceSyncLog.findMany({
        include: { source: { select: { name: true, code: true } } },
        orderBy: [orderBy, { startedAt: 'desc' }],
        skip: p.skip,
        take: p.pageSize,
      }),
      prisma.sourceSyncLog.count(),
    ]);
    return NextResponse.json({ rows, total });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
