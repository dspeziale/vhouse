import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { crawlAuthorizedSite, getAllowedDomains } from '@/lib/connectors/web-crawler';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import { CONNECTOR_DEFINITIONS } from '@/lib/connectors/registry';

export const maxDuration = 600;

async function ensureCrawlerSource() {
  const def = CONNECTOR_DEFINITIONS.find((d) => d.code === 'web-crawler')!;
  return prisma.source.upsert({
    where: { code: def.code },
    update: {
      authorizationStatus: def.authorizationStatus,
      authRequirements: def.authRequirements,
      status: def.defaultStatus,
    },
    create: {
      code: def.code,
      name: def.name,
      type: def.type,
      status: def.defaultStatus,
      authorizationStatus: def.authorizationStatus,
      authRequirements: def.authRequirements,
    },
  });
}

export async function GET() {
  try {
    await requireAuth();
    return NextResponse.json({ allowedDomains: getAllowedDomains() });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { url, maxPages, dryRun } = await req.json();

    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'URL mancante' }, { status: 400 });
    }

    const source = await ensureCrawlerSource();
    const result = await crawlAuthorizedSite(url.trim(), {
      maxPages: typeof maxPages === 'number' ? maxPages : undefined,
    });

    const warningText = result.warnings.length ? ' ' + result.warnings.join(' ') : '';
    const crawlInfo = {
      warnings: result.warnings,
      pagesVisited: result.pagesVisited,
      pagesDiscovered: result.pagesDiscovered,
      crawlDelayMs: result.crawlDelayMs,
      pages: result.pages,
    };

    if (result.blocked || result.items.length === 0) {
      const message =
        result.reason ||
        `Nessun immobile in vendita trovato su ${result.pagesVisited} pagine visitate (servono dati Schema.org/JSON o prezzo + mq nella scheda).${warningText}`;
      await prisma.sourceSyncLog.create({
        data: {
          sourceId: source.id,
          status: result.blocked ? 'SKIPPED' : 'SUCCESS',
          itemsFetched: 0,
          errorMessage: `${url} — ${message}`.slice(0, 500),
          finishedAt: new Date(),
        },
      });
      return NextResponse.json({ blocked: result.blocked, message, items: [], ...crawlInfo });
    }

    if (dryRun) {
      return NextResponse.json({
        blocked: false,
        items: result.items,
        message: `Trovati ${result.items.length} immobili su ${result.pagesVisited} pagine (anteprima, nulla salvato).${result.reason ? ' ' + result.reason : ''}${warningText}`,
        ...crawlInfo,
      });
    }

    const summary = await ingestPropertiesForSource('web-crawler', result.items, session.userId);

    await logAudit({
      userId: session.userId,
      action: 'WEB_CRAWL_IMPORT',
      entityType: 'SOURCE',
      entityId: source.id,
      details: { url, ...summary, pagesVisited: result.pagesVisited },
    });

    return NextResponse.json({
      blocked: false,
      summary,
      items: result.items,
      message: `Crawling completato su ${result.pagesVisited} pagine: ${summary.created} creati, ${summary.updated} aggiornati, ${summary.merged} deduplicati.${result.reason ? ' ' + result.reason : ''}${warningText}`,
      ...crawlInfo,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/sources/crawl error:', err);
    return NextResponse.json({ error: 'Errore durante il crawling' }, { status: 500 });
  }
}
