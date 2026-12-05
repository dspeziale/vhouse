import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

const createDealSchema = z.object({
  title: z.string().min(3),
  pipelineType: z.enum(['VENDITORI', 'ACQUIRENTI']),
  stageId: z.string(),
  contactId: z.string(),
  propertyId: z.string().optional(),
  dealValue: z.number().int().optional(),
  estimatedFee: z.number().int().optional(),
  notes: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const pipelineType = searchParams.get('pipelineType') as 'VENDITORI' | 'ACQUIRENTI' | null;

    const [stages, deals] = await Promise.all([
      prisma.dealStage.findMany({
        where: pipelineType ? { pipelineType } : undefined,
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.deal.findMany({
        where: pipelineType ? { pipelineType } : undefined,
        include: {
          stage: true,
          contact: true,
          property: { select: { id: true, title: true, price: true, quartiere: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return NextResponse.json({ stages, deals });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const body = await req.json();
    const parsed = createDealSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dati trattativa non validi' }, { status: 400 });
    }

    const deal = await prisma.deal.create({
      data: {
        ...parsed.data,
        userId: session.userId,
      },
      include: { stage: true, contact: true },
    });

    return NextResponse.json({ deal }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
