import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getAllowedDomains } from '@/lib/connectors/web-crawler';
import { jobs, runCrawl, type CrawlJob } from '@/lib/connectors/crawl-runner';

export const maxDuration = 600;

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
