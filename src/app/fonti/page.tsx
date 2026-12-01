'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import RefreshPanel from './RefreshPanel';
import ListingImportPanel from '@/components/ListingImportPanel';
import { PageHero, Panel, inputCls } from '@/components/crm/ui';
import DataTable from '@/components/DataTable';
import { Database, RefreshCw, ShieldAlert, CheckCircle2, Lock, Globe, Link2, Play } from 'lucide-react';

interface CrawlPreviewItem {
  externalId: string;
  title: string;
  price: number;
  surfaceSqm: number;
  quartiere?: string;
  comune: string;
  originalUrl?: string;
}

interface CrawlPageLog {
  url: string;
  status: number | null;
  itemsFound: number;
  note?: string;
}

interface SourceItem {
  id: string;
  code: string;
  name: string;
  type: string;
  status: string;
  authorizationStatus: string;
  authRequirements: string | null;
  syncFrequencyMins: number;
  lastSyncAt: string | null;
  importedCount: number;
  errorCount: number;
  lastError: string | null;
}

interface SyncLogItem {
  id: string;
  status: string;
  itemsFetched: number;
  itemsCreated: number;
  itemsUpdated: number;
  itemsMerged: number;
  errorMessage: string | null;
  startedAt: string;
  source: { name: string };
}

export default function FontiDatiPage() {
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedUrl, setFeedUrl] = useState('');
  const [parsingUrl, setParsingUrl] = useState(false);
  const [crawlUrl, setCrawlUrl] = useState('');
  const [crawlMaxPages, setCrawlMaxPages] = useState(25);
  const [crawling, setCrawling] = useState(false);
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [crawlItems, setCrawlItems] = useState<CrawlPreviewItem[]>([]);
  const [crawlPages, setCrawlPages] = useState<CrawlPageLog[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsReload, setLogsReload] = useState(0);

  async function load() {
    const res = await fetch('/api/sources');
    if (res.ok) {
      const d = await res.json();
      setSources(d.sources || []);
    }
    setLogsReload((k) => k + 1);
  }

  useEffect(() => {
    fetch('/api/sources')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setSources(d.sources || []);
      })
      .catch(() => {});
    fetch('/api/sources/crawl')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setAllowedDomains(d.allowedDomains || []))
      .catch(() => {});
  }, []);

  async function runCrawl(dryRun: boolean) {
    if (!crawlUrl.trim()) return;
    setCrawling(true);
    setFeedback(
      dryRun
        ? 'Crawling in corso (anteprima)... può richiedere qualche minuto per rispettare il Crawl-delay.'
        : 'Crawling e importazione in corso... può richiedere qualche minuto.'
    );
    setCrawlItems([]);
    setCrawlPages([]);
    try {
      if (!dryRun) {
        // Importazione in background: evita i timeout dei proxy su crawl lunghi
        const res = await fetch('/api/sources/crawl', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: crawlUrl.trim(), maxPages: crawlMaxPages, async: true }),
        });
        const started = await res.json();
        if (!res.ok) {
          setFeedback(started.error || 'Impossibile avviare il crawling');
          return;
        }
        const startedAt = started.job?.startedAt;
        for (;;) {
          await new Promise((r) => setTimeout(r, 5000));
          const st = await fetch('/api/sources/crawl').then((r) => r.json());
          const done = (st.recentJobs || []).find(
            (j: { startedAt: string; url: string }) => j.startedAt === startedAt && j.url === crawlUrl.trim()
          );
          if (done) {
            setFeedback(done.message || (done.status === 'FAILED' ? 'Crawling fallito' : 'Crawling completato'));
            break;
          }
          setFeedback(`Crawling in corso su ${crawlUrl.trim()}... (avviato alle ${new Date(startedAt).toLocaleTimeString('it-IT')})`);
        }
        load();
        return;
      }
      const res = await fetch('/api/sources/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: crawlUrl.trim(), maxPages: crawlMaxPages, dryRun }),
      });
      const data = await res.json();
      setFeedback(data.message || data.error || 'Operazione completata');
      setCrawlItems(data.items || []);
      setCrawlPages(data.pages || []);
    } catch {
      setFeedback('Errore di rete durante il crawling.');
    } finally {
      setCrawling(false);
    }
  }

  async function importFromUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!feedUrl.trim()) return;
    setParsingUrl(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/sources/parse-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: feedUrl.trim(), dryRun: false }),
      });
      const data = await res.json();
      setFeedback(data.message || data.error || 'Operazione completata');
      if (!data.blocked) load();
    } catch {
      setFeedback('Errore di rete durante la lettura URL.');
    } finally {
      setParsingUrl(false);
    }
  }

  async function triggerSync(code: string) {
    setFeedback(null);
    const res = await fetch(`/api/sources/${code}/sync`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error || 'Integrazione non attiva');
    } else {
      setFeedback(data.message || 'Sincronizzazione completata');
      load();
    }
  }

  const activeSources = sources.filter((s) => s.status === 'ACTIVE').length;
  const imported = sources.reduce((n, s) => n + (s.importedCount || 0), 0);
  const LOG_TONE: Record<string, string> = {
    SUCCESS: 'bg-emerald-50 text-emerald-700',
    PARTIAL: 'bg-amber-50 text-amber-800',
    FAILED: 'bg-rose-50 text-rose-700',
    SKIPPED: 'bg-slate-100 text-slate-600',
  };

  return (
    <AppShell title="Fonti dati" subtitle="Da dove arrivano gli immobili e come si aggiornano">
      <div className="space-y-6">
        <PageHero
          eyebrow="Fonti dati"
          title="Da dove arrivano gli immobili"
          subtitle="Siti di agenzie e portali d’asta approvati, feed autorizzati e connettori ufficiali. Rispettiamo robots.txt, ci fermiamo davanti ai CAPTCHA e non scarichiamo foto."
        >
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <HeroStat icon={Globe} label="Siti approvati" value={allowedDomains.length} />
            <HeroStat icon={Database} label="Connettori attivi" value={activeSources} />
            <HeroStat icon={CheckCircle2} label="Immobili importati" value={imported} />
            <HeroStat icon={RefreshCw} label="Sincronizzazioni registrate" value={logsTotal} />
          </div>
        </PageHero>

        {feedback && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{feedback}</span>
            <button onClick={() => setFeedback(null)} className="font-bold text-teal-700">
              ✕
            </button>
          </div>
        )}

        <RefreshPanel />

        <ListingImportPanel />

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title="Importa da un sito approvato" icon={Globe}>
            <p className="text-xs text-slate-600">
              Il crawler legge sitemap e schede annuncio, estrae prezzo, mq, zona, contatti e (per le aste) i documenti, e unisce i doppioni.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {allowedDomains.length ? (
                allowedDomains.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setCrawlUrl(`https://${d.startsWith('www.') ? d : `www.${d}`}/`)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-teal-500 hover:text-teal-700"
                    title="Usa come indirizzo di partenza"
                  >
                    {d}
                  </button>
                ))
              ) : (
                <span className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  Nessun sito approvato: imposta <code>SCRAPER_ALLOWED_DOMAINS</code> sul server e riavvia.
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={crawlUrl}
                onChange={(e) => setCrawlUrl(e.target.value)}
                placeholder="https://agenzia-approvata.it/immobili-in-vendita/"
                className={inputCls}
              />
              <label className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">
                Pagine
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={crawlMaxPages}
                  onChange={(e) => setCrawlMaxPages(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-14 bg-transparent py-2 text-sm font-bold text-[#0B192C] focus:outline-none"
                />
              </label>
            </div>
            <div className="mt-2 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={crawling || !crawlUrl.trim()}
                onClick={() => runCrawl(true)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Anteprima (non salva)
              </button>
              <button
                type="button"
                disabled={crawling || !crawlUrl.trim()}
                onClick={() => runCrawl(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {crawling ? 'In corso…' : 'Importa'}
              </button>
            </div>

            {crawlItems.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-xl border border-slate-100">
                <p className="bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600">Anteprima: {crawlItems.length} immobili trovati (non ancora salvati)</p>
                <DataTable<CrawlPreviewItem>
                  rows={crawlItems}
                  dense
                  rowKey={(it) => it.externalId}
                  defaultSort={{ key: 'price', dir: 'desc' }}
                  columns={[
                    {
                      key: 'title',
                      label: 'Immobile',
                      sortable: true,
                      sortValue: (it) => it.title,
                      className: 'max-w-[260px]',
                      render: (it) =>
                        it.originalUrl ? (
                          <a href={it.originalUrl} target="_blank" rel="noreferrer" className="block truncate font-semibold text-teal-700 hover:underline">
                            {it.title}
                          </a>
                        ) : (
                          <span className="block truncate">{it.title}</span>
                        ),
                    },
                    { key: 'zona', label: 'Zona', sortable: true, sortValue: (it) => it.quartiere || it.comune, render: (it) => <span className="text-slate-600">{it.quartiere || it.comune}</span> },
                    { key: 'price', label: 'Prezzo', sortable: true, align: 'right', sortValue: (it) => it.price, render: (it) => <span className="font-bold tabular-nums">€{it.price.toLocaleString('it-IT')}</span> },
                    { key: 'mq', label: 'Mq', sortable: true, align: 'right', sortValue: (it) => it.surfaceSqm, render: (it) => <span className="tabular-nums">{it.surfaceSqm}</span> },
                    {
                      key: 'sqm',
                      label: '€/mq',
                      sortable: true,
                      align: 'right',
                      sortValue: (it) => it.price / Math.max(it.surfaceSqm, 1),
                      render: (it) => <span className="tabular-nums">{Math.round(it.price / Math.max(it.surfaceSqm, 1)).toLocaleString('it-IT')}</span>,
                    },
                  ]}
                />
              </div>
            )}
            {crawlPages.length > 0 && (
              <details className="mt-3 text-[11px] text-slate-600">
                <summary className="cursor-pointer font-bold">Pagine visitate ({crawlPages.length})</summary>
                <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto">
                  {crawlPages.map((p, i) => (
                    <li key={i} className="truncate">
                      <span className={`font-mono font-bold ${p.status && p.status < 400 ? 'text-emerald-700' : 'text-rose-600'}`}>{p.status ?? 'ERR'}</span> · {p.itemsFound} imm. · {p.url}
                      {p.note ? ` (${p.note})` : ''}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>

          <div className="space-y-6">
            <Panel title="Importa una singola scheda o un feed" icon={Link2}>
              <form onSubmit={importFromUrl}>
                <p className="text-xs text-slate-600">L’indirizzo di un annuncio o di un feed JSON di un’agenzia autorizzata.</p>
                <input
                  type="url"
                  required
                  value={feedUrl}
                  onChange={(e) => setFeedUrl(e.target.value)}
                  placeholder="https://agenzia.it/annuncio-o-feed.json"
                  className={`${inputCls} mt-3`}
                />
                <button
                  type="submit"
                  disabled={parsingUrl}
                  className="mt-2 w-full rounded-xl bg-[#0B192C] px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                >
                  {parsingUrl ? 'Lettura in corso…' : 'Leggi e importa'}
                </button>
              </form>
            </Panel>

            <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-[11px] leading-relaxed text-slate-600">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
              <p>
                <strong className="text-slate-800">Acquisizione conforme.</strong> I grandi portali (Immobiliare, Idealista, Casa.it…) restano esclusi senza un accordo API: i loro connettori sono
                disattivati e non aggirano CAPTCHA o protezioni.
              </p>
            </div>
          </div>
        </div>

        <section>
          <h2 className="mb-3 text-base font-extrabold tracking-tight text-[#0B192C]">Connettori</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sources.map((s) => {
              const isActive = s.status === 'ACTIVE';
              return (
                <article key={s.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${isActive ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                        {isActive ? <Database className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#0B192C]">{s.name}</p>
                        <p className="truncate text-[11px] text-slate-500">{s.authorizationStatus}</p>
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {isActive ? 'Attivo' : 'Disattivato'}
                    </span>
                  </div>
                  {s.authRequirements && <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-slate-500">{s.authRequirements}</p>}
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px]">
                    <span className="text-slate-500">
                      <strong className="tabular-nums text-slate-800">{s.importedCount}</strong> importati · <strong className="tabular-nums text-slate-800">{s.errorCount}</strong> errori
                    </span>
                    <button
                      onClick={() => triggerSync(s.code)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                        isActive ? 'bg-[#0B192C] text-white hover:bg-teal-700' : 'border border-slate-200 text-slate-600 hover:border-teal-500'
                      }`}
                    >
                      <RefreshCw className="h-3 w-3" />
                      {isActive ? 'Sincronizza' : 'Requisiti'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <Panel title="Ultime sincronizzazioni" icon={RefreshCw}>
          <div className="-mx-5 -mb-5 border-t border-slate-100">
            <DataTable<SyncLogItem>
              endpoint="/api/sources/logs"
              reloadKey={logsReload}
              rowKey={(l) => l.id}
              defaultSort={{ key: 'startedAt', dir: 'desc' }}
              emptyText="Nessuna sincronizzazione registrata."
              onData={(d) => setLogsTotal(Number(d.total) || 0)}
              columns={[
                {
                  key: 'startedAt',
                  label: 'Quando',
                  sortable: true,
                  className: 'whitespace-nowrap',
                  render: (l) => (
                    <span className="text-slate-600">
                      {new Date(l.startedAt).toLocaleString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  ),
                },
                { key: 'source', label: 'Fonte', sortable: true, render: (l) => <span className="font-semibold text-slate-800">{l.source.name}</span> },
                {
                  key: 'status',
                  label: 'Esito',
                  sortable: true,
                  render: (l) => <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${LOG_TONE[l.status] || LOG_TONE.SKIPPED}`}>{l.status.toLowerCase()}</span>,
                },
                { key: 'itemsCreated', label: 'Nuovi', sortable: true, align: 'right', render: (l) => <span className="font-bold tabular-nums">{l.itemsCreated}</span> },
                { key: 'itemsUpdated', label: 'Aggiornati', sortable: true, align: 'right', render: (l) => <span className="tabular-nums">{l.itemsUpdated}</span> },
                { key: 'itemsMerged', label: 'Doppioni', sortable: true, align: 'right', render: (l) => <span className="tabular-nums">{l.itemsMerged}</span> },
                {
                  key: 'note',
                  label: 'Note',
                  className: 'max-w-[360px]',
                  render: (l) => (
                    <span className="block truncate text-slate-500" title={l.errorMessage || ''}>
                      {l.errorMessage || 'OK'}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}

function HeroStat({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
        <Icon className="h-3.5 w-3.5" /> {label}
      </p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight text-white">{value.toLocaleString('it-IT')}</p>
    </div>
  );
}
