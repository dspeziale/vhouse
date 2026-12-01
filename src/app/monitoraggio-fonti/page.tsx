'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { PageHero, Panel, heroPrimaryBtn, inputCls } from '@/components/crm/ui';
import {
  Activity,
  CheckCircle2,
  Clock,
  ExternalLink,
  Play,
  ShieldCheck,
  AlertTriangle,
  CreditCard,
  Sparkles,
  FileText,
  Search,
} from 'lucide-react';

interface MonitorStats {
  totalSources: number;
  activeOrIntegrated: number;
  newSources: number;
  changedSources: number;
  paidSources: number;
  toVerifySources: number;
  lastCheckedAt: string | null;
  nextRunAt: string;
}

interface DataSourceItem {
  id: string;
  code: string;
  name: string;
  category: string;
  url: string;
  docsUrl: string | null;
  description: string;
  geoCoverage: string;
  dataType: string;
  accessMethod: string;
  updateFrequency: string;
  state: string;
  isApprovedByAdmin: boolean;
  isNew: boolean;
  hasRecentChanges: boolean;
  lastCheckedAt: string | null;
  lastHttpStatus: number | null;
  license: {
    licenseType: string;
    costModel: string;
    termsSummary: string;
  } | null;
  integrationStatus: {
    priority: string;
    isIntegrated: boolean;
    missingRequirements: string | null;
  } | null;
}

interface ReportItem {
  id: string;
  triggerType: string;
  totalSources: number;
  activeOrIntegrated: number;
  changedSourcesCount: number;
  paidSourcesCount: number;
  toVerifyCount: number;
  manualActionNeeded: string[];
  summary: string;
  createdAt: string;
}

const STATE_META: Record<string, { label: string; tone: string }> = {
  INTEGRATA: { label: 'Integrata', tone: 'bg-teal-600 text-white' },
  ATTIVA: { label: 'Attiva', tone: 'bg-emerald-50 text-emerald-700' },
  A_PAGAMENTO: { label: 'A pagamento', tone: 'bg-amber-50 text-amber-800' },
  DA_VERIFICARE: { label: 'Da verificare', tone: 'bg-sky-50 text-sky-700' },
  NON_DISPONIBILE: { label: 'Non disponibile', tone: 'bg-slate-100 text-slate-600' },
};

const PRIORITY_TONE: Record<string, string> = {
  ALTA: 'bg-rose-50 text-rose-700',
  MEDIA: 'bg-slate-100 text-slate-600',
  BASSA: 'bg-slate-50 text-slate-400',
};

export default function MonitoraggioFontiPage() {
  const [stats, setStats] = useState<MonitorStats | null>(null);
  const [sources, setSources] = useState<DataSourceItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');

  async function load() {
    const res = await fetch('/api/monitor');
    if (res.ok) {
      const d = await res.json();
      setStats(d.stats);
      setSources(d.sources || []);
      setReports(d.reports || []);
    }
  }

  useEffect(() => {
    fetch('/api/monitor')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setStats(d.stats);
        setSources(d.sources || []);
        setReports(d.reports || []);
      })
      .catch(() => {});
  }, []);

  async function runCheckNow() {
    setRunning(true);
    setMsg(null);
    try {
      const res = await fetch('/api/monitor/run', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setMsg(data.report?.summary || 'Controllo completato.');
        load();
      } else {
        setMsg(data.error || 'Errore durante il controllo.');
      }
    } finally {
      setRunning(false);
    }
  }

  async function toggleApproval(src: DataSourceItem) {
    const res = await fetch('/api/monitor', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: src.id, isApprovedByAdmin: !src.isApprovedByAdmin }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || 'Permesso negato');
    } else {
      setMsg(
        `Fonte "${src.name}" ${!src.isApprovedByAdmin ? 'approvata' : 'revocata'} dall'amministratore.`
      );
      load();
    }
  }

  const stateCounts: Record<string, number> = {};
  for (const s of sources) stateCounts[s.state] = (stateCounts[s.state] || 0) + 1;
  const t = query.trim().toLowerCase();
  const shown = sources.filter(
    (s) =>
      (!stateFilter || (stateFilter === 'CHANGED' ? s.hasRecentChanges : stateFilter === 'APPROVED' ? s.isApprovedByAdmin : s.state === stateFilter)) &&
      (!t || `${s.name} ${s.category} ${s.description} ${s.geoCoverage}`.toLowerCase().includes(t))
  );
  const views = [
    { value: '', label: 'Tutte', count: sources.length },
    ...Object.keys(STATE_META)
      .filter((k) => stateCounts[k])
      .map((k) => ({ value: k, label: STATE_META[k].label, count: stateCounts[k] })),
    { value: 'CHANGED', label: 'Modificate di recente', count: sources.filter((s) => s.hasRecentChanges).length },
    { value: 'APPROVED', label: 'Approvate', count: sources.filter((s) => s.isApprovedByAdmin).length },
  ];

  return (
    <AppShell title="Monitoraggio fonti" subtitle="API ufficiali, open data e condizioni di accesso verificati ogni settimana">
      <div className="space-y-6">
        <PageHero
          eyebrow="Monitoraggio fonti"
          title={`${stats?.totalSources ?? sources.length} fonti sotto controllo`}
          subtitle={
            <>
              Verifica automatica ogni lunedì alle 09:00. Ultima:{' '}
              <strong className="text-white">{stats?.lastCheckedAt ? new Date(stats.lastCheckedAt).toLocaleString('it-IT') : 'mai eseguita'}</strong>
              {stats?.nextRunAt ? (
                <>
                  {' '}
                  · prossima: <strong className="text-white">{new Date(stats.nextRunAt).toLocaleString('it-IT', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</strong>
                </>
              ) : null}
            </>
          }
          actions={
            <button onClick={runCheckNow} disabled={running} className={`${heroPrimaryBtn} disabled:opacity-50`}>
              <Play className="h-4 w-4" />
              {running ? 'Verifica in corso…' : 'Verifica ora'}
            </button>
          }
        >
          {stats && (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
              <HeroStat icon={Activity} label="Censite" value={stats.totalSources} />
              <HeroStat icon={CheckCircle2} label="Attive o integrate" value={stats.activeOrIntegrated} />
              <HeroStat icon={Sparkles} label="Nuove" value={stats.newSources} />
              <HeroStat icon={AlertTriangle} label="Modificate" value={stats.changedSources} warn={stats.changedSources > 0} />
              <HeroStat icon={CreditCard} label="A pagamento" value={stats.paidSources} />
              <HeroStat icon={Clock} label="Da verificare" value={stats.toVerifySources} />
            </div>
          )}
        </PageHero>

        {msg && (
          <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{msg}</span>
            <button onClick={() => setMsg(null)} className="font-bold text-teal-700">
              ✕
            </button>
          </div>
        )}

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca fonte, categoria o area…" className={`${inputCls} bg-white pl-9`} />
          </div>
          <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 pb-1">
            {views.map((v) => {
              const active = stateFilter === v.value;
              return (
                <button
                  key={v.value || 'all'}
                  onClick={() => setStateFilter(v.value)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    active ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-teal-500'
                  }`}
                >
                  {v.label}
                  <span className={`tabular-nums ${active ? 'text-teal-100' : 'text-slate-400'}`}>{v.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((s) => {
            const st = STATE_META[s.state] || { label: s.state, tone: 'bg-slate-100 text-slate-700' };
            return (
              <article key={s.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-teal-300">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-1">
                      <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${st.tone}`}>{st.label}</span>
                      {s.isNew && <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-700">Nuova</span>}
                      {s.hasRecentChanges && <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">Modificata</span>}
                    </div>
                    <h3 className="text-[15px] font-bold leading-snug text-[#0B192C]">{s.name}</h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {s.category} · {s.geoCoverage} · aggiornamento {s.updateFrequency.toLowerCase()}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-extrabold ${PRIORITY_TONE[s.integrationStatus?.priority || 'MEDIA'] || PRIORITY_TONE.MEDIA}`}>
                    {(s.integrationStatus?.priority || 'MEDIA').toLowerCase()}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-xs text-slate-600">{s.description}</p>

                <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px]">
                  <div className="min-w-0">
                    <p className="text-slate-500">Accesso</p>
                    <p className="truncate font-bold text-slate-800">{s.accessMethod}</p>
                    {s.license && <p className="truncate text-slate-500">{s.license.costModel} · {s.license.licenseType}</p>}
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500">Ultima verifica</p>
                    <p className={`font-bold tabular-nums ${s.lastHttpStatus && s.lastHttpStatus < 400 ? 'text-emerald-700' : s.lastHttpStatus ? 'text-rose-700' : 'text-slate-400'}`}>
                      {s.lastHttpStatus ? `HTTP ${s.lastHttpStatus}` : 'non verificata'}
                    </p>
                    {s.lastCheckedAt && <p className="text-slate-500">{new Date(s.lastCheckedAt).toLocaleDateString('it-IT')}</p>}
                  </div>
                </div>

                {s.integrationStatus?.missingRequirements && (
                  <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                    <strong>Serve:</strong> {s.integrationStatus.missingRequirements}
                  </p>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-3 text-[11px] font-bold">
                    <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-600 hover:text-teal-700">
                      Sito <ExternalLink className="h-3 w-3" />
                    </a>
                    {s.docsUrl && (
                      <a href={s.docsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-600 hover:text-teal-700">
                        Documentazione <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <button
                    onClick={() => toggleApproval(s)}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                      s.isApprovedByAdmin ? 'bg-teal-600 text-white hover:bg-teal-700' : 'border border-slate-200 bg-white text-slate-700 hover:border-teal-500'
                    }`}
                    title={s.isApprovedByAdmin ? 'Revoca approvazione' : 'Approva per l’importazione (solo admin)'}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {s.isApprovedByAdmin ? 'Approvata' : 'Approva'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        {shown.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">Nessuna fonte con questi filtri.</div>
        )}

        <Panel title="Report delle verifiche" icon={FileText}>
          {reports.length === 0 ? (
            <p className="text-xs text-slate-500">Nessun report: premi “Verifica ora” per la prima verifica.</p>
          ) : (
            <ol>
              {reports.map((r, idx) => (
                <li key={r.id} className="relative flex gap-3 pb-4 last:pb-0">
                  {idx < reports.length - 1 && <span className="absolute left-4 top-9 h-[calc(100%-2rem)] w-px bg-slate-200" />}
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-[11px] text-slate-500">
                      <span className="font-bold text-slate-700">{r.triggerType === 'MANUAL' ? 'Verifica manuale' : 'Verifica settimanale'}</span>
                      <span>{new Date(r.createdAt).toLocaleString('it-IT', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                    </p>
                    <p className="mt-0.5 text-sm text-slate-700">{r.summary}</p>
                    {r.manualActionNeeded.length > 0 && (
                      <details className="mt-1 text-[11px] text-slate-600">
                        <summary className="cursor-pointer font-bold text-amber-800">Da sistemare a mano ({r.manualActionNeeded.length})</summary>
                        <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                          {r.manualActionNeeded.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}

function HeroStat({ icon: Icon, label, value, warn = false }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number; warn?: boolean }) {
  return (
    <div className={`rounded-2xl border px-4 py-3 ${warn ? 'border-amber-300/40 bg-amber-400/10' : 'border-white/10 bg-white/5'}`}>
      <p className={`flex items-center gap-1.5 text-[11px] font-semibold ${warn ? 'text-amber-200' : 'text-slate-300'}`}>
        <Icon className="h-3.5 w-3.5" /> {label}
      </p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight text-white">{value}</p>
    </div>
  );
}
