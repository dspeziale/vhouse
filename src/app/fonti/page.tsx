'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { Database, RefreshCw, ShieldAlert, CheckCircle2, Lock } from 'lucide-react';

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
  }, []);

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
      subtitle="Gestione modulare delle sorgenti, stato autorizzazioni e log di sincronizzazione"
    >
      <div className="space-y-6">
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
