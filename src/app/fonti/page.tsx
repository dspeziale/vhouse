'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import RefreshPanel from './RefreshPanel';
import { Database, RefreshCw, ShieldAlert, CheckCircle2, Lock, Globe } from 'lucide-react';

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
  const [logs, setLogs] = useState<SyncLogItem[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedUrl, setFeedUrl] = useState('');
  const [parsingUrl, setParsingUrl] = useState(false);
  const [crawlUrl, setCrawlUrl] = useState('');
  const [crawlMaxPages, setCrawlMaxPages] = useState(25);
  const [crawling, setCrawling] = useState(false);
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [crawlItems, setCrawlItems] = useState<CrawlPreviewItem[]>([]);
  const [crawlPages, setCrawlPages] = useState<CrawlPageLog[]>([]);

  async function load() {
    const res = await fetch('/api/sources');
    if (res.ok) {
      const d = await res.json();
      setSources(d.sources || []);
      setLogs(d.syncLogs || []);
    }
  }

  useEffect(() => {
    load();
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

  return (
    <AppShell
      title="Fonti Dati & Connettori Autorizzati"
      subtitle="Gestione modulare delle sorgenti, parser feed autorizzati e log di sincronizzazione"
    >
      <div className="space-y-6">
        <form
          onSubmit={importFromUrl}
          className="card-elevated rounded-2xl p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">
                Importa da URL / Feed Autorizzato (Schema.org, JSON, Siti Agenzie)
              </h3>
              <p className="text-xs text-slate-500">
                Inserisci l&apos;URL pubblico di un feed JSON o di una pagina immobile di un&apos;agenzia/costruttore autorizzato (rispetta robots.txt e si ferma in caso di CAPTCHA).
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              required
              value={feedUrl}
              onChange={(e) => setFeedUrl(e.target.value)}
              placeholder="https://sito-agenzia-autorizzata.it/annuncio-o-feed.json"
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={parsingUrl}
              className="rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50 transition"
            >
              {parsingUrl ? 'Analisi in corso...' : 'Leggi e Importa'}
            </button>
          </div>
        </form>

        <RefreshPanel />

        <div className="card-elevated rounded-2xl p-5 space-y-3">
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B192C]">
              <Globe className="h-4 w-4 text-teal-600" />
              Web Crawler — Siti Agenzie &amp; Costruttori
            </h3>
            <p className="text-xs text-slate-500">
              Esplora sitemap e pagine annuncio di un sito approvato, estrae prezzo/mq/zona e
              alimenta il database con deduplicazione. Rispetta robots.txt e Crawl-delay, si
              ferma su CAPTCHA/blocchi, non scarica foto.
            </p>
            <p className="mt-1 text-[11px] text-slate-600">
              Domini approvati:{' '}
              {allowedDomains.length ? (
                <strong>{allowedDomains.join(', ')}</strong>
              ) : (
                <span className="text-amber-700">
                  nessuno — configura <code>SCRAPER_ALLOWED_DOMAINS</code> nel file .env e riavvia
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={crawlUrl}
              onChange={(e) => setCrawlUrl(e.target.value)}
              placeholder="https://agenzia-approvata.it/immobili-in-vendita/"
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              Max pagine
              <input
                type="number"
                min={1}
                max={100}
                value={crawlMaxPages}
                onChange={(e) => setCrawlMaxPages(Number(e.target.value) || 1)}
                className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={crawling || !crawlUrl.trim()}
              onClick={() => runCrawl(true)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
            >
              Anteprima
            </button>
            <button
              type="button"
              disabled={crawling || !crawlUrl.trim()}
              onClick={() => runCrawl(false)}
              className="rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50 transition"
            >
              {crawling ? 'Crawling...' : 'Crawl e Importa'}
            </button>
          </div>
          {crawlItems.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2">Titolo</th>
                    <th className="py-2">Zona</th>
                    <th className="py-2 text-right">Prezzo</th>
                    <th className="py-2 text-right">Mq</th>
                    <th className="py-2 text-right">€/mq</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {crawlItems.map((it) => (
                    <tr key={it.externalId}>
                      <td className="py-2 pr-2">
                        {it.originalUrl ? (
                          <a
                            href={it.originalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-teal-700 hover:underline"
                          >
                            {it.title}
                          </a>
                        ) : (
                          it.title
                        )}
                      </td>
                      <td className="py-2">{it.quartiere || it.comune}</td>
                      <td className="py-2 text-right">€{it.price.toLocaleString('it-IT')}</td>
                      <td className="py-2 text-right">{it.surfaceSqm}</td>
                      <td className="py-2 text-right">
                        {Math.round(it.price / Math.max(it.surfaceSqm, 1)).toLocaleString('it-IT')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {crawlPages.length > 0 && (
            <details className="text-[11px] text-slate-600">
              <summary className="cursor-pointer font-semibold">
                Pagine visitate ({crawlPages.length})
              </summary>
              <ul className="mt-2 space-y-0.5 max-h-48 overflow-y-auto">
                {crawlPages.map((p, i) => (
                  <li key={i} className="truncate">
                    <span className="font-mono">{p.status ?? 'ERR'}</span> · {p.itemsFound} imm. ·{' '}
                    {p.url}
                    {p.note ? ` (${p.note})` : ''}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
          <ShieldAlert className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
          <p>
            <strong>Politica di acquisizione conforme:</strong> La piattaforma utilizza
            esclusivamente inserimento manuale, importazione CSV/Excel, feed autorizzati e API
            ufficiali. I connettori verso portali terzi senza credenziali B2B restano{' '}
            <strong>disattivati</strong> e non aggirano CAPTCHA o protezioni.
          </p>
        </div>

        {feedback && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs text-teal-900">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sources.map((s) => {
            const isActive = s.status === 'ACTIVE';
            return (
              <div
                key={s.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B192C]">
                      <Database className="h-4 w-4 text-teal-600" />
                      {s.name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        isActive
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isActive ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <Lock className="h-3 w-3" />
                      )}
                      {s.status}
                    </span>
                  </div>

                  <p className="text-xs font-medium text-teal-700">{s.authorizationStatus}</p>
                  {s.authRequirements && (
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {s.authRequirements}
                    </p>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-3 flex items-center justify-between text-xs">
                  <div className="text-slate-500">
                    <span>Importati: </span>
                    <strong className="text-slate-800">{s.importedCount}</strong>
                    <span className="ml-2">Errori: </span>
                    <strong className="text-slate-800">{s.errorCount}</strong>
                  </div>
                  <button
                    onClick={() => triggerSync(s.code)}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      isActive
                        ? 'bg-[#0B192C] text-white hover:bg-[#132844]'
                        : 'border border-slate-300 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <RefreshCw className="h-3 w-3" />
                    {isActive ? 'Sincronizza' : 'Verifica requisiti'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-[#0B192C] mb-3">
            Log recenti di sincronizzazione
          </h3>
          {logs.length === 0 ? (
            <p className="text-xs text-slate-500">Nessuna sincronizzazione registrata.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2">Fonte</th>
                    <th className="py-2">Stato</th>
                    <th className="py-2">Creati / Agg. / Dedup.</th>
                    <th className="py-2">Data</th>
                    <th className="py-2">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 font-semibold">{l.source.name}</td>
                      <td className="py-2">{l.status}</td>
                      <td className="py-2">
                        {l.itemsCreated} / {l.itemsUpdated} / {l.itemsMerged}
                      </td>
                      <td className="py-2">{new Date(l.startedAt).toLocaleString('it-IT')}</td>
                      <td className="py-2 text-slate-500">{l.errorMessage || 'OK'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
