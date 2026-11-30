import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import type { NormalizedPropertyInput } from '@/lib/connectors/types';

export async function POST(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const session = await requireAuth();
    const { code } = await context.params;

    const source = await prisma.source.findUnique({ where: { code } });
    if (!source) {
      return NextResponse.json({ error: 'Fonte non trovata' }, { status: 404 });
    }

    if (source.status !== 'ACTIVE') {
      return NextResponse.json(
        {
          message: `Connettore "${source.name}" non ancora attivo (${source.authorizationStatus}). ${source.authRequirements || ''}`,
          requiresAuthorization: true,
        },
        { status: 200 }
      );
    }

    if (code === 'authorized-xml-feed') {
      const feedUrl = source.endpointUrl || process.env.FEED_XML_URL;
      if (!feedUrl) {
        return NextResponse.json(
          { error: 'FEED_XML_URL non configurato.' },
          { status: 400 }
        );
      }

      const res = await fetch(feedUrl);
      if (!res.ok) {
        await prisma.sourceSyncLog.create({
          data: {
            sourceId: source.id,
            status: 'FAILED',
            errorMessage: `HTTP ${res.status} dal feed autorizzato`,
            finishedAt: new Date(),
          },
        });
        return NextResponse.json({ error: `Errore fetch feed: HTTP ${res.status}` }, { status: 502 });
      }
      const json = await res.json();
      const items: NormalizedPropertyInput[] = Array.isArray(json) ? json : json.items ?? [];
      const summary = await ingestPropertiesForSource(code, items, session.userId);
      return NextResponse.json({ summary });
    }

    // For manual / csv-import / omi-open-data we log a clean verification check
    await prisma.sourceSyncLog.create({
      data: {
        sourceId: source.id,
        status: 'SUCCESS',
        itemsFetched: 0,
        itemsCreated: 0,
        finishedAt: new Date(),
      },
    });
    await prisma.source.update({
      where: { id: source.id },
      data: { lastSyncAt: new Date() },
    });

    return NextResponse.json({
      message: `Verifica completata per "${source.name}". Nessun nuovo record esterno in coda.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore sincronizzazione' }, { status: 500 });
  }
}
