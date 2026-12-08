'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';
import { PageHero, Panel, heroGhostBtn } from '@/components/crm/ui';
import {
  ArrowUpRight,
  BedDouble,
  Bell,
  BellRing,
  CalendarClock,
  CheckCheck,
  PhoneCall,
  Radar,
  Search,
  Sparkles,
  Timer,
  Trash2,
  TrendingDown,
  Undo2,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

interface SavedSearchItem {
  id: string;
  name: string;
  frequency: string;
  alertEnabled: boolean;
  filters: Record<string, string> | null;
  createdAt: string;
}

const TYPE_META: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  NUOVO_ANNUNCIO: { label: 'Nuovi annunci', icon: Sparkles, tone: 'bg-sky-500' },
  RIBASSO_PREZZO: { label: 'Ribassi', icon: TrendingDown, tone: 'bg-rose-500' },
  NUOVA_OPPORTUNITA: { label: 'Opportunità', icon: Radar, tone: 'bg-teal-600' },
  ANNUNCIO_RIMOSSO: { label: 'Ritirati', icon: Undo2, tone: 'bg-violet-500' },
  NUOVO_CONTATTO: { label: 'Contatti', icon: UserPlus, tone: 'bg-indigo-500' },
  APPUNTAMENTO_IMMINENTE: { label: 'Appuntamenti', icon: CalendarClock, tone: 'bg-amber-500' },
  RICONTATTO: { label: 'Da ricontattare', icon: PhoneCall, tone: 'bg-amber-600' },
  TRATTATIVA_FERMA: { label: 'Trattative ferme', icon: Timer, tone: 'bg-slate-600' },
  PROMEMORIA: { label: 'Promemoria', icon: Bell, tone: 'bg-teal-700' },
  POSSIBILE_BNB: { label: 'Possibili B&B', icon: BedDouble, tone: 'bg-rose-400' },
};
const metaOf = (t: string) => TYPE_META[t] || { label: t, icon: Bell, tone: 'bg-slate-500' };

const FREQUENCY: Record<string, string> = { IMMEDIATE: 'subito', DAILY: 'ogni giorno', WEEKLY: 'ogni settimana' };

/** Descrizione leggibile dei filtri di una ricerca salvata. */
function describeFilters(f: Record<string, string> | null): string {
  if (!f) return 'Tutti gli immobili';
  const parts: string[] = [];
  if (f.q) parts.push(`“${f.q}”`);
  if (f.onlyAuctions) parts.push('solo aste');
  if (f.excludeAuctions) parts.push('mercato libero');
  if (f.quartiere) parts.push(f.quartiere);
  if (f.comune) parts.push(f.comune);
  if (f.propertyType) parts.push(String(f.propertyType).toLowerCase().replace(/,/g, ', '));
  if (f.minPrice || f.maxPrice)
    parts.push(f.minPrice && f.maxPrice ? `€${Number(f.minPrice).toLocaleString('it-IT')}–${Number(f.maxPrice).toLocaleString('it-IT')}` : f.maxPrice ? `fino a €${Number(f.maxPrice).toLocaleString('it-IT')}` : `da €${Number(f.minPrice).toLocaleString('it-IT')}`);
  if (f.minSqm) parts.push(`da ${f.minSqm} mq`);
  if (f.minRooms) parts.push(`${f.minRooms}+ locali`);
  if (f.minScore) parts.push(`score ${f.minScore}+`);
  return parts.length ? parts.join(' · ') : 'Tutti gli immobili';
}

function relTime(date: string, now: number) {
  if (!now) return '';
  const mins = Math.round((now - new Date(date).getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} min fa`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h fa`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ieri' : `${d} giorni fa`;
}

export default function AlertPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearchItem[]>([]);
  const [filter, setFilter] = useState<string>('unread');
  const [now, setNow] = useState(0);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/notifications').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/saved-searches').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([n, s]) => {
        if (cancelled) return;
        setNow(Date.now());
        if (n) {
          setNotifications(n.notifications || []);
          setUnreadTotal(n.unreadCount ?? 0);
        }
        if (s) setSavedSearches(s.savedSearches || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  async function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadTotal(0);
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAllRead: true }),
    });
  }

  async function markRead(n: NotificationItem) {
    if (n.isRead) return;
    setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    setUnreadTotal((u) => Math.max(0, u - 1));
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: n.id }),
    });
  }

  async function deleteSearch(id: string) {
    if (!window.confirm('Eliminare questa ricerca salvata e il suo alert?')) return;
    await fetch(`/api/saved-searches?id=${id}`, { method: 'DELETE' });
    reload();
  }

  const unread = notifications.filter((n) => !n.isRead).length;
  const typeCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const n of notifications) m[n.type] = (m[n.type] || 0) + 1;
    return m;
  }, [notifications]);
  // le ultime 50 notifiche (limite dell'API)
  const shown = useMemo(
    () => notifications.filter((n) => (filter === 'unread' ? !n.isRead : filter === 'all' ? true : n.type === filter)),
    [notifications, filter]
  );
  // segnare come letta non fa tornare alla prima pagina
  const pg = usePaged(shown, 25, filter);

  const views = [
    { value: 'unread', label: 'Da leggere', count: unread, icon: BellRing },
    { value: 'all', label: 'Tutte', count: notifications.length, icon: Bell },
    ...Object.keys(typeCounts).map((t) => ({ value: t, label: metaOf(t).label, count: typeCounts[t], icon: metaOf(t).icon })),
  ];

  return (
    <AppShell title="Alert" subtitle="Notifiche automatiche e ricerche salvate">
      <div className="space-y-6">
        <PageHero
          eyebrow="Alert"
          title={unreadTotal > 0 ? `${unreadTotal} ${unreadTotal === 1 ? 'notifica' : 'notifiche'} da leggere` : 'Sei in pari'}
          subtitle="Ribassi, nuove opportunità, annunci ritirati e immobili che corrispondono alle tue ricerche salvate."
          actions={
            unreadTotal > 0 ? (
              <button onClick={markAllRead} className={heroGhostBtn}>
                <CheckCheck className="h-4 w-4" /> Segna tutte come lette
              </button>
            ) : undefined
          }
        >
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {views.map((v) => {
              const active = filter === v.value;
              return (
                <button
                  key={v.value}
                  onClick={() => setFilter(v.value)}
                  className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2 text-sm font-bold transition ${
                    active
                      ? 'border-teal-400 bg-teal-500 text-white shadow-[0_8px_24px_-8px_rgba(20,184,166,0.8)]'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:border-white/25 hover:bg-white/10'
                  }`}
                >
                  <v.icon className={`h-4 w-4 ${active ? '' : 'text-teal-300'}`} />
                  {v.label}
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${active ? 'bg-white text-teal-700' : 'bg-white/15 text-white'}`}>{v.count}</span>
                </button>
              );
            })}
          </div>
        </PageHero>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-2">
            {shown.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                <CheckCheck className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-3 text-sm font-bold text-[#0B192C]">{filter === 'unread' ? 'Nessuna notifica da leggere' : 'Nessuna notifica'}</p>
                {filter === 'unread' && notifications.length > 0 && (
                  <button onClick={() => setFilter('all')} className="mt-2 text-xs font-bold text-teal-700 hover:underline">
                    Vedi tutte le notifiche
                  </button>
                )}
              </div>
            ) : (
              pg.items.map((n) => {
                const m = metaOf(n.type);
                const body = (
                  <>
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white ${m.tone}`}>
                      <m.icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`truncate text-sm ${n.isRead ? 'font-semibold text-slate-700' : 'font-extrabold text-[#0B192C]'}`}>{n.title}</span>
                        <span className="shrink-0 text-[11px] text-slate-400" title={new Date(n.createdAt).toLocaleString('it-IT')}>
                          {relTime(n.createdAt, now)}
                        </span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-slate-600">{n.message}</span>
                    </span>
                    {n.linkUrl ? <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-teal-600" /> : null}
                    {!n.isRead && <span className="absolute left-1.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-teal-500" />}
                  </>
                );
                const cls = `group relative flex items-start gap-3 rounded-2xl border px-4 py-3 pl-5 transition ${
                  n.isRead ? 'border-slate-200 bg-white' : 'border-teal-200 bg-teal-50/50'
                } hover:border-teal-400`;
                return n.linkUrl ? (
                  <Link key={n.id} href={n.linkUrl} onClick={() => markRead(n)} className={cls}>
                    {body}
                  </Link>
                ) : (
                  <button key={n.id} onClick={() => markRead(n)} className={`${cls} w-full text-left`}>
                    {body}
                  </button>
                );
              })
            )}
            <Pager {...pg} />
          </div>

          <aside className="space-y-6 lg:sticky lg:top-20">
            <Panel title="Ricerche salvate" icon={Search} action={<Link href="/ricerca" className="text-xs font-bold text-teal-700 hover:underline">Nuova</Link>}>
              {savedSearches.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
                  Nessuna ricerca salvata. In <Link href="/ricerca" className="font-bold text-teal-700 hover:underline">Ricerca immobili</Link> imposta i filtri e premi
                  <strong> “Salva ricerca”</strong>: ti avviseremo quando arriva un immobile che corrisponde.
                </div>
              ) : (
                <div className="space-y-2">
                  {savedSearches.map((s) => (
                    <div key={s.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#0B192C]">{s.name}</p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{describeFilters(s.filters)}</p>
                        </div>
                        <button onClick={() => deleteSearch(s.id)} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Elimina">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${s.alertEnabled ? 'bg-teal-50 text-teal-700' : 'bg-slate-100 text-slate-500'}`}>
                          <BellRing className="h-3 w-3" /> {s.alertEnabled ? `Alert ${FREQUENCY[s.frequency] || s.frequency.toLowerCase()}` : 'Alert spento'}
                        </span>
                        <Link
                          href={`/ricerca?${new URLSearchParams(Object.entries(s.filters || {}).filter(([k]) => ['q', 'quartiere', 'comune', 'minScore'].includes(k))).toString()}`}
                          className="text-[11px] font-bold text-teal-700 hover:underline"
                        >
                          Apri
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
