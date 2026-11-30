import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

const contactSchema = z.object({
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  category: z.enum([
    'PROPRIETARIO',
    'POTENZIALE_VENDITORE',
    'ACQUIRENTE',
    'INVESTITORE',
    'COLLABORATORE',
    'AGENZIA',
  ]),
  zoneOfInterest: z.string().optional(),
  propertyType: z.string().optional(),
  budgetOrPrice: z.number().int().optional(),
  leadSource: z.string().optional(),
  legalBasis: z.string().default('Contatto diretto / Legittimo interesse'),
  contactPreferences: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category');
    const q = searchParams.get('q')?.trim();

    const contacts = await prisma.contact.findMany({
      where: {
        ...(category ? { category: category as never } : {}),
        ...(q
          ? {
              OR: [
                { firstName: { contains: q, mode: 'insensitive' } },
                { lastName: { contains: q, mode: 'insensitive' } },
                { zoneOfInterest: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        buyerProfile: true,
        sellerProfile: true,
        _count: { select: { deals: true, appointments: true, interactions: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return NextResponse.json({ contacts });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth();
    const body = await req.json();
    const parsed = contactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dati contatto non validi', details: parsed.error.flatten() }, { status: 400 });
    }

    const d = parsed.data;
    const isBuyer = d.category === 'ACQUIRENTE' || d.category === 'INVESTITORE';
    const isSeller = d.category === 'PROPRIETARIO' || d.category === 'POTENZIALE_VENDITORE';

    const contact = await prisma.contact.create({
      data: {
        ...d,
        email: d.email || null,
        gdprConsentAt: new Date(),
        ...(isBuyer
          ? {
              buyerProfile: {
                create: {
                  maxBudget: d.budgetOrPrice ?? null,
                  preferredZones: d.zoneOfInterest ? d.zoneOfInterest.split(',').map((s) => s.trim()) : [],
                  isInvestor: d.category === 'INVESTITORE',
                },
              },
            }
          : {}),
        ...(isSeller
          ? {
              sellerProfile: {
                create: {
                  propertyZone: d.zoneOfInterest ?? null,
                  askingExpectation: d.budgetOrPrice ?? null,
                },
              },
            }
          : {}),
      },
      include: { buyerProfile: true, sellerProfile: true },
    });

    await logAudit({
      userId: session.userId,
      action: 'CREATE_CONTACT',
      entityType: 'CONTACT',
      entityId: contact.id,
    });

    return NextResponse.json({ contact }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
