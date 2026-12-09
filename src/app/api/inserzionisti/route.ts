import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { advertiserKey } from '@/lib/bait';
import { CHEAP_PCT, advertiserStats, advertiserWhere, loadAdvertiserFlags } from '@/lib/advertisers';

const fail = (err: unknown) => {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
  console.error('/api/inserzionisti', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
};

/**
 * Inserzionisti con annunci in vendita: quanti e quanti molto sotto il mercato della zona.
 * ?key=… restituisce gli annunci di uno di loro.
 * Filtri: q, min (annunci minimi), tipo (sospetti | esclusi | affidabili | tutti), sort (sospetto | annunci | sotto), page.
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
    const sp = new URL(req.url).searchParams;
    const [rows, flags] = await Promise.all([advertiserStats(sp.get('refresh') === 'true'), prisma.advertiserFlag.findMany()]);
    const flagBy = new Map(flags.map((f) => [f.key, f]));

    // annunci di un inserzionista
    const key = sp.get('key');
    if (key) {
      const row = rows.find((r) => r.key === key) || (() => {
        const f = flagBy.get(key);
        return f ? { key, phones: f.phones, names: f.names } : null;
      })();
      if (!row) return NextResponse.json({ items: [] });
      const props = await prisma.property.findMany({
        where: { ...advertiserWhere(row), contractType: 'VENDITA', status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] } },
        select: {
          id: true, title: true, price: true, surfaceSqm: true, pricePerSqm: true, quartiere: true, comune: true, omiZone: true,
          zoneDeviationPct: true, zoneAvgSqm: true, daysOnMarket: true, images: true, advertiserName: true, advertiserPhone: true, latestScore: true,
        },
        orderBy: [{ zoneDeviationPct: { sort: 'asc', nulls: 'last' } }],
        take: 500,
      });
      const items = props
        .filter((p) => advertiserKey(p) === key)
        .map((p) => ({
          id: p.id, title: p.title, price: p.price, surfaceSqm: p.surfaceSqm, pricePerSqm: p.pricePerSqm, quartiere: p.quartiere, comune: p.comune,
          omiZone: p.omiZone, zoneDeviationPct: p.zoneDeviationPct, zoneAvgSqm: p.zoneAvgSqm, daysOnMarket: p.daysOnMarket, latestScore: p.latestScore,
          image: p.images[0] || null, cheap: p.zoneDeviationPct != null && p.zoneDeviationPct <= CHEAP_PCT,
        }));
      return NextResponse.json({ items });
    }

    const q = (sp.get('q') || '').toLowerCase().trim();
    const min = Math.max(1, Number(sp.get('min')) || 4);
    const tipo = sp.get('tipo') || 'sospetti';
    const sort = sp.get('sort') || 'sospetto';
    const page = Math.max(1, Number(sp.get('page')) || 1);
    const SIZE = 50;

    const suspicious = (r: (typeof rows)[number]) => r.total >= 4 && r.cheap / r.total >= 0.4;
    const withFlag = rows.map((r) => ({ ...r, status: (flagBy.get(r.key)?.status as string | undefined) || null, note: flagBy.get(r.key)?.note || null }));
    // inserzionisti esclusi che oggi non hanno annunci attivi: restano visibili per poterli riammettere
    for (const f of flags) {
      if (!rows.some((r) => r.key === f.key))
        withFlag.push({
          key: f.key, name: f.label, phone: f.phones[0] || null, total: 0, cheap: 0, under10: 0, cheapPct: 0, medianDeviation: null, medianDays: null,
          zones: 0, topZones: [], names: f.names, phones: f.phones, status: f.status, note: f.note,
        });
    }
    const list = withFlag.filter((r) => {
      if (q && !`${r.name} ${r.names.join(' ')} ${r.phones.join(' ')}`.toLowerCase().includes(q)) return false;
      if (tipo === 'esclusi') return r.status === 'ESCLUSO';
      if (tipo === 'affidabili') return r.status === 'AFFIDABILE';
      if (r.total < min) return false;
      if (tipo === 'sospetti') return suspicious(r);
      return true;
    });
    const sorters: Record<string, (a: (typeof list)[number], b: (typeof list)[number]) => number> = {
      sospetto: (a, b) => b.cheapPct - a.cheapPct || b.cheap - a.cheap,
      annunci: (a, b) => b.total - a.total,
      sotto: (a, b) => b.cheap - a.cheap || b.cheapPct - a.cheapPct,
    };
    list.sort(sorters[sort] || sorters.sospetto);
    const summary = {
      advertisers: rows.filter((r) => r.total >= min).length,
      suspicious: rows.filter(suspicious).length,
      suspiciousListings: rows.filter(suspicious).reduce((s, r) => s + r.total, 0),
      excluded: flags.filter((f) => f.status === 'ESCLUSO').length,
      excludedListings: withFlag.filter((r) => r.status === 'ESCLUSO').reduce((s, r) => s + r.total, 0),
      trusted: flags.filter((f) => f.status === 'AFFIDABILE').length,
    };
    return NextResponse.json({ items: list.slice((page - 1) * SIZE, page * SIZE), total: list.length, page, pageSize: SIZE, summary });
  } catch (err) {
    return fail(err);
  }
}

/** Segna un inserzionista: { key, status: 'ESCLUSO' | 'AFFIDABILE' | null, note? } (null = togli il segno). */
export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const body = (await req.json().catch(() => ({}))) as { key?: string; status?: string | null; note?: string };
    const key = String(body.key || '');
    if (!/^[tn]:.{3,}$/.test(key)) return NextResponse.json({ error: 'Inserzionista non valido' }, { status: 400 });
    const status = body.status === 'ESCLUSO' || body.status === 'AFFIDABILE' ? body.status : null;
    if (!status) {
      await prisma.advertiserFlag.deleteMany({ where: { key } });
    } else {
      const row = (await advertiserStats()).find((r) => r.key === key);
      const prev = await prisma.advertiserFlag.findUnique({ where: { key } });
      if (!row && !prev) return NextResponse.json({ error: 'Inserzionista non trovato' }, { status: 404 });
      // telefoni e nomi: quelli già salvati più quelli di oggi (così si riconoscono anche gli annunci nuovi)
      const phones = [...new Set([...(prev?.phones || []), ...(row?.phones || [])])];
      const names = [...new Set([...(prev?.names || []), ...(row?.names || [])])];
      const data = { label: row?.name || prev?.label || key.slice(2), status, phones, names, note: body.note?.slice(0, 500) ?? prev?.note ?? null };
      await prisma.advertiserFlag.upsert({ where: { key }, create: { key, ...data, createdBy: session.userId }, update: data });
    }
    await loadAdvertiserFlags(true);
    await logAudit({ userId: session.userId, action: status ? `ADVERTISER_${status}` : 'ADVERTISER_CLEAR', entityType: 'Advertiser', entityId: key, details: { status } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
