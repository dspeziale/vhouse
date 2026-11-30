import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

const locationSchema = z.object({
  name: z.string().min(2),
  type: z.enum(['COMUNE', 'MUNICIPIO', 'QUARTIERE', 'ZONA_URBANISTICA']),
  municipality: z.string().default('Roma'),
  municipio: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  omiMinSqm: z.number().optional(),
  omiMaxSqm: z.number().optional(),
});

export async function GET() {
  try {
    await requireAuth();
    const locations = await prisma.location.findMany({
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { properties: true } },
      },
    });
    return NextResponse.json({ locations });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await requireAuth();
    const body = await req.json();
    const parsed = locationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dati zona non validi' }, { status: 400 });
    }
    const slug = parsed.data.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    const location = await prisma.location.create({
      data: {
        ...parsed.data,
        slug: `${slug}-${Date.now().toString().slice(-4)}`,
      },
    });
    return NextResponse.json({ location }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
