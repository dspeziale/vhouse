import { prisma } from '@/lib/prisma';
import { logAudit } from '@/lib/audit';
import { crawlAuthorizedSite, urlKey } from './web-crawler';
import { ingestPropertiesForSource } from './importer';
import { CONNECTOR_DEFINITIONS } from './registry';

/**
 * Stato dei crawl in background (modalità async): il crawling di un sito può durare diversi minuti,
 * più del timeout dei proxy (es. Coolify/Traefik). Con { async: true } la richiesta risponde subito
 * e l'avanzamento si legge con GET /api/sources/crawl.
 */
export interface CrawlJob {
  url: string;
  /** 'manual' = avviato da /fonti, 'refresh' = aggiornamento periodico */
  kind?: 'manual' | 'refresh';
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
export const jobs = (jobState.__crawlJobs ??= { current: null, history: [] });

export async function ensureCrawlerSource() {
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

export async function runCrawl(url: string, maxPages: number | undefined, dryRun: boolean, userId?: string, focus?: 'terreni') {
  const source = await ensureCrawlerSource();
  // schede dello stesso sito già viste negli ultimi 7 giorni: visitate per ultime (le altre prima)
  let recentlySeen: Set<string> | undefined;
  try {
    const host = new URL(url.trim()).hostname.replace(/^www\./, '');
    const rows = await prisma.propertyListing.findMany({
      where: { originalUrl: { contains: host }, lastSeenAt: { gte: new Date(Date.now() - 7 * 86400000) } },
      select: { originalUrl: true },
      take: 50000,
    });
    recentlySeen = new Set(rows.filter((r) => r.originalUrl).map((r) => urlKey(r.originalUrl!)));
  } catch {
    // senza archivio: ordine normale
  }
  const result = await crawlAuthorizedSite(url.trim(), { maxPages, focus, recentlySeen });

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

