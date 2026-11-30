import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import type { Prisma } from '@prisma/client';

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

    const q = searchParams.get('q')?.trim();
    const comune = searchParams.get('comune')?.trim();
    const municipio = searchParams.get('municipio')?.trim();
    const quartiere = searchParams.get('quartiere')?.trim();
    const zona = searchParams.get('zona')?.trim();
    const propertyType = searchParams.get('propertyType')?.trim();
    const condition = searchParams.get('condition')?.trim();
    const energyClass = searchParams.get('energyClass')?.trim();
    const minPrice = searchParams.get('minPrice') ? Number(searchParams.get('minPrice')) : undefined;
    const maxPrice = searchParams.get('maxPrice') ? Number(searchParams.get('maxPrice')) : undefined;
    const minSqm = searchParams.get('minSqm') ? Number(searchParams.get('minSqm')) : undefined;
    const maxSqm = searchParams.get('maxSqm') ? Number(searchParams.get('maxSqm')) : undefined;
    const maxPriceSqm = searchParams.get('maxPriceSqm') ? Number(searchParams.get('maxPriceSqm')) : undefined;
    const minRooms = searchParams.get('minRooms') ? Number(searchParams.get('minRooms')) : undefined;
    const minBedrooms = searchParams.get('minBedrooms') ? Number(searchParams.get('minBedrooms')) : undefined;
    const minBathrooms = searchParams.get('minBathrooms') ? Number(searchParams.get('minBathrooms')) : undefined;
    const floor = searchParams.get('floor')?.trim();

    const hasElevator = searchParams.get('hasElevator') === 'true';
    const hasBalcony = searchParams.get('hasBalcony') === 'true';
    const hasTerrace = searchParams.get('hasTerrace') === 'true';
    const hasGarden = searchParams.get('hasGarden') === 'true';
    const hasGarage = searchParams.get('hasGarage') === 'true';
    const priceReduced = searchParams.get('priceReduced') === 'true';
    const onlyNew = searchParams.get('onlyNew') === 'true';
    const longOnMarket = searchParams.get('longOnMarket') === 'true';
    const onlyAiOpportunities = searchParams.get('onlyAiOpportunities') === 'true';
    const onlyFavorites = searchParams.get('onlyFavorites') === 'true';
    const sortBy = searchParams.get('sortBy') || 'recent';

    const where: Prisma.PropertyWhereInput = {
      status: { not: 'ARCHIVED' },
    };

    if (q) {
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { quartiere: { contains: q, mode: 'insensitive' } },
        { comune: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (comune) where.comune = { equals: comune, mode: 'insensitive' };
    if (municipio) where.municipio = { equals: municipio, mode: 'insensitive' };
    if (quartiere) where.quartiere = { equals: quartiere, mode: 'insensitive' };
    if (zona) where.zona = { contains: zona, mode: 'insensitive' };
    if (propertyType) where.propertyType = propertyType as Prisma.EnumPropertyTypeFilter;
    if (condition) where.condition = condition as Prisma.EnumPropertyConditionFilter;
    if (energyClass) where.energyClass = { equals: energyClass, mode: 'insensitive' };
    if (floor) where.floor = { equals: floor, mode: 'insensitive' };

    if (minPrice !== undefined || maxPrice !== undefined) {
      where.price = {
        ...(minPrice !== undefined ? { gte: minPrice } : {}),
        ...(maxPrice !== undefined ? { lte: maxPrice } : {}),
      };
    }
    if (minSqm !== undefined || maxSqm !== undefined) {
      where.surfaceSqm = {
        ...(minSqm !== undefined ? { gte: minSqm } : {}),
        ...(maxSqm !== undefined ? { lte: maxSqm } : {}),
      };
    }
    if (maxPriceSqm !== undefined) {
      where.pricePerSqm = { lte: maxPriceSqm };
    }
    if (minRooms !== undefined) where.rooms = { gte: minRooms };
    if (minBedrooms !== undefined) where.bedrooms = { gte: minBedrooms };
    if (minBathrooms !== undefined) where.bathrooms = { gte: minBathrooms };

    if (hasElevator || hasBalcony || hasTerrace || hasGarden || hasGarage) {
      where.features = {
        ...(hasElevator ? { hasElevator: true } : {}),
        ...(hasBalcony ? { hasBalcony: true } : {}),
        ...(hasTerrace ? { hasTerrace: true } : {}),
        ...(hasGarden ? { hasGarden: true } : {}),
        ...(hasGarage ? { hasGarage: true } : {}),
      };
    }

    if (priceReduced) {
      where.status = 'PRICE_REDUCED';
    }
    if (onlyNew) {
      where.publishedAt = { gte: new Date(Date.now() - 7 * 86400000) };
    }
    if (longOnMarket) {
      where.daysOnMarket = { gte: 90 };
    }
    if (onlyFavorites) {
      where.favorites = { some: { userId: session.userId } };
    }
    if (onlyAiOpportunities) {
      where.aiAnalyses = { some: { opportunityScore: { gte: 75 } } };
    }

    let orderBy: Prisma.PropertyOrderByWithRelationInput = { publishedAt: 'desc' };
    if (sortBy === 'price_asc') orderBy = { price: 'asc' };
    else if (sortBy === 'price_desc') orderBy = { price: 'desc' };
    else if (sortBy === 'sqm_asc') orderBy = { pricePerSqm: 'asc' };
    else if (sortBy === 'surface_desc') orderBy = { surfaceSqm: 'desc' };

    const properties = await prisma.property.findMany({
      where,
      orderBy,
      include: {
        features: true,
        aiAnalyses: { orderBy: { analyzedAt: 'desc' }, take: 1 },
        favorites: { where: { userId: session.userId }, select: { id: true } },
        opportunities: { where: { userId: session.userId }, select: { id: true, status: true } },
        listings: {
          include: { source: { select: { name: true, code: true } } },
        },
      },
      // default 100; la mappa chiede più risultati (max 1000)
      take: Math.min(Math.max(Number(searchParams.get('limit')) || 100, 1), 1000),
    });

    const sorted =
      sortBy === 'score_desc'
        ? [...properties].sort(
            (a, b) => (b.aiAnalyses[0]?.opportunityScore ?? 0) - (a.aiAnalyses[0]?.opportunityScore ?? 0)
          )
        : properties;

    return NextResponse.json({ properties: sorted });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('GET /api/properties error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth();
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
    console.error('POST /api/properties error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
