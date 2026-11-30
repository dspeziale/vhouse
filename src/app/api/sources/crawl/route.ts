import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { crawlAuthorizedSite, getAllowedDomains } from '@/lib/connectors/web-crawler';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import { CONNECTOR_DEFINITIONS } from '@/lib/connectors/registry';

export const maxDuration = 600;

/**
 * Stato dei crawl in background (modalità async): il crawling di un sito può durare diversi minuti,
 * più del timeout dei proxy (es. Coolify/Traefik). Con { async: true } la richiesta risponde subito
 * e l'avanzamento si legge con GET /api/sources/crawl.
 */
interface CrawlJob {
  url: string;
  maxPages?: number;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  startedAt: string;
  finishedAt?: string;
  message?: string;
  summary?: { created: number; updated: number; merged: number; errors: number; fetched: number };
  pagesVisited?: number;
  itemsFound?: number;
}

const jobState = globalThis as unknown as { __crawlJobs?: { current: CrawlJob | null; history: CrawlJob[] } };
const jobs = (jobState.__crawlJobs ??= { current: null, history: [] });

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

async function runCrawl(url: string, maxPages: number | undefined, dryRun: boolean, userId: string) {
  const source = await ensureCrawlerSource();
  const result = await crawlAuthorizedSite(url.trim(), { maxPages });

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
    return { blocked: result.blocked, message, items: [], ...crawlInfo };
  }

  if (dryRun) {
    return {
      blocked: false,
      items: result.items,
      message: `Trovati ${result.items.length} immobili su ${result.pagesVisited} pagine (anteprima, nulla salvato).${result.reason ? ' ' + result.reason : ''}${warningText}`,
      ...crawlInfo,
    };
  }

  const summary = await ingestPropertiesForSource('web-crawler', result.items, userId);

  await logAudit({
    userId,
    action: 'WEB_CRAWL_IMPORT',
    entityType: 'SOURCE',
    entityId: source.id,
    details: { url, ...summary, pagesVisited: result.pagesVisited },
  });

  return {
    blocked: false,
    summary,
    items: result.items,
    message: `Crawling completato su ${result.pagesVisited} pagine: ${summary.created} creati, ${summary.updated} aggiornati, ${summary.merged} deduplicati.${result.reason ? ' ' + result.reason : ''}${warningText}`,
    ...crawlInfo,
  };
}

export async function GET() {
  try {
    await requireAuth();
    return NextResponse.json({
      allowedDomains: getAllowedDomains(),
      currentJob: jobs.current,
      recentJobs: jobs.history.slice(0, 20),
    });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { url, maxPages, dryRun, async: runAsync } = await req.json();

    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'URL mancante' }, { status: 400 });
    }
    const pages = typeof maxPages === 'number' ? maxPages : undefined;

    if (runAsync) {
      if (jobs.current) {
        return NextResponse.json(
          { error: `Crawling già in corso su ${jobs.current.url}`, currentJob: jobs.current },
          { status: 409 }
        );
      }
      const job: CrawlJob = { url, maxPages: pages, status: 'RUNNING', startedAt: new Date().toISOString() };
      jobs.current = job;
      void runCrawl(url, pages, Boolean(dryRun), session.userId)
        .then((r) => {
          job.status = 'DONE';
          job.message = r.message;
          job.summary = 'summary' in r ? r.summary : undefined;
          job.pagesVisited = r.pagesVisited;
          job.itemsFound = r.items.length;
        })
        .catch((err) => {
          console.error('[crawl async] error:', err);
          job.status = 'FAILED';
          job.message = err instanceof Error ? err.message : String(err);
        })
        .finally(() => {
          job.finishedAt = new Date().toISOString();
          jobs.history.unshift(job);
          jobs.history.length = Math.min(jobs.history.length, 50);
          jobs.current = null;
        });
      return NextResponse.json({ started: true, job }, { status: 202 });
    }

    return NextResponse.json(await runCrawl(url, pages, Boolean(dryRun), session.userId));
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/sources/crawl error:', err);
    return NextResponse.json({ error: 'Errore durante il crawling' }, { status: 500 });
  }
}
