import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { parsePaging } from '@/lib/paging';
import { applySale, matchDeeds } from '@/lib/deeds/match';
import { HOUSE_DEED, HOUSE_ONLY_DEED, HOUSE_WITH_PERTINENCE_DEED, PERTINENCE_DEED, deedPertinences } from '@/lib/deeds/kind';

const median = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
};

/**
 * Valore stimato di box/posti auto (C06) e cantine (C02). Negli atti raccolti dall'Agenzia la pertinenza non è
 * mai venduta da sola: è nello stesso atto e nello stesso prezzo della casa. Stima: prezzo dell'atto meno la casa
 * valutata al €/m² mediano degli atti di sola casa della stessa zona OMI (zone con almeno 20 atti di sola casa).
 * Mediana per zona (almeno 10 atti) e per tutta Roma. Ricalcolata al massimo una volta l'ora.
 */
let pertCache: { at: number; data: unknown } | null = null;
async function pertinencePrices() {
  if (pertCache && Date.now() - pertCache.at < 3600000) return pertCache.data;
  const since = new Date(Date.now() - 24 * 31 * 86400000);
  const rows = await prisma.saleDeed.findMany({
    where: { AND: [HOUSE_DEED, { deedDate: { gte: since }, omiZone: { not: null }, surfaceSqm: { gt: 15 }, price: { gt: 10000 } }] },
    select: { omiZone: true, zone: true, price: true, surfaceSqm: true, notes: true },
  });
  const houseSqm = new Map<string, number[]>();
  const quartiere = new Map<string, string>();
  const mixed: { zone: string; cat: string; mq: number | null; price: number; sqm: number }[] = [];
  for (const r of rows) {
    const z = r.omiZone!;
    if (r.zone && !quartiere.has(z)) quartiere.set(z, r.zone);
    const per = deedPertinences(r.notes);
    if (!per.length) (houseSqm.get(z) || houseSqm.set(z, []).get(z)!).push(r.price / r.surfaceSqm!);
    // una sola casa e una sola pertinenza: la differenza è attribuibile a quella pertinenza
    else if (per.length === 1 && ((r.notes || '').match(/RES /g) || []).length === 1) mixed.push({ zone: z, cat: per[0].cat, mq: per[0].mq, price: r.price, sqm: r.surfaceSqm! });
  }
  const zoneSqm = new Map([...houseSqm].filter(([, v]) => v.length >= 20).map(([z, v]) => [z, median(v)!]));
  const data = (['C06', 'C02'] as const).map((cat) => {
    const list = mixed.filter((m) => m.cat === cat && zoneSqm.has(m.zone)).map((m) => ({ ...m, value: m.price - zoneSqm.get(m.zone)! * m.sqm }));
    const byZone = new Map<string, typeof list>();
    for (const m of list) (byZone.get(m.zone) || byZone.set(m.zone, []).get(m.zone)!).push(m);
    const zones = [...byZone]
      .filter(([, v]) => v.length >= 10)
      .map(([zone, v]) => ({ zone, quartiere: quartiere.get(zone) || null, count: v.length, value: median(v.map((m) => m.value)), medianSqm: median(v.filter((m) => m.mq).map((m) => m.mq!)) }))
      .sort((a, b) => b.count - a.count);
    return { cat, months: 24, count: list.length, value: median(list.map((m) => m.value)), medianSqm: median(list.filter((m) => m.mq).map((m) => m.mq!)), zones };
  });
  pertCache = { at: Date.now(), data };
  return data;
}

const SORTS = ['deedDate', 'price', 'pricePerSqm', 'surfaceSqm', 'matchScore', 'address'] as const;

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
  console.error('/api/deeds error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

function whereFrom(params: URLSearchParams): Prisma.SaleDeedWhereInput {
  const where: Prisma.SaleDeedWhereInput = {};
  const status = params.get('status');
  if (status === 'MATCHED') where.matchStatus = { in: ['AUTO', 'CONFIRMED'] };
  else if (status && ['AUTO', 'REVIEW', 'CONFIRMED', 'REJECTED', 'NONE'].includes(status)) where.matchStatus = status;
  const month = params.get('month'); // 2026-09
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    where.deedDate = { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
  }
  const q = params.get('q')?.trim();
  if (q) where.OR = [{ address: { contains: q, mode: 'insensitive' } }, { zone: { contains: q, mode: 'insensitive' } }, { cap: q }, { comune: { contains: q, mode: 'insensitive' } }];
  const batch = params.get('batch');
  if (batch) where.importBatch = batch;
  // tipo di atto: case (A), case con box/cantina nello stesso atto, solo pertinenze (C06 box/posto auto, C02 cantina)
  const tipo = params.get('tipo');
  const kind =
    tipo === 'CASE' ? HOUSE_DEED
    : tipo === 'SOLO_CASA' ? HOUSE_ONLY_DEED
    : tipo === 'CASA_PERTINENZE' ? HOUSE_WITH_PERTINENCE_DEED
    : tipo === 'PERTINENZE' ? PERTINENCE_DEED
    : tipo === 'BOX' ? { AND: [HOUSE_DEED, { notes: { contains: 'PER C06' } }] }
    : tipo === 'CANTINE' ? { AND: [HOUSE_DEED, { notes: { contains: 'PER C02' } }] }
    : null;
  return kind ? { AND: [where, kind] } : where;
}

/**
 * Elenco atti paginato, con i conteggi per stato, i mesi caricati e il confronto per zona tra
 * €/mq venduto (atti) e €/mq richiesto (annunci in vendita attivi).
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const params = new URL(req.url).searchParams;
    const paging = parsePaging(params, SORTS, 'deedDate');
    const where = whereFrom(params);

    const [rows, total, byStatus, months, batches, kindHouse, kindMixed, kindPert, pertinences] = await Promise.all([
      prisma.saleDeed.findMany({
        where,
        orderBy: [{ [paging.sort]: paging.sort === 'deedDate' || paging.sort === 'price' ? paging.dir : { sort: paging.dir, nulls: 'last' } }, { id: 'asc' }] as Prisma.SaleDeedOrderByWithRelationInput[],
        skip: paging.skip,
        take: paging.pageSize,
        include: {
          property: { select: { id: true, title: true, price: true, surfaceSqm: true, status: true, quartiere: true, images: true, publishedAt: true } },
        },
      }),
      prisma.saleDeed.count({ where }),
      prisma.saleDeed.groupBy({ by: ['matchStatus'], _count: { _all: true } }),
      prisma.$queryRaw<{ month: string; n: bigint }[]>`SELECT to_char(deed_date, 'YYYY-MM') AS month, COUNT(*) AS n FROM sale_deeds GROUP BY 1 ORDER BY 1 DESC LIMIT 36`,
      prisma.saleDeed.groupBy({ by: ['importBatch', 'fileName'], _count: { _all: true }, _max: { createdAt: true }, orderBy: { _max: { createdAt: 'desc' } }, take: 12 }),
      prisma.saleDeed.count({ where: HOUSE_ONLY_DEED }),
      prisma.saleDeed.count({ where: HOUSE_WITH_PERTINENCE_DEED }),
      prisma.saleDeed.count({ where: PERTINENCE_DEED }),
      pertinencePrices(),
    ]);
    const counts: Record<string, number> = Object.fromEntries(byStatus.map((s) => [s.matchStatus, s._count._all]));
    counts.total = byStatus.reduce((n, s) => n + s._count._all, 0);

    // sconto medio sul prezzo richiesto negli abbinamenti certi
    const matched = await prisma.saleDeed.findMany({
      where: { matchStatus: { in: ['AUTO', 'CONFIRMED'] }, propertyId: { not: null } },
      select: { price: true, property: { select: { price: true } } },
    });
    const discounts = matched.filter((m) => m.property && m.property.price > 0).map((m) => (m.price - m.property!.price) / m.property!.price);
    const avgDiscountPct = discounts.length ? Math.round((discounts.reduce((a, b) => a + b, 0) / discounts.length) * 1000) / 10 : null;

    return NextResponse.json({
      rows: rows.map((r) => ({ ...r, pertinences: deedPertinences(r.notes) })),
      kinds: { casa: kindHouse, casaPertinenze: kindMixed, pertinenze: kindPert },
      pertinencePrices: pertinences,
      total,
      counts,
      months: months.map((m) => ({ month: m.month, count: Number(m.n) })),
      batches: batches.map((b) => ({ batch: b.importBatch, fileName: b.fileName, count: b._count._all, createdAt: b._max.createdAt })),
      avgDiscountPct,
      matchedWithAsking: discounts.length,
    });
  } catch (err) {
    return fail(err);
  }
}

/** Ricalcola gli abbinamenti degli atti non ancora decisi (es. dopo l'arrivo di nuovi annunci). */
export async function PUT() {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    // solo atti con via o CAP: quelli senza indirizzo (valori dichiarati AdE) sono prezzi di zona
    const ids = (
      await prisma.saleDeed.findMany({
        where: { matchStatus: { in: ['NONE', 'REVIEW', 'AUTO'] }, OR: [{ street: { not: null } }, { cap: { not: null } }] },
        select: { id: true },
      })
    ).map((d) => d.id);
    const result = await matchDeeds(ids);
    await logAudit({ userId: session.userId, action: 'REMATCH_DEEDS', entityType: 'SALE_DEED', details: { ...result, checked: ids.length } });
    return NextResponse.json({ checked: ids.length, ...result });
  } catch (err) {
    return fail(err);
  }
}

/** Elimina un intero caricamento (?batch=…), per esempio un file caricato per errore. */
export async function DELETE(req: Request) {
  try {
    const session = await requireAuth(['ADMIN']);
    const batch = new URL(req.url).searchParams.get('batch');
    if (!batch) return NextResponse.json({ error: 'Indica il caricamento' }, { status: 400 });
    const linked = await prisma.saleDeed.findMany({ where: { importBatch: batch, matchStatus: { in: ['AUTO', 'CONFIRMED'] }, propertyId: { not: null } }, select: { propertyId: true } });
    for (const l of linked) await applySale(l.propertyId!, null);
    const r = await prisma.saleDeed.deleteMany({ where: { importBatch: batch } });
    await logAudit({ userId: session.userId, action: 'DELETE_DEED_BATCH', entityType: 'SALE_DEED', details: { batch, deleted: r.count } });
    return NextResponse.json({ deleted: r.count });
  } catch (err) {
    return fail(err);
  }
}
