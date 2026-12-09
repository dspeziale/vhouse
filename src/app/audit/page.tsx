'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Download, Loader2, LogIn, Search, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager from '@/components/Pager';
import { KIND_LABEL, linkOf, type AuditKind } from '@/lib/audit-labels';

interface Item {
  id: string;
  at: string;
  action: string;
  kind: AuditKind;
  text: string;
  path: string | null;
  method: string | null;
  entityId: string | null;
  user: { id: string; name: string; email: string } | null;
  attemptedEmail: string | null;
  ip: string | null;
  device: string;
}
interface UserRow {
  id: string;
  name: string;
  email: string;
  lastLoginAt: string | null;
  lastSeenAt: string | null;
  isActive: boolean;
}
interface Data {
  page: number;
  pageSize: number;
  total: number;
  items: Item[];
  users: UserRow[];
  summary: { loginsToday: number; failed24h: number; activeToday: number };
  error?: string;
}

const TIPI = [
  ['', 'Tutto'],
  ['ACCESSI', 'Accessi'],
  ['FALLITI', 'Accessi non riusciti'],
  ['MODIFICHE', 'Modifiche'],
  ['DOWNLOAD', 'Download'],
  ['PAGINE', 'Pagine visitate'],
] as const;

const when = (d: string | null) => (d ? new Date(d).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

export default function AuditPage() {
  const [data, setData] = useState<(Data & { key: string }) | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [tipo, setTipoRaw] = useState('');
  const [utente, setUtenteRaw] = useState('');
  const [da, setDaRaw] = useState('');
  const [a, setARaw] = useState('');
  const [q, setQ] = useState('');
  const [qLive, setQLive] = useState('');
  const [page, setPage] = useState(1);
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const setTipo = reset(setTipoRaw);
  const setUtente = reset(setUtenteRaw);
  const setDa = reset(setDaRaw);
  const setA = reset(setARaw);

  const filters = new URLSearchParams({ ...(tipo ? { tipo } : {}), ...(utente ? { utente } : {}), ...(da ? { da } : {}), ...(a ? { a } : {}), ...(q ? { q } : {}) });
  const key = `${filters.toString()}&page=${page}`;
  const loading = data?.key !== key;

  useEffect(() => {
    let off = false;
    fetch(`/api/audit?${key}`)
      .then(async (r) => {
        if (r.status === 403) {
          if (!off) setForbidden(true);
          return null;
        }
        return r.ok ? ((await r.json()) as Data) : null;
      })
      .then((d) => {
        if (!off && d) setData({ ...d, key });
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [key]);
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qLive.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [qLive]);

  const s = data?.summary;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  if (forbidden)
    return (
      <AppShell title="Registro attività">
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Solo gli amministratori vedono il registro.</div>
      </AppShell>
    );

  return (
    <AppShell title="Registro attività" subtitle="Chi è entrato, quando, da dove e cosa ha fatto">
      <div className="space-y-5">
        <section className="grid gap-3 sm:grid-cols-3">
          <Kpi icon={LogIn} label="accessi oggi" value={s?.loginsToday} />
          <Kpi icon={ShieldAlert} label="accessi non riusciti (24 ore)" value={s?.failed24h} alert={(s?.failed24h ?? 0) >= 5} onClick={() => setTipo('FALLITI')} />
          <Kpi icon={Users} label="utenti attivi oggi" value={s?.activeToday} />
        </section>

        {data?.users && (
          <section className="glass rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5" /> Utenti: ultimo accesso e ultima attività
            </p>
            <div className="flex flex-wrap gap-2">
              {data.users.map((u) => (
                <button
                  key={u.id}
                  onClick={() => setUtente(utente === u.id ? '' : u.id)}
                  className={`rounded-xl border px-3 py-1.5 text-left text-xs ${utente === u.id ? 'border-teal-500 bg-teal-50' : 'border-slate-200 hover:bg-slate-50'} ${u.isActive ? '' : 'opacity-50'}`}
                >
                  <b className="text-[#0B192C]">{u.name}</b>
                  <span className="block text-[11px] text-slate-500">
                    accesso {when(u.lastLoginAt)} · attività {when(u.lastSeenAt)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          {TIPI.map(([v, l]) => (
            <button key={v} onClick={() => setTipo(v)} className={`rounded-full px-3 py-1 text-xs font-semibold ${tipo === v ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {l}
            </button>
          ))}
          <label className="flex items-center gap-1 text-xs text-slate-600">
            dal <input type="date" value={da} onChange={(e) => setDa(e.target.value)} className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-xs" />
          </label>
          <label className="flex items-center gap-1 text-xs text-slate-600">
            al <input type="date" value={a} onChange={(e) => setA(e.target.value)} className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-xs" />
          </label>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 px-2 py-1">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input value={qLive} onChange={(e) => setQLive(e.target.value)} placeholder="percorso, IP, email, azione" className="w-48 text-xs outline-none" />
          </div>
          <a
            href={`/api/audit?${filters.toString()}${filters.toString() ? '&' : ''}format=csv`}
            className="ml-auto inline-flex items-center gap-1 rounded-xl bg-teal-500 px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-teal-400"
          >
            <Download className="h-3.5 w-3.5" /> Esporta CSV
          </a>
        </section>

        {!data ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Caricamento…
          </div>
        ) : !data.items.length ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Nessuna attività con questi filtri.</div>
        ) : (
          <>
            <div className={`overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm ${loading ? 'opacity-60' : ''}`}>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2 font-semibold">Quando</th>
                    <th className="px-3 py-2 font-semibold">Utente</th>
                    <th className="px-3 py-2 font-semibold">Tipo</th>
                    <th className="px-3 py-2 font-semibold">Attività</th>
                    <th className="px-3 py-2 font-semibold">IP</th>
                    <th className="px-3 py-2 font-semibold">Dispositivo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((r) => {
                    const href = linkOf(r.path ?? undefined, r.entityId);
                    const failed = r.action === 'LOGIN_FAILED';
                    return (
                      <tr key={r.id} className={`border-b border-slate-100 align-top ${failed ? 'bg-rose-50' : ''}`}>
                        <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-slate-600">{when(r.at)}</td>
                        <td className="px-3 py-1.5">
                          {r.user ? <b className="text-[#0B192C]">{r.user.name}</b> : <span className="text-slate-400">{r.attemptedEmail || '—'}</span>}
                        </td>
                        <td className="px-3 py-1.5">
                          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${failed ? 'bg-rose-600 text-white' : KIND_LABEL[r.kind].tone}`}>{KIND_LABEL[r.kind].label}</span>
                        </td>
                        <td className="px-3 py-1.5 text-slate-700">
                          {href ? (
                            <Link href={href} className="hover:underline">
                              {r.text}
                            </Link>
                          ) : (
                            r.text
                          )}
                          {r.path && r.kind !== 'PAGINE' && <span className="ml-1 font-mono text-[10px] text-slate-400">{r.path}</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] text-slate-500">{r.ip || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-slate-500">{r.device}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager page={page} pages={pages} total={data.total} pageSize={data.pageSize} setPage={setPage} />
            <p className="text-[11px] text-slate-400">
              Si registrano accessi (riusciti e non), modifiche, download e pagine aperte (la stessa pagina al massimo una volta ogni 2 minuti). Non si registra il contenuto
              (password, testi). Le voci restano 12 mesi.
            </p>
          </>
        )}
      </div>
    </AppShell>
  );
}

function Kpi({ icon: Icon, label, value, alert, onClick }: { icon: typeof LogIn; label: string; value?: number; alert?: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className={`glass flex items-center gap-3 rounded-2xl border p-4 text-left shadow-sm ${alert ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-white'} ${onClick ? 'hover:shadow-md' : ''}`}
    >
      <Icon className={`h-6 w-6 ${alert ? 'text-rose-600' : 'text-teal-600'}`} />
      <div>
        <div className="text-2xl font-extrabold tabular-nums text-[#0B192C]">{value ?? '—'}</div>
        <div className="text-[11px] text-slate-500">{label}</div>
      </div>
    </button>
  );
}
