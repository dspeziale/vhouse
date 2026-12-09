import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { buildPropertyWhere } from '@/lib/property-filters';
import { loadAdvertiserFlags } from '@/lib/advertisers';
import { paginateInMemory, parsePaging } from '@/lib/paging';

const STACK_SORTS = ['stack', 'title', 'price', 'deviation', 'days', 'score'] as const;

export async function GET(req: Request) {
  try {
    const session = await requireAuth();
    await loadAdvertiserFlags();
    // stessi filtri della ricerca; gli annunci ritirati restano visibili (sono un segnale)
    const params = new URL(req.url).searchParams;
    const section = params.get('section'); // 'stacking' | 'dialer' | null (entrambi)
    params.set('includeRemoved', 'true');
    const where = buildPropertyWhere(params, session.userId);

    const [properties, sellerContacts, stages] = await Promise.all([
      section === 'dialer'
        ? Promise.resolve([])
        : prisma.property.findMany({
        where,
        include: {
          aiAnalyses: { orderBy: { analyzedAt: 'desc' }, take: 1 },
          priceHistory: { orderBy: { recordedAt: 'desc' } },
          features: true,
        },
      }),
      section === 'stacking'
        ? Promise.resolve([])
        : prisma.contact.findMany({
        where: {
          category: { in: ['PROPRIETARIO', 'POTENZIALE_VENDITORE'] },
        },
        include: {
          sellerProfile: true,
          deals: {
            where: { pipelineType: 'VENDITORI' },
            include: { stage: true },
          },
          interactions: { orderBy: { occurredAt: 'desc' }, take: 3 },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.dealStage.findMany({
        where: { pipelineType: 'VENDITORI' },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);

    const stackedProperties = properties
      .map((p) => {
        const ai = p.aiAnalyses[0];
        const signals: string[] = [];
        if (p.status === 'PRICE_REDUCED') signals.push('RIBASSO_PREZZO');
        if (p.daysOnMarket >= 90) signals.push('ONLINE_90GG');
        if ((ai?.deviationPct ?? 0) <= -5) signals.push('SOTTO_MEDIA_ZONA');
        if (p.condition === 'DA_RISTRUTTURARE') signals.push('DA_RISTRUTTURARE');
        if ((ai?.opportunityScore ?? 0) >= 75) signals.push('SCORE_ALTO');
        if (p.title.startsWith('[ASTA]')) signals.push('ASTA');
        if (p.status === 'REMOVED') signals.push('RITIRATO');
        if (Date.now() - p.createdAt.getTime() <= 14 * 86400000 && !p.isDemoData) signals.push('NUOVO');

        return {
          id: p.id,
          title: p.title,
          propertyType: p.propertyType,
          quartiere: p.quartiere || p.comune,
          price: p.price,
          surfaceSqm: p.surfaceSqm,
          pricePerSqm: p.pricePerSqm,
          daysOnMarket: p.daysOnMarket,
          condition: p.condition,
          status: p.status,
          isDemoData: p.isDemoData,
          opportunityScore: ai?.opportunityScore ?? 0,
          deviationPct: ai?.deviationPct ?? 0,
          signals,
          stackCount: signals.length,
        };
      })
      .sort((a, b) => b.stackCount - a.stackCount || b.opportunityScore - a.opportunityScore);

    // conteggio dei segnali su tutti gli immobili filtrati (prima dei filtri sui segnali)
    const signalCounts: Record<string, number> = {};
    for (const p of stackedProperties) for (const sig of p.signals) signalCounts[sig] = (signalCounts[sig] || 0) + 1;

    // filtri sui segnali e paginazione lato server
    const minStack = Math.max(0, Number(params.get('minStack')) || 0);
    const required = (params.get('signals') || '').split(',').map((x) => x.trim()).filter(Boolean);
    const matching = stackedProperties.filter((p) => p.stackCount >= minStack && required.every((r) => p.signals.includes(r)));
    const paging = parsePaging(params, STACK_SORTS, 'stack');
    const { rows } = paginateInMemory(matching, paging, (p, k) =>
      k === 'stack' ? p.stackCount * 1000 + p.opportunityScore : k === 'price' ? p.price : k === 'deviation' ? p.deviationPct : k === 'days' ? p.daysOnMarket : k === 'score' ? p.opportunityScore : p.title
    );

    return NextResponse.json({
      rows,
      stackedProperties: rows,
      total: matching.length,
      totalAll: stackedProperties.length,
      signalCounts,
      dialerQueue: sellerContacts,
      sellerStages: stages,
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
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { contactId, outcome, notes, stageCode } = await req.json();

    if (!contactId || !outcome) {
      return NextResponse.json({ error: 'Contatto ed esito obbligatori' }, { status: 400 });
    }

    await prisma.contactInteraction.create({
      data: {
        contactId,
        userId: session.userId,
        channel: 'TELEFONO',
        summary: `[Power Dialer] Esito: ${outcome}${notes ? ` — ${notes}` : ''}`,
        outcome,
      },
    });

    if (outcome === 'RICHIAMARE') {
      await prisma.contact.update({
        where: { id: contactId },
        data: { nextActivityAt: new Date(Date.now() + 2 * 86400000) },
      });
    }

    if (stageCode) {
      const stage = await prisma.dealStage.findUnique({ where: { code: stageCode } });
      if (stage) {
        const existingDeal = await prisma.deal.findFirst({
          where: { contactId, pipelineType: 'VENDITORI' },
        });
        if (existingDeal) {
          await prisma.deal.update({
            where: { id: existingDeal.id },
            data: { stageId: stage.id, lastActivity: new Date() },
          });
        } else {
          const contact = await prisma.contact.findUnique({ where: { id: contactId } });
          await prisma.deal.create({
            data: {
              title: `Acquisizione ${contact?.firstName || ''} ${contact?.lastName || ''}`.trim(),
              pipelineType: 'VENDITORI',
              stageId: stage.id,
              contactId,
              userId: session.userId,
              notes: notes || null,
            },
          });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore registrazione chiamata' }, { status: 500 });
  }
}
