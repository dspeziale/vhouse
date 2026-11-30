import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    await requireAuth();
    const { question } = await req.json();

    if (!question || typeof question !== 'string') {
      return NextResponse.json({ error: 'Domanda mancante' }, { status: 400 });
    }

    const q = question.toLowerCase();

    // Query real database context relevant to the question
    const [properties, contacts, appointments, opportunities] = await Promise.all([
      prisma.property.findMany({
        where: { status: { notIn: ['ARCHIVED', 'REMOVED'] } },
        include: { aiAnalyses: { orderBy: { analyzedAt: 'desc' }, take: 1 } },
      }),
      prisma.contact.findMany({
        include: { deals: { include: { stage: true } } },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.appointment.findMany({
        where: { startsAt: { gte: new Date() }, status: 'PROGRAMMATO' },
        include: { contact: true },
        orderBy: { startsAt: 'asc' },
      }),
      prisma.opportunity.findMany({
        where: { status: { in: ['NEW', 'ANALYZING'] } },
        include: { property: true },
        orderBy: { score: 'desc' },
      }),
    ]);

    const contextSummary: string[] = [];
    const matchedItems: Array<{ label: string; href: string; meta: string }> = [];

    // 1. Price budget extraction (e.g. "250.000", "300000")
    const budgetMatch = q.match(/(\d{2,3})[\.\s]?000/);
    const maxBudget = budgetMatch ? Number(budgetMatch[1]) * 1000 : null;

    if (q.includes('ribass') || q.includes('sces')) {
      const reduced = properties.filter((p) => p.status === 'PRICE_REDUCED');
      contextSummary.push(`Immobili con ribasso di prezzo rilevati nel database: ${reduced.length}.`);
      reduced.slice(0, 5).forEach((p) =>
        matchedItems.push({
          label: p.title,
          href: `/immobili/${p.id}`,
          meta: `€${p.price.toLocaleString('it-IT')} (${p.pricePerSqm} €/mq) — ${p.quartiere || p.comune}`,
        })
      );
    } else if (q.includes('economi') || q.includes('meno car')) {
      const byZone = new Map<string, { sum: number; count: number }>();
      for (const p of properties) {
        const z = p.quartiere || p.comune;
        const c = byZone.get(z) ?? { sum: 0, count: 0 };
        c.sum += p.pricePerSqm;
        c.count++;
        byZone.set(z, c);
      }
      const ranked = Array.from(byZone.entries())
        .map(([z, v]) => ({ z, avg: Math.round(v.sum / v.count), count: v.count }))
        .sort((a, b) => a.avg - b.avg);
      contextSummary.push(
        `Zone più economiche per prezzo richiesto medio al mq nel database: ${ranked
          .slice(0, 4)
          .map((r) => `${r.z} (€${r.avg.toLocaleString('it-IT')}/mq su ${r.count} immobili)`)
          .join(', ')}.`
      );
    } else if (q.includes('appuntament')) {
      contextSummary.push(`Appuntamenti programmati in agenda: ${appointments.length}.`);
      appointments.slice(0, 5).forEach((a) =>
        matchedItems.push({
          label: a.title,
          href: '/agenda',
          meta: `${new Date(a.startsAt).toLocaleString('it-IT')} — ${a.location || 'Roma'}`,
        })
      );
    } else if (q.includes('contatt') || q.includes('ricontatt')) {
      const toFollowUp = contacts.filter((c) => c.nextActivityAt || c.category === 'POTENZIALE_VENDITORE');
      contextSummary.push(`Contatti da seguire o ricontattare: ${toFollowUp.length}.`);
      toFollowUp.slice(0, 5).forEach((c) =>
        matchedItems.push({
          label: `${c.firstName} ${c.lastName} (${c.category})`,
          href: `/contatti/${c.id}`,
          meta: `${c.zoneOfInterest || 'Roma'} — ${c.phone || c.email || 'Nessun recapito'}`,
        })
      );
    } else if (q.includes('non ho ancora gestito') || q.includes('opportunit')) {
      const filtered = properties
        .filter((p) => (maxBudget ? p.price <= maxBudget : true))
        .sort((a, b) => (b.aiAnalyses[0]?.opportunityScore ?? 0) - (a.aiAnalyses[0]?.opportunityScore ?? 0));

      contextSummary.push(
        `Opportunità individuate nel database${maxBudget ? ` entro €${maxBudget.toLocaleString('it-IT')}` : ''}: ${filtered.length} immobili ordinati per Opportunity Score.`
      );
      if (opportunities.length > 0) {
        contextSummary.push(`Opportunità salvate ancora da gestire (stato NEW/ANALYZING): ${opportunities.length}.`);
      }
      filtered.slice(0, 5).forEach((p) =>
        matchedItems.push({
          label: p.title,
          href: `/immobili/${p.id}`,
          meta: `Score ${p.aiAnalyses[0]?.opportunityScore ?? 0}/100 • €${p.price.toLocaleString('it-IT')} • ${p.quartiere || p.comune}`,
        })
      );
    } else {
      // General / zone / budget / investor query
      const zoneNames = Array.from(new Set(properties.map((p) => p.quartiere).filter(Boolean) as string[]));
      const mentionedZone = zoneNames.find((z) => q.includes(z.toLowerCase()));
      const isTrilocale = q.includes('trilocale');

      let filtered = properties;
      if (mentionedZone) filtered = filtered.filter((p) => p.quartiere === mentionedZone);
      if (maxBudget) filtered = filtered.filter((p) => p.price <= maxBudget);
      if (isTrilocale) filtered = filtered.filter((p) => p.rooms === 3);

      if (filtered.length === 0) {
        contextSummary.push(
          `Nel database attuale non ci sono immobili sufficienti che soddisfano esattamente tutti i criteri richiesti (${mentionedZone || 'Roma'}${maxBudget ? `, budget €${maxBudget.toLocaleString('it-IT')}` : ''}).`
        );
      } else {
        const avgPrice = Math.round(filtered.reduce((a, b) => a + b.price, 0) / filtered.length);
        const avgSqm = Math.round(filtered.reduce((a, b) => a + b.pricePerSqm, 0) / filtered.length);
        contextSummary.push(
          `Trovati ${filtered.length} immobili nel database${mentionedZone ? ` a ${mentionedZone}` : ''}: prezzo richiesto medio €${avgPrice.toLocaleString('it-IT')} (€${avgSqm.toLocaleString('it-IT')}/mq).`
        );
        filtered.slice(0, 5).forEach((p) =>
          matchedItems.push({
            label: p.title,
            href: `/immobili/${p.id}`,
            meta: `€${p.price.toLocaleString('it-IT')} (${p.surfaceSqm} mq) — Score ${p.aiAnalyses[0]?.opportunityScore ?? 0}/100`,
          })
        );
      }
    }

    let answer = contextSummary.join(' ') + '\n\nNota: tutti i valori si riferiscono ai prezzi richiesti presenti nel database (inclusi eventuali dati demo contrassegnati) e non costituiscono prezzi effettivi di compravendita.';

    if (process.env.GEMINI_API_KEY) {
      try {
        const aiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Sei l'Assistente AI di ROMA REAL ESTATE INTELLIGENCE. Rispondi in italiano in modo conciso e professionale usando SOLO questi dati reali estratti dal database (non inventare altri dati):
Domanda agente: "${question}"
Dati estratti dal DB: ${contextSummary.join(' ')}
Elementi trovati: ${matchedItems.map((m) => `${m.label} (${m.meta})`).join('; ')}
Ricorda sempre di distinguere i prezzi richiesti dai prezzi di compravendita.`,
                    },
                  ],
                },
              ],
            }),
          }
        );
        if (aiRes.ok) {
          const data = await aiRes.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) answer = text.trim();
        }
      } catch {
        // fallback cleanly
      }
    }

    return NextResponse.json({ answer, items: matchedItems });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore assistente AI' }, { status: 500 });
  }
}
