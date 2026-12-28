import { NextResponse } from 'next/server';
import { SELLER_TYPES } from '@/lib/seller-type';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { notifyTeam } from '@/lib/team-notify';
import type { Prisma } from '@prisma/client';
import { parsePaging } from '@/lib/paging';
import { CATEGORY_GROUPS, nextRecall } from '@/lib/contact-rating';

const SORTS = ['updatedAt', 'createdAt', 'name', 'nextActivityAt', 'budgetOrPrice', 'rating'] as const;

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
    'SEGNALATORE',
  ]),
  rating: z.enum(['A', 'B', 'C', 'D']).optional(),
  address: z.string().optional(),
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
    const params = new URL(req.url).searchParams;
    const category = params.get('category');
    const group = params.get('group');
    const rating = params.get('rating');
    const due = params.get('due'); // 'today' | 'overdue'
    const intent = params.get('intent'); // VENDITA | LOCAZIONE
    const sellerType = params.get('sellerType'); // PRIVATO | CONTATTO | CLIENTE | COMPETITOR (esclusiva e semi) | COMPETITOR_ESCLUSIVA | COMPETITOR_SEMI
    const fromListings = params.get('source') === 'annunci'; // venditori privati presi dagli annunci
    const q = params.get('q')?.trim();

    const categories = category ? [category] : group && CATEGORY_GROUPS[group] ? CATEGORY_GROUPS[group] : null;
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const base: Prisma.ContactWhereInput = {
      ...(categories ? { category: { in: categories as never } } : {}),
      ...(q
        ? {
            OR: [
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { zoneOfInterest: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q.replace(/\s/g, '') } },
              { address: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const where: Prisma.ContactWhereInput = {
      ...base,
      ...(rating ? { rating: rating === 'none' ? null : rating } : {}),
      ...(intent === 'VENDITA' || intent === 'LOCAZIONE' ? { contractIntent: intent } : {}),
      ...(sellerType === 'COMPETITOR'
        ? { sellerType: { in: ['COMPETITOR_ESCLUSIVA', 'COMPETITOR_SEMI'] } }
        : sellerType && (SELLER_TYPES as readonly string[]).includes(sellerType)
          ? { sellerType }
          : {}),
      ...(fromListings ? { leadSource: { in: ['Annuncio privato', 'Annuncio immobile'] } } : {}),
      ...(due === 'today' ? { nextActivityAt: { lte: endOfToday } } : due === 'overdue' ? { nextActivityAt: { lt: startOfToday } } : {}),
    };

    const include = {
      buyerProfile: true,
      sellerProfile: true,
      _count: { select: { deals: true, appointments: true, interactions: true } },
    } as const;

    // senza "page": elenco completo (menu a tendina di trattative e agenda)
    if (!params.get('page')) {
      const contacts = await prisma.contact.findMany({ where, include, orderBy: { updatedAt: 'desc' } });
      return NextResponse.json({ contacts, total: contacts.length });
    }

    const p = parsePaging(params, SORTS, 'updatedAt');
    const orderBy: Prisma.ContactOrderByWithRelationInput[] =
      p.sort === 'name'
        ? [{ lastName: p.dir }, { firstName: p.dir }]
        : p.sort === 'nextActivityAt'
          ? [{ nextActivityAt: { sort: p.dir, nulls: 'last' } }]
          : p.sort === 'budgetOrPrice'
            ? [{ budgetOrPrice: { sort: p.dir, nulls: 'last' } }]
            : [{ [p.sort]: p.dir }];
    const [contacts, total, byCategory, byRating, dueToday, overdue] = await Promise.all([
      prisma.contact.findMany({ where, include, orderBy, skip: p.skip, take: p.pageSize }),
      prisma.contact.count({ where }),
      prisma.contact.groupBy({ by: ['category'], where: { ...base, category: undefined, ...(q ? { OR: base.OR } : {}) }, _count: { id: true } }),
      prisma.contact.groupBy({ by: ['rating'], where: base, _count: { id: true } }),
      prisma.contact.count({ where: { ...base, nextActivityAt: { lte: endOfToday } } }),
      prisma.contact.count({ where: { ...base, nextActivityAt: { lt: startOfToday } } }),
    ]);
    return NextResponse.json({
      contacts,
      rows: contacts,
      total,
      counts: {
        category: Object.fromEntries(byCategory.map((c) => [c.category, c._count.id])),
        rating: Object.fromEntries(byRating.map((r) => [r.rating ?? 'none', r._count.id])),
        dueToday,
        overdue,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('GET /api/contacts error:', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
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
        nextActivityAt: nextRecall(d.rating),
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
    await notifyTeam({
      type: 'NUOVO_CONTATTO',
      title: 'Nuovo contatto',
      message: `${session.name || 'Un collega'} ha inserito ${`${contact.firstName} ${contact.lastName}`.trim()}${isBuyer ? ' (acquirente)' : isSeller ? ' (venditore)' : ''}.`,
      linkUrl: `/contatti/${contact.id}`,
      exceptUserId: session.userId,
    });

    return NextResponse.json({ contact }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
