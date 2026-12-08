import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { STR_MARKET_KEY, strMarketStatus, syncStrMarket } from '@/lib/str-market-sync';

/** Stato dei dati di mercato degli affitti brevi (Inside Airbnb): città, data dell'estrazione, ultimo controllo. */
export async function GET() {
  try {
    await requireAuth(['ADMIN']);
    const row = await prisma.marketSnapshot.findUnique({ where: { key: STR_MARKET_KEY } });
    const data = (row?.data || {}) as { cities?: Record<string, { published?: string; snapshot?: string; homes?: number; zones?: object }> };
    const cities = Object.fromEntries(
      Object.entries(data.cities || {}).map(([c, v]) => [c, { published: v.published, snapshot: v.snapshot, homes: v.homes, zones: Object.keys(v.zones || {}).length }])
    );
    return NextResponse.json({ status: strMarketStatus(), checkedAt: row?.checkedAt ?? null, updatedAt: row?.updatedAt ?? null, cities });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED' || msg === 'FORBIDDEN') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

/** POST { force?: true } → controlla subito Inside Airbnb (in background). */
export async function POST(req: Request) {
  try {
    await requireAuth(['ADMIN']);
    const body = (await req.json().catch(() => ({}))) as { force?: boolean };
    if (strMarketStatus().running) return NextResponse.json({ started: false, reason: 'già in corso' }, { status: 409 });
    void syncStrMarket(Boolean(body.force)).catch((e) => console.error('[str-market]', e));
    return NextResponse.json({ started: true }, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED' || msg === 'FORBIDDEN') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
