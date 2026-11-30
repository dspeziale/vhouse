'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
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

const STATE_BADGE: Record<string, string> = {
  INTEGRATA: 'bg-teal-600 text-white',
  ATTIVA: 'bg-emerald-100 text-emerald-800',
  A_PAGAMENTO: 'bg-amber-100 text-amber-800',
  DA_VERIFICARE: 'bg-sky-100 text-sky-800',
  NON_DISPONIBILE: 'bg-slate-200 text-slate-700',
};

export default function MonitoraggioFontiPage() {
  const [stats, setStats] = useState<MonitorStats | null>(null);
  const [sources, setSources] = useState<DataSourceItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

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
    load();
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

  return (
    <AppShell
      title="Monitoraggio Fonti (Source Monitor)"
      subtitle="Verifica automatica settimanale (Lunedì 09:00 Europe/Rome) di API ufficiali, Open Data e condizioni di accesso"
    >
      <div className="space-y-6">
        {/* Top Control Bar */}
        <div className="card-elevated rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-teal-700">
              <Clock className="h-4 w-4" />
              <span>Schedulazione attiva: ogni Lunedì alle 09:00 (Europe/Rome)</span>
            </div>
            <p className="text-xs text-slate-500">
              Ultima verifica:{' '}
              <strong>
                {stats?.lastCheckedAt
                  ? new Date(stats.lastCheckedAt).toLocaleString('it-IT')
                  : 'Mai eseguita'}
              </strong>{' '}
              • Prossima esecuzione:{' '}
              <strong>
                {stats?.nextRunAt
                  ? new Date(stats.nextRunAt).toLocaleString('it-IT')
                  : 'Prossimo Lunedì 09:00'}
              </strong>
            </p>
          </div>

          <button
            onClick={runCheckNow}
            disabled={running}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#0B192C] to-[#132844] px-4 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-50 transition"
          >
            <Play className="h-3.5 w-3.5 text-teal-400" />
            {running ? 'Controllo HTTP / robots.txt in corso...' : 'Avvia Controllo Manuale'}
          </button>
        </div>

        {msg && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
            {msg}
          </div>
        )}

        {/* KPIs */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <StatCard label="Fonti censite" value={stats.totalSources} icon={Activity} />
            <StatCard label="Attive / Integrate" value={stats.activeOrIntegrated} icon={CheckCircle2} />
            <StatCard label="Nuove individuate" value={stats.newSources} icon={Sparkles} />
            <StatCard label="Modifiche recenti" value={stats.changedSources} icon={AlertTriangle} />
            <StatCard label="A pagamento (B2B)" value={stats.paidSources} icon={CreditCard} />
            <StatCard label="Da verificare / N.D." value={stats.toVerifySources} icon={Clock} />
          </div>
        )}

        {/* Sources Table */}
        <div className="card-elevated rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B192C]">
              Catalogo Fonti Monitorate ({sources.length})
            </h3>
            <span className="text-[11px] text-slate-500">
              Approvazione Admin richiesta prima dell&apos;importazione
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <tr>
                  <th className="px-4 py-3">Fonte &amp; Copertura</th>
                  <th className="px-4 py-3">Stato</th>
                  <th className="px-4 py-3">Accesso &amp; Licenza</th>
                  <th className="px-4 py-3">Verifica HTTP</th>
                  <th className="px-4 py-3">Priorità &amp; Requisiti</th>
                  <th className="px-4 py-3 text-right">Approvazione Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sources.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 max-w-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#0B192C]">{s.name}</span>
                        {s.hasRecentChanges && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                            MODIFICATA
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {s.category} • {s.geoCoverage} • Agg: {s.updateFrequency}
                      </p>
                      {s.docsUrl && (
                        <a
                          href={s.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                        >
                          Documentazione <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          STATE_BADGE[s.state] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {s.state}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="font-medium text-slate-800">{s.accessMethod}</p>
                      {s.license && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {s.license.costModel} • {s.license.licenseType}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {s.lastHttpStatus ? (
                        <span className="font-semibold text-slate-700">HTTP {s.lastHttpStatus}</span>
                      ) : (
                        <span className="text-slate-400">Non verificata</span>
                      )}
                      {s.lastCheckedAt && (
                        <p className="text-[10px] text-slate-400">
                          {new Date(s.lastCheckedAt).toLocaleDateString('it-IT')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <span className="font-bold text-slate-700">
                        {s.integrationStatus?.priority || 'MEDIA'}
                      </span>
                      {s.integrationStatus?.missingRequirements && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {s.integrationStatus.missingRequirements}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => toggleApproval(s)}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                          s.isApprovedByAdmin
                            ? 'bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100'
                            : 'bg-white text-slate-600 border border-slate-300 hover:border-teal-600'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {s.isApprovedByAdmin ? 'Approvata' : 'Approva'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Weekly Reports History */}
        <div className="card-elevated rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B192C] flex items-center gap-2">
            <FileText className="h-4 w-4 text-teal-600" /> Storico Report Settimanali
          </h3>
          {reports.length === 0 ? (
            <p className="text-xs text-slate-500">
              Nessun report ancora generato. Clicca &ldquo;Avvia Controllo Manuale&rdquo; per
              eseguire la prima verifica reale.
            </p>
          ) : (
            <div className="space-y-3">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-[#0B192C] px-2 py-0.5 text-[10px] font-bold text-white">
                      {r.triggerType}
                    </span>
                    <span className="text-slate-500">
                      {new Date(r.createdAt).toLocaleString('it-IT')}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-800">{r.summary}</p>
                  {r.manualActionNeeded.length > 0 && (
                    <details className="text-[11px] text-slate-600">
                      <summary className="cursor-pointer font-semibold text-amber-800">
                        Fonti che richiedono intervento manuale ({r.manualActionNeeded.length})
                      </summary>
                      <ul className="mt-1.5 list-disc pl-5 space-y-0.5">
                        {r.manualActionNeeded.map((m, idx) => (
                          <li key={idx}>{m}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="card-elevated rounded-2xl p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold text-slate-500">{label}</span>
        <Icon className="h-4 w-4 text-teal-600" />
      </div>
      <p className="text-2xl font-extrabold text-[#0B192C] tabular-nums">{value}</p>
    </div>
  );
}
