import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import type { Prisma } from '@prisma/client';
import { buildPropertyWhere } from '@/lib/property-filters';

const createPropertySchema = z.object({
  title: z.string().min(5),
  propertyType: z.enum([
    'APPARTAMENTO',
    'ATTICO',
    'VILLA',
    'VILLINO',
    'LOFT',
    'UFFICIO',
    'NEGOZIO',
    'STABILE',
    'TERRENO',
    'ALTRO',
  ]),
  price: z.number().int().positive(),
  surfaceSqm: z.number().int().positive(),
  rooms: z.number().int().positive().optional(),
  bedrooms: z.number().int().nonnegative().optional(),
  bathrooms: z.number().int().nonnegative().optional(),
  floor: z.string().optional(),
  condition: z
    .enum([
      'NUOVA_COSTRUZIONE',
      'RISTRUTTURATO',
      'OTTIMO',
      'BUONO',
      'ABITABILE',
      'DA_RISTRUTTURARE',
    ])
    .optional(),
  energyClass: z.string().optional(),
  address: z.string().optional(),
  isAddressVerified: z.boolean().optional(),
  comune: z.string().default('Roma'),
  municipio: z.string().optional(),
  quartiere: z.string().optional(),
  zona: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  description: z.string().min(10),
  originalUrl: z.string().url().optional().or(z.literal('')),
  hasElevator: z.boolean().optional(),
  hasBalcony: z.boolean().optional(),
  hasTerrace: z.boolean().optional(),
  hasGarden: z.boolean().optional(),
  hasGarage: z.boolean().optional(),
  hasParking: z.boolean().optional(),
});

export async function GET(req: Request) {
  try {
    const session = await requireAuth();
    const { searchParams } = new URL(req.url);

    const sortBy = searchParams.get('sortBy') || 'recent';
    const where = buildPropertyWhere(searchParams, session.userId);
    // "asta più vicina": solo le aste ancora da svolgere
    if (sortBy === 'auction_soon') where.auctionDate = { ...((where.auctionDate as Prisma.DateTimeNullableFilter) || {}), gte: new Date() };

    let orderBy: Prisma.PropertyOrderByWithRelationInput | Prisma.PropertyOrderByWithRelationInput[] = { publishedAt: 'desc' };
    if (sortBy === 'score_desc') orderBy = [{ latestScore: { sort: 'desc', nulls: 'last' } }, { publishedAt: 'desc' }];
    if (sortBy === 'price_asc') orderBy = { price: 'asc' };
    else if (sortBy === 'price_desc') orderBy = { price: 'desc' };
    else if (sortBy === 'sqm_asc') orderBy = { pricePerSqm: 'asc' };
    else if (sortBy === 'surface_desc') orderBy = { surfaceSqm: 'desc' };
    else if (sortBy === 'auction_soon') orderBy = [{ auctionDate: { sort: 'asc', nulls: 'last' } }, { latestScore: { sort: 'desc', nulls: 'last' } }];
    else if (sortBy === 'auction_discount') orderBy = [{ auctionReductionPct: { sort: 'desc', nulls: 'last' } }, { auctionDate: { sort: 'asc', nulls: 'last' } }];
    else if (sortBy === 'zone_asc') orderBy = [{ zoneDeviationPct: { sort: 'asc', nulls: 'last' } }, { latestScore: { sort: 'desc', nulls: 'last' } }];
    else if (sortBy === 'zone_desc') orderBy = [{ zoneDeviationPct: { sort: 'desc', nulls: 'last' } }, { latestScore: { sort: 'desc', nulls: 'last' } }];

    const properties = await prisma.property.findMany({
      where,
      orderBy,
      include: {
        features: true,
        aiAnalyses: { orderBy: { analyzedAt: 'desc' }, take: 1 },
        favorites: { where: { userId: session.userId }, select: { id: true } },
        opportunities: { where: { userId: session.userId }, select: { id: true, status: true } },
        ownerContact: { select: { id: true, rating: true, callStatus: true, motivation: true, lastContactedAt: true, nextActivityAt: true } },
        listings: {
          include: { source: { select: { name: true, code: true } } },
        },
      },
      // default 200 (max 1000): l'ordinamento per score avviene nel database, prima del limite
      take: Math.min(Math.max(Number(searchParams.get('limit')) || 200, 1), 1000),
    });

    const total = await prisma.property.count({ where });
    return NextResponse.json({ properties, total });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('GET /api/properties error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const body = await req.json();
    const parsed = createPropertySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dati immobile non validi', details: parsed.error.flatten() }, { status: 400 });
    }

    const data = parsed.data;
    const summary = await ingestPropertiesForSource(
      'manual',
      [
        {
          externalId: `MAN-${Date.now()}`,
          originalUrl: data.originalUrl || undefined,
          title: data.title,
          propertyType: data.propertyType,
          price: data.price,
          surfaceSqm: data.surfaceSqm,
          rooms: data.rooms,
          bedrooms: data.bedrooms,
          bathrooms: data.bathrooms,
          floor: data.floor,
          condition: data.condition,
          energyClass: data.energyClass,
          address: data.address,
          isAddressVerified: Boolean(data.isAddressVerified),
          comune: data.comune,
          municipio: data.municipio,
          quartiere: data.quartiere,
          zona: data.zona,
          latitude: data.latitude,
          longitude: data.longitude,
          description: data.description,
          hasElevator: data.hasElevator,
          hasBalcony: data.hasBalcony,
          hasTerrace: data.hasTerrace,
          hasGarden: data.hasGarden,
          hasGarage: data.hasGarage,
          hasParking: data.hasParking,
          isDemoData: false,
        },
      ],
      session.userId
    );

    await logAudit({
      userId: session.userId,
      action: 'CREATE_PROPERTY_MANUAL',
      entityType: 'PROPERTY',
      details: { title: data.title, summary: { ...summary } },
    });

    return NextResponse.json({ summary }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/properties error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
