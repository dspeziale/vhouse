import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { areaOf, EXTRA_REGIONI, PROVINCE_BY_REGIONE } from '@/lib/geo/regioni';
import { ROMA_PROVINCE_COMUNI } from '@/lib/connectors/listing-extract';
import { omiZoneLabels } from '@/lib/omi-zones';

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
    const [locations, zones, comuni, omi] = await Promise.all([
      prisma.location.findMany({
        orderBy: [{ type: 'asc' }, { name: 'asc' }],
        include: {
          _count: { select: { properties: true } },
        },
      }),
      // zone e comuni effettivamente presenti negli immobili (anche se non in anagrafica)
      prisma.property.groupBy({
        by: ['quartiere'],
        where: { status: { notIn: ['ARCHIVED', 'REMOVED'] }, quartiere: { not: null } },
        _count: { id: true },
      }),
      prisma.property.groupBy({
        by: ['comune'],
        where: { status: { notIn: ['ARCHIVED', 'REMOVED'] } },
        _count: { id: true },
      }),
      // zone OMI di Roma presenti negli immobili, per il filtro "zona" a scelta multipla
      prisma.property.groupBy({
        by: ['omiZone'],
        where: { status: { notIn: ['ARCHIVED', 'REMOVED'] }, comune: 'Roma', omiZone: { not: null } },
        _count: { id: true },
      }),
    ]);
    const labels = omiZoneLabels();
    const titleCase = (n: string) => (n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s(.'’-])\S/g, (c) => c.toUpperCase()) : n);
    return NextResponse.json({
      locations,
      propertyZones: zones
        .filter((z) => z.quartiere)
        .map((z) => ({ name: z.quartiere as string, count: z._count.id }))
        .sort((a, b) => a.name.localeCompare(b.name, 'it')),
      // con provincia e regione, per i filtri a cascata regione → provincia → comune
      propertyComuni: comuni
        .map((c) => ({ name: c.comune, count: c._count.id, ...(areaOf(c.comune, ROMA_PROVINCE_COMUNI) ?? {}) }))
        .sort((a, b) => b.count - a.count),
      omiZones: omi
        .filter((z) => z.omiZone && labels[z.omiZone])
        .map((z) => ({ code: z.omiZone as string, name: titleCase(labels[z.omiZone as string]), count: z._count.id }))
        .sort((a, b) => a.code.localeCompare(b.code, 'it', { numeric: true })),
      regioni: ['Lazio', ...EXTRA_REGIONI].map((r) => ({ name: r, province: PROVINCE_BY_REGIONE[r] || [] })),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await requireAuth(['ADMIN', 'AGENT']);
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
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
