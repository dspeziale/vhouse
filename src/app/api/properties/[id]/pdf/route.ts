import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { valueProperty } from '@/lib/valuation';
import { strPotential } from '@/lib/str-potential';
import { buildPropertyPdf } from '@/lib/property-pdf';

export const maxDuration = 60;

/** Scheda immobile in PDF. `?cliente=1`: versione per il cliente (senza contatti, score, note e link ai portali). */
export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth();
    const { id } = await context.params;
    const client = new URL(req.url).searchParams.get('cliente') === '1';
    const property = await prisma.property.findUnique({
      where: { id },
      include: {
        features: true,
        location: true,
        listings: { include: { source: { select: { name: true } } } },
        priceHistory: { orderBy: { recordedAt: 'desc' } },
        ownerContact: { select: { firstName: true, lastName: true, phone: true, email: true } },
      },
    });
    if (!property) return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });

    const [valuation, str] = await Promise.all([valueProperty(property).catch(() => null), strPotential(property).catch(() => null)]);
    const bytes = await buildPropertyPdf(property, {
      valuation,
      str,
      client,
      generatedBy: session.name || session.email,
      version: process.env.NEXT_PUBLIC_APP_VERSION,
    });
    const slug =
      property.title
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60)
        .toLowerCase() || 'immobile';
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="scheda-${slug}${client ? '-cliente' : ''}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('[pdf scheda]', err);
    return NextResponse.json({ error: 'Errore nella creazione del PDF' }, { status: 500 });
  }
}
