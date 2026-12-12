import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { classifyExits } from '@/lib/exit-outcome';
import { getOmiZone } from '@/lib/omi-zones';
import { valueProperty, valueRental, type Valuation } from '@/lib/valuation';
import { EXPIRED_MANDATE_BANDS, expiredMandate } from '@/lib/expired-mandate';

const SELECT = {
  id: true,
  title: true,
  price: true,
  surfaceSqm: true,
  comune: true,
  quartiere: true,
  omiZone: true,
  rooms: true,
  pricePerSqm: true,
  propertyType: true,
  contractType: true,
  advertiserType: true,
  advertiserName: true,
  advertiserPhone: true,
  portal: true,
  daysOnMarket: true,
  publishedAt: true,
  removedAt: true,
  relistCount: true,
  lastRelistedAt: true,
  status: true,
  images: true,
  ownerContactId: true,
  soldAt: true,
  soldPrice: true,
  exitOutcome: true,
  exitScore: true,
  exitReasons: true,
  priceHistory: { select: { price: true }, orderBy: { recordedAt: 'asc' as const }, take: 1 },
  // per la valutazione (tre barre, come sugli immobili attivi)
  condition: true,
  floor: true,
  energyClass: true,
  locationId: true,
  latitude: true,
  longitude: true,
  description: true,
  isAddressVerified: true,
  features: true,
  location: { select: { omiMinSqm: true, omiMaxSqm: true, omiSemester: true, name: true } },
} satisfies Prisma.PropertySelect;

const PAGE = 24;
const TABS = {
  invenduti: { exitOutcome: 'PROBABILE_INVENDUTO' },
  venduti: { exitOutcome: { in: ['VENDUTO', 'PROBABILE_VENDUTO'] } },
  incerti: { exitOutcome: 'INCERTO' },
} satisfies Record<string, Prisma.PropertyWhereInput>;
type Tab = keyof typeof TABS | 'ripubblicati' | 'tutti' | 'zone';

/**
 * Immobili ritirati dal mercato, divisi per esito: NON venduti (proprietari che non sono riusciti a vendere,
 * facili da prendere), venduti (e perché), incerti; più i ripubblicati dopo un ritiro (i "furbetti").
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    // data di ritiro per gli immobili ritirati prima che venisse registrata
    await prisma.$executeRaw`UPDATE properties SET removed_at = COALESCE(last_verified_at, updated_at) WHERE status = 'REMOVED' AND removed_at IS NULL`;
    // giorni online dei ritirati: dalla pubblicazione al ritiro (non fino a oggi)
    await prisma.$executeRaw`UPDATE properties SET days_on_market = GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (removed_at - published_at)) / 86400))::int
      WHERE status = 'REMOVED' AND removed_at IS NOT NULL AND days_on_market <> GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (removed_at - published_at)) / 86400))::int`;

    const url = new URL(req.url);
    const sp = url.searchParams;
    const days = Math.min(Math.max(Number(sp.get('days')) || 365, 1), 1095);
    const tab = (['invenduti', 'venduti', 'incerti', 'ripubblicati', 'tutti', 'zone'].includes(sp.get('tab') || '') ? sp.get('tab') : 'invenduti') as Tab;
    const onlyPrivate = sp.get('privati') === 'true';
    // solo incarichi scaduti: agenzie uscite dopo circa 90, 120 o 180 giorni online
    const onlyExpired = sp.get('scaduti') === 'true';
    const contract = sp.get('contratto') === 'AFFITTO' ? 'AFFITTO' : sp.get('contratto') === 'TUTTI' ? undefined : 'VENDITA';
    const q = (sp.get('q') || '').trim();
    const minPrice = Number(sp.get('min')) || 0;
    const maxPrice = Number(sp.get('max')) || 0;
    const sort = sp.get('sort') || 'recenti';
    const page = Math.max(1, Number(sp.get('page')) || 1);
    const since = new Date(Date.now() - days * 86400000);

    const common: Prisma.PropertyWhereInput = {
      isDemoData: false,
      ...(onlyPrivate ? { advertiserType: 'PRIVATO' } : {}),
      ...(onlyExpired ? { advertiserType: 'AGENZIA' as const, AND: [{ OR: EXPIRED_MANDATE_BANDS.map(([, gte, lte]) => ({ daysOnMarket: { gte, lte } })) }] } : {}),
      ...(contract ? { contractType: contract } : {}),
      ...(minPrice || maxPrice ? { price: { ...(minPrice ? { gte: minPrice } : {}), ...(maxPrice ? { lte: maxPrice } : {}) } } : {}),
      ...(q
        ? {
            OR: [
              { comune: { contains: q, mode: 'insensitive' } },
              { quartiere: { contains: q, mode: 'insensitive' } },
              { title: { contains: q, mode: 'insensitive' } },
              { omiZone: { equals: q.toUpperCase() } },
            ],
          }
        : {}),
    };
    const removedWhere: Prisma.PropertyWhereInput = { ...common, status: 'REMOVED', removedAt: { gte: since } };
    const relistWhere: Prisma.PropertyWhereInput = { ...common, relistCount: { gt: 0 }, lastRelistedAt: { gte: since } };
    const where: Prisma.PropertyWhereInput =
      tab === 'ripubblicati' ? relistWhere : tab === 'tutti' || tab === 'zone' ? removedWhere : { ...removedWhere, ...TABS[tab] };

    const orderBy: Prisma.PropertyOrderByWithRelationInput[] =
      tab === 'ripubblicati'
        ? [{ lastRelistedAt: 'desc' }]
        : sort === 'prezzo'
          ? [{ price: 'asc' }]
          : sort === 'giorni'
            ? [{ daysOnMarket: 'desc' }]
            : sort === 'esito'
              ? [{ exitScore: tab === 'venduti' ? 'desc' : 'asc' }, { removedAt: 'desc' }]
              : [{ removedAt: 'desc' }];

    const [items, total, groups, relisted, zoneGroups] = await Promise.all([
      tab === 'zone' ? Promise.resolve([]) : prisma.property.findMany({ where, select: SELECT, orderBy, skip: (page - 1) * PAGE, take: PAGE }),
      tab === 'zone' ? Promise.resolve(0) : prisma.property.count({ where }),
      prisma.property.groupBy({ by: ['exitOutcome'], where: removedWhere, _count: { _all: true }, _avg: { pricePerSqm: true, daysOnMarket: true } }),
      prisma.property.count({ where: relistWhere }),
      // per zona OMI: quanti venduti e non venduti, e a che prezzo e in quanto tempo
      tab === 'zone'
        ? prisma.property.groupBy({
            by: ['omiZone', 'exitOutcome'],
            where: { ...removedWhere, omiZone: { not: null }, exitOutcome: { not: null } },
            _count: { _all: true },
            _avg: { pricePerSqm: true, daysOnMarket: true },
          })
        : Promise.resolve([]),
    ]);
    const zones = new Map<string, { zone: string; name: string | null; venduti: number; certi: number; invenduti: number; incerti: number; sqmV: number | null; sqmI: number | null; daysV: number | null; daysI: number | null }>();
    const acc = new Map<string, { sv: number; nv: number; dv: number; si: number; ni: number; di: number }>();
    for (const r of zoneGroups) {
      const k = r.omiZone!;
      const z = zones.get(k) ?? { zone: k, name: getOmiZone(k)?.quartiere || getOmiZone(k)?.name || null, venduti: 0, certi: 0, invenduti: 0, incerti: 0, sqmV: null, sqmI: null, daysV: null, daysI: null };
      const a = acc.get(k) ?? { sv: 0, nv: 0, dv: 0, si: 0, ni: 0, di: 0 };
      const cnt = r._count._all;
      if (r.exitOutcome === 'VENDUTO' || r.exitOutcome === 'PROBABILE_VENDUTO') {
        z.venduti += cnt;
        if (r.exitOutcome === 'VENDUTO') z.certi += cnt;
        a.sv += (r._avg.pricePerSqm ?? 0) * cnt;
        a.dv += (r._avg.daysOnMarket ?? 0) * cnt;
        a.nv += cnt;
      } else if (r.exitOutcome === 'PROBABILE_INVENDUTO') {
        z.invenduti += cnt;
        a.si += (r._avg.pricePerSqm ?? 0) * cnt;
        a.di += (r._avg.daysOnMarket ?? 0) * cnt;
        a.ni += cnt;
      } else z.incerti += cnt;
      zones.set(k, z);
      acc.set(k, a);
    }
    for (const [k, z] of zones) {
      const a = acc.get(k)!;
      if (a.nv) [z.sqmV, z.daysV] = [Math.round(a.sv / a.nv), Math.round(a.dv / a.nv)];
      if (a.ni) [z.sqmI, z.daysI] = [Math.round(a.si / a.ni), Math.round(a.di / a.ni)];
    }
    const zoneList = [...zones.values()].sort((a, b) => b.invenduti - a.invenduti || b.venduti - a.venduti);
    const g = (o: string | null) => groups.find((x) => x.exitOutcome === o);
    const sum = (os: (string | null)[]) => os.reduce((a, o) => a + (g(o)?._count._all ?? 0), 0);
    const avg = (os: string[], k: 'pricePerSqm' | 'daysOnMarket') => {
      let n = 0;
      let s = 0;
      for (const o of os) {
        const x = g(o);
        if (x?._avg[k] != null) {
          n += x._count._all;
          s += x._avg[k]! * x._count._all;
        }
      }
      return n ? Math.round(s / n) : null;
    };

    // valutazione di ogni ritirato della pagina: vendite OMI, prezzi reali e annunci attivi; locazioni OMI, accordo e annunci
    const deedCache = new Map<string, number[]>();
    const valuations: (Valuation | null)[] = [];
    for (const p of items) {
      valuations.push(
        await (p.contractType === 'AFFITTO' ? valueRental(p) : valueProperty(p, { deedCache })).catch(() => null)
      );
    }
    return NextResponse.json({
      tab,
      days,
      page,
      pageSize: PAGE,
      total: tab === 'zone' ? zoneList.length : total,
      ...(tab === 'zone' ? { zones: zoneList } : {}),
      counts: {
        invenduti: sum(['PROBABILE_INVENDUTO']),
        venduti: sum(['VENDUTO', 'PROBABILE_VENDUTO']),
        vendutiCerti: sum(['VENDUTO']),
        incerti: sum(['INCERTO']),
        tutti: groups.reduce((a, x) => a + x._count._all, 0),
        ripubblicati: relisted,
      },
      // confronto tra chi ha venduto e chi no (stessi filtri)
      compare: {
        venduti: { sqm: avg(['VENDUTO', 'PROBABILE_VENDUTO'], 'pricePerSqm'), days: avg(['VENDUTO', 'PROBABILE_VENDUTO'], 'daysOnMarket') },
        invenduti: { sqm: avg(['PROBABILE_INVENDUTO'], 'pricePerSqm'), days: avg(['PROBABILE_INVENDUTO'], 'daysOnMarket') },
      },
      items: items.map((p, i) => {
        const first = p.priceHistory[0]?.price ?? p.price;
        return {
          ...p,
          images: p.images.slice(0, 1),
          priceHistory: undefined,
          description: undefined,
          features: undefined,
          location: undefined,
          valuation: valuations[i],
          expiredMandate: expiredMandate(p),
          firstPrice: first,
          dropPct: first > p.price ? Math.round(((first - p.price) / first) * 1000) / 10 : 0,
        };
      }),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('[ritirati]', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

/** Ricalcolo dell'esito di tutti i ritirati (amministratori). */
export async function POST() {
  try {
    await requireAuth(['ADMIN']);
    const r = await classifyExits();
    return NextResponse.json(r);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('[ritirati] ricalcolo', err);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
