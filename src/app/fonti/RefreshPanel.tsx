'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Play } from 'lucide-react';
import DataTable from '@/components/DataTable';

interface RefreshRunItem {
  id: string;
  trigger: string;
  status: string;
  progress: string | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  summary: {
    created: number;
    updated: number;
    merged: number;
    checked: number;
    removed: number;
    stillOnline: number;
    unknown: number;
  } | null;
}

interface RefreshState {
  config: { enabled: boolean; time: string; days: string; maxPages: number; checkLimit: number; seeds: string[]; landSeeds?: string[] };
  nextRunAt: string | null;
  running: boolean;
  runs: RefreshRunItem[];
}

const STATUS_LABEL: Record<string, string> = {
  RUNNING: 'In corso',
  DONE: 'Completato',
  FAILED: 'Fallito',
  INTERRUPTED: 'Interrotto',
};
const STATUS_CLASS: Record<string, string> = {
  RUNNING: 'bg-sky-50 text-sky-700',
  DONE: 'bg-emerald-50 text-emerald-700',
  FAILED: 'bg-red-50 text-red-700',
  INTERRUPTED: 'bg-amber-50 text-amber-700',
};

const fmt = (d: string) =>
  new Date(d).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function daysLabel(days: string) {
  if (days === 'daily') return 'ogni giorno';
  const names: Record<string, string> = { mon: 'lun', tue: 'mar', wed: 'mer', thu: 'gio', fri: 'ven', sat: 'sab', sun: 'dom' };
  return days
    .split(',')
    .map((d) => names[d.trim().slice(0, 3)] || d)
    .join(', ');
}

export default function RefreshPanel() {
  const [state, setState] = useState<RefreshState | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [runsReload, setRunsReload] = useState(0);

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/refresh');
    if (r.ok) setState(await r.json());
    setRunsReload((k) => k + 1);
  }, []);

  useEffect(() => {
    fetch('/api/admin/refresh')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setState(d))
      .catch(() => {});
  }, []);

  // mentre è in corso, aggiorna lo stato ogni 10 secondi
  useEffect(() => {
    if (!state?.running) return;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [state?.running, load]);

  async function runNow() {
    setMessage(null);
    const r = await fetch('/api/admin/refresh', { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    setMessage(r.ok ? 'Aggiornamento avviato: richiede da qualche minuto a un paio d’ore.' : d.error || 'Avvio non riuscito');
    load();
  }

  if (!state) return null;
  const current = state.runs.find((r) => r.status === 'RUNNING');

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B192C]">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal-50 text-teal-700">
              <CalendarClock className="h-3.5 w-3.5" />
            </span>
            Aggiornamento automatico degli immobili
          </h3>
          <p className="text-xs text-slate-500">
            {state.config.enabled ? (
              <>
                Ogni esecuzione ri-scansiona {state.config.seeds.length} fonti (fino a {state.config.maxPages} pagine ciascuna)
                {state.config.landSeeds?.length ? `, più un giro dedicato ai terreni su ${state.config.landSeeds.length} siti,` : ''}
                per nuovi annunci e variazioni di prezzo. Poi ricontrolla fino a {state.config.checkLimit} annunci non più
                incontrati: quelli ritirati o venduti escono dalle viste. Pianificazione: {daysLabel(state.config.days)} alle{' '}
                {state.config.time}.
              </>
            ) : (
              <>Pianificazione disattivata (REFRESH_ENABLED). È possibile avviarlo a mano.</>
            )}
          </p>
          {state.nextRunAt && !state.running && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">Prossima esecuzione: {fmt(state.nextRunAt)}</p>
          )}
          {current && (
            <p className="mt-1 text-xs font-semibold text-sky-700">
              In corso dalle {fmt(current.startedAt)} — {current.progress || 'avvio'}
            </p>
          )}
        </div>
        <button
          onClick={runNow}
          disabled={state.running}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50 transition"
        >
          <Play className="h-3.5 w-3.5" />
          {state.running ? 'In corso...' : 'Aggiorna ora'}
        </button>
      </div>

      {message && <p className="text-xs text-slate-600">{message}</p>}

      <div className="-mx-5 -mb-5 border-t border-slate-100">
        <DataTable<RefreshRunItem>
          endpoint="/api/admin/refresh"
          dataKey="runs"
          reloadKey={runsReload}
          rowKey={(r) => r.id}
          defaultSort={{ key: 'startedAt', dir: 'desc' }}
          emptyText="Nessuna esecuzione ancora."
          dense
          columns={[
            { key: 'startedAt', label: 'Avvio', sortable: true, className: 'whitespace-nowrap', render: (r) => <span className="text-slate-700">{fmt(r.startedAt)}</span> },
            { key: 'trigger', label: 'Tipo', sortable: true, render: (r) => <span className="text-slate-500">{r.trigger === 'SCHEDULED' ? 'Pianificato' : 'Manuale'}</span> },
            {
              key: 'status',
              label: 'Stato',
              sortable: true,
              render: (r) => (
                <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS_CLASS[r.status] || ''}`} title={r.error || undefined}>
                  {STATUS_LABEL[r.status] || r.status}
                </span>
              ),
            },
            { key: 'created', label: 'Nuovi', align: 'right', render: (r) => <span className="tabular-nums">{r.summary?.created ?? '—'}</span> },
            { key: 'updated', label: 'Aggiornati', align: 'right', render: (r) => <span className="tabular-nums">{r.summary?.updated ?? '—'}</span> },
            { key: 'checked', label: 'Verificati', align: 'right', render: (r) => <span className="tabular-nums">{r.summary?.checked ?? '—'}</span> },
            { key: 'removed', label: 'Ritirati', align: 'right', render: (r) => <span className="tabular-nums">{r.summary?.removed ?? '—'}</span> },
          ]}
        />
      </div>
    </div>
  );
}
