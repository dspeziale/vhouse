'use client';

import { useState, useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Search,
  MessageSquareText,
  Radar,
  Map as MapIcon,
  BarChart3,
  Briefcase,
  Users,
  Calendar,
  Bell,
  Database,
  Settings,
  LogOut,
  Menu,
  X,
  Building2,
  Contact,
  Layers,
  Sparkles,
  Activity,
  UserCog,
  BookOpen,
  FileSignature,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Home,
  LineChart,
  CalendarClock,
  Server,
  Landmark,
  MapPinned,
  BadgePercent,
  Scale,
  Banknote,
  Lightbulb,
  Undo2,
  Repeat,
  Droplets,
  ShieldCheck,
  UserRoundSearch,
  Sun,
  Moon,
} from 'lucide-react';
import { canSeeIdeas } from '@/lib/ideas';
import AiAssistantDrawer from './AiAssistantDrawer';
import AppFooter from './AppFooter';
import PhoneBridge from './PhoneBridge';

type NavItem = { href: string; label: string; icon: typeof Settings; adminOnly?: boolean; ideasOnly?: boolean };
type NavGroup = { key: string; label: string; icon: typeof Settings; tone: keyof typeof TONES; items: NavItem[] };

/** Colori vivaci per gruppo (classi complete, lette da Tailwind). */
const TONES = {
  teal: { dot: 'bg-teal-400', icon: 'text-teal-600', active: 'from-teal-400 to-emerald-500 shadow-teal-500/40', bar: 'bg-teal-400', soft: 'bg-teal-50 text-teal-700' },
  sky: { dot: 'bg-sky-400', icon: 'text-sky-600', active: 'from-sky-400 to-blue-600 shadow-sky-500/40', bar: 'bg-sky-400', soft: 'bg-sky-50 text-sky-700' },
  violet: { dot: 'bg-emerald-400', icon: 'text-emerald-600', active: 'from-emerald-400 to-teal-500 shadow-emerald-500/40', bar: 'bg-emerald-400', soft: 'bg-emerald-50 text-emerald-700' },
  amber: { dot: 'bg-amber-400', icon: 'text-amber-600', active: 'from-amber-400 to-orange-500 shadow-amber-500/40', bar: 'bg-amber-400', soft: 'bg-amber-50 text-amber-700' },
  rose: { dot: 'bg-rose-400', icon: 'text-rose-600', active: 'from-rose-500 to-pink-500 shadow-rose-500/40', bar: 'bg-rose-400', soft: 'bg-rose-50 text-rose-700' },
  cyan: { dot: 'bg-cyan-400', icon: 'text-cyan-600', active: 'from-cyan-400 to-sky-500 shadow-cyan-500/40', bar: 'bg-cyan-400', soft: 'bg-cyan-50 text-cyan-700' },
  orange: { dot: 'bg-orange-400', icon: 'text-orange-600', active: 'from-orange-400 to-rose-500 shadow-orange-500/40', bar: 'bg-orange-400', soft: 'bg-orange-50 text-orange-700' },
  slate: { dot: 'bg-slate-300', icon: 'text-slate-500', active: 'from-slate-500 to-slate-700 shadow-slate-500/40', bar: 'bg-slate-300', soft: 'bg-slate-100 text-slate-600' },
} as const;

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'immobili',
    label: 'Immobili',
    icon: Home,
    tone: 'teal',
    items: [
      { href: '/ricerca', label: 'Ricerca immobili', icon: Search },
      { href: '/cerca', label: 'Cerca a parole', icon: MessageSquareText },
      { href: '/mappa', label: 'Mappa', icon: MapIcon },
      { href: '/immobili/da-assegnare', label: 'Da assegnare a zona', icon: MapPinned },
    ],
  },
  {
    key: 'occasioni',
    label: 'Occasioni',
    icon: BadgePercent,
    tone: 'cyan',
    items: [
      { href: '/affari', label: 'Affari', icon: BadgePercent },
      { href: '/inserzionisti', label: 'Inserzionisti', icon: UserRoundSearch },
      { href: '/opportunita', label: 'Opportunità', icon: Radar },
      { href: '/eredita', label: 'Eredità giacenti', icon: Scale },
      { href: '/npl', label: 'Crediti NPL', icon: Banknote },
      { href: '/prospecting', label: 'Prospecting', icon: Layers },
    ],
  },
  {
    key: 'ritirati',
    label: 'Ritirati',
    icon: Undo2,
    tone: 'orange',
    items: [
      { href: '/ritirati', label: 'Venduti e non venduti', icon: Undo2 },
      { href: '/ripubblicati', label: 'Ripubblicati', icon: Repeat },
    ],
  },
  {
    key: 'mercato',
    label: 'Mercato',
    icon: LineChart,
    tone: 'sky',
    items: [
      { href: '/analisi', label: 'Analisi di mercato', icon: BarChart3 },
      { href: '/analisi/omi', label: 'Quotazioni OMI', icon: Landmark },
      { href: '/analisi/liquidita', label: 'Liquidità delle zone', icon: Droplets },
      { href: '/atti', label: 'Atti di vendita', icon: FileSignature },
    ],
  },
  {
    key: 'clienti',
    label: 'Clienti',
    icon: Users,
    tone: 'violet',
    items: [
      { href: '/venditori', label: 'Venditori: privati e competitor', icon: Briefcase },
      { href: '/crm/venditori', label: 'Pipeline venditori', icon: Briefcase },
      { href: '/crm/acquirenti', label: 'Acquirenti', icon: Users },
      { href: '/contatti', label: 'Contatti', icon: Contact },
    ],
  },
  {
    key: 'attivita',
    label: 'Attività',
    icon: CalendarClock,
    tone: 'amber',
    items: [
      { href: '/agenda', label: 'Agenda', icon: Calendar },
      { href: '/alert', label: 'Alert', icon: Bell },
    ],
  },
  {
    key: 'dati',
    label: 'Dati',
    icon: Server,
    tone: 'rose',
    items: [
      { href: '/fonti', label: 'Fonti dati', icon: Database },
      { href: '/monitoraggio-fonti', label: 'Monitoraggio fonti', icon: Activity },
    ],
  },
  {
    key: 'sistema',
    label: 'Sistema',
    icon: Settings,
    tone: 'slate',
    items: [
      { href: '/utenti', label: 'Utenti', icon: UserCog, adminOnly: true },
      { href: '/audit', label: 'Registro attività', icon: ShieldCheck, adminOnly: true },
      { href: '/impostazioni', label: 'Impostazioni', icon: Settings },
      { href: '/guida', label: 'Guida', icon: BookOpen },
      { href: '/idee', label: 'Idee per vHouse', icon: Lightbulb, ideasOnly: true },
    ],
  },
];

/** Voce attiva: la più specifica che corrisponde all'indirizzo (/analisi/omi non accende anche /analisi). */
function activeHref(pathname: string): string | null {
  let best: string | null = null;
  for (const g of NAV_GROUPS)
    for (const it of g.items)
      if ((pathname === it.href || pathname.startsWith(it.href + '/')) && (!best || it.href.length > best.length)) best = it.href;
  return best;
}

const NAV_STATE_KEY = 'vhouse.nav';

export default function AppShell({
  children,
  title,
  subtitle,
  fullBleed = false,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  /** contenuto a tutta pagina sotto l'intestazione (es. la mappa): niente margini né piè di pagina */
  fullBleed?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [headerQuery, setHeaderQuery] = useState('');

  // registro attività: la pagina è stata davvero mostrata (i precaricamenti dei link non contano)
  useEffect(() => {
    if (!pathname) return;
    void fetch('/api/audit/view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: pathname }), keepalive: true }).catch(() => undefined);
  }, [pathname]);
  const [user, setUser] = useState<{ name: string; email: string; role: string } | null>(null);
  // utenti collegati: segnale di presenza ogni minuto, solo con la scheda visibile
  const [online, setOnline] = useState<{ count: number; users: { name: string; me: boolean }[] } | null>(null);
  useEffect(() => {
    let stop = false;
    const ping = () => {
      if (document.visibilityState !== 'visible') return;
      fetch('/api/presence', { method: 'POST' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!stop && d && typeof d.count === 'number') setOnline(d);
        })
        .catch(() => undefined);
    };
    ping();
    const t = window.setInterval(ping, 60_000);
    document.addEventListener('visibilitychange', ping);
    return () => {
      stop = true;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', ping);
    };
  }, []);
  // gruppi aperti/chiusi e barra ridotta a icone: ricordati nel browser
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [compact, setCompact] = useState(false);
  const current = activeHref(pathname);
  const currentGroup = NAV_GROUPS.find((g) => g.items.some((i) => i.href === current))?.key;

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(NAV_STATE_KEY) || '{}') as { open?: Record<string, boolean>; compact?: boolean };
      // eslint-disable-next-line react-hooks/set-state-in-effect -- stato letto dal browser dopo il montaggio
      setOpenGroups(s.open || {});
      setCompact(Boolean(s.compact));
    } catch {
      // stato non leggibile: valori predefiniti
    }
  }, []);

  function saveNav(open: Record<string, boolean>, c: boolean) {
    try {
      localStorage.setItem(NAV_STATE_KEY, JSON.stringify({ open, compact: c }));
    } catch {
      // archiviazione non disponibile
    }
  }
  // il gruppo della pagina corrente è aperto finché non lo si chiude esplicitamente
  const isOpen = (key: string) => openGroups[key] ?? key === currentGroup;
  function toggleGroup(key: string) {
    const next = { ...openGroups, [key]: !isOpen(key) };
    setOpenGroups(next);
    saveNav(next, compact);
  }
  function toggleCompact() {
    setCompact(!compact);
    saveNav(openGroups, !compact);
  }

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) setUser(d.user);
      })
      .catch(() => {});

    fetch('/api/notifications')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.unreadCount === 'number') setUnreadCount(d.unreadCount);
      })
      .catch(() => {});
  }, [pathname]);

  // tema: chiaro di default, scuro a scelta (salvato nel browser)
  const dark = useSyncExternalStore(
    (onChange) => {
      const o = new MutationObserver(onChange);
      o.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      return () => o.disconnect();
    },
    () => document.documentElement.classList.contains('theme-dark'),
    () => false
  );
  function toggleTheme() {
    const next = !dark;
    const c = document.documentElement.classList;
    c.toggle('theme-dark', next);
    c.toggle('theme-light', !next);
    try {
      localStorage.setItem('vh-theme', next ? 'dark' : 'light');
    } catch {}
  }

  const [loggingOut, setLoggingOut] = useState(false);
  async function handleLogout() {
    setLoggingOut(true);
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    // replace: con "indietro" non si torna alla pagina protetta; refresh svuota la cache del router
    router.replace('/login');
    router.refresh();
  }

  const badgeText = (n: number) => (n > 999 ? '999+' : String(n));
  const initials = (user?.name || '?')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const ROLE: Record<string, string> = { ADMIN: 'Amministratore', AGENT: 'Agente', VIEWER: 'Consultazione' };
  const iconBtn =
    'relative grid h-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:-translate-y-px hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700 active:translate-y-0 lg:h-9';

  return (
    <div className="min-h-screen text-slate-900">
      <PhoneBridge />
      {/* Mobile overlay */}
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Barra laterale staccata dalla pagina: fissa, a tutta altezza. Su computer scorre solo il menu; sul telefono scorre tutto il pannello (Safari non scorreva la lista interna) */}
      <aside
        className={`fixed left-0 top-0 z-40 flex h-[100dvh] w-[86vw] max-w-[300px] touch-pan-y flex-col overflow-y-auto overscroll-contain border-r border-slate-200 bg-white text-slate-700 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.35)] transition-all duration-200 lg:inset-y-3 lg:left-3 lg:h-auto lg:translate-x-0 lg:overflow-hidden lg:rounded-3xl lg:border ${
          compact ? 'lg:w-[84px]' : 'lg:w-[264px]'
        } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >

        {/* marchio e riduzione */}
        <div className={`relative flex items-center gap-2 px-4 pb-3 pt-4 ${compact ? 'lg:flex-col lg:px-2' : 'justify-between'}`}>
          <Link href="/" className="flex min-w-0 items-center gap-3" title="Dashboard">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 via-teal-500 to-amber-300 shadow-lg shadow-teal-500/30">
              <Building2 className="h-5 w-5 text-[#04121f]" />
            </div>
            <div className={`min-w-0 leading-tight ${compact ? 'lg:hidden' : ''}`}>
              <span className="block bg-gradient-to-r from-teal-700 to-amber-600 bg-clip-text text-[15px] font-black tracking-[0.18em] text-transparent">vHOUSE</span>
              <span className="block truncate text-[9.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">Real estate intelligence</span>
            </div>
          </Link>
          <button
            onClick={toggleCompact}
            title={compact ? 'Espandi il menu' : 'Riduci il menu a icone'}
            className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 lg:grid"
          >
            {compact ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          </button>
          <button onClick={() => setSidebarOpen(false)} className="grid h-10 w-10 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:hidden" title="Chiudi">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* utente, in alto: avatar, nome, ruolo e azioni rapide */}
        <div className={`relative mx-3 mb-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 ${compact ? 'lg:mx-2 lg:p-2' : ''}`}>
          <div className={`flex items-center gap-3 ${compact ? 'lg:justify-center' : ''}`}>
            <Link
              href="/impostazioni"
              title={user ? `${user.name} · ${user.email}` : 'Impostazioni'}
              className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-teal-400 to-amber-300 text-sm font-black text-[#04121f] ring-2 ring-white"
            >
              {initials}
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-400" />
            </Link>
            <div className={`min-w-0 flex-1 ${compact ? 'lg:hidden' : ''}`}>
              <p className="truncate text-sm font-bold text-slate-900">{user?.name || '…'}</p>
              <p className="truncate text-[11px] text-slate-400">{user ? `${ROLE[user.role] || user.role} · ${user.email}` : ''}</p>
            </div>
          </div>
          <div className={`mt-3 grid gap-1.5 ${compact ? 'lg:mt-2 lg:grid-cols-1' : 'grid-cols-5'}`}>
            <Link href="/alert" onClick={() => setSidebarOpen(false)} className={iconBtn} title="Notifiche e alert">
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 rounded-full bg-amber-400 px-1.5 py-px text-[9px] font-black text-slate-950 shadow">{badgeText(unreadCount)}</span>
              )}
            </Link>
            <button onClick={() => setAiOpen(true)} className={iconBtn} title="Chiedi all'assistente AI">
              <Sparkles className="h-4 w-4 text-teal-600" />
            </button>
            <button onClick={toggleTheme} className={iconBtn} title={dark ? 'Passa al tema chiaro' : 'Passa al tema scuro'} aria-label={dark ? 'Tema chiaro' : 'Tema scuro'}>
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link href="/impostazioni" onClick={() => setSidebarOpen(false)} className={iconBtn} title="Impostazioni">
              <Settings className="h-4 w-4" />
            </Link>
            <button onClick={handleLogout} disabled={loggingOut} className={`${iconBtn} hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50`} title="Esci">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="vh-scroll relative shrink-0 space-y-1 px-3 pb-4 pt-2 lg:min-h-0 lg:flex-1 lg:shrink lg:overflow-y-auto lg:overscroll-contain">
          {/* Dashboard: voce singola */}
          <Link
            href="/"
            onClick={() => setSidebarOpen(false)}
            title="Dashboard"
            className={`mb-2 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-bold transition-all ${
              pathname === '/'
                ? 'bg-teal-50 text-teal-900 ring-1 ring-inset ring-teal-200/70 shadow-[inset_3px_0_0_#0d9488]'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            } ${compact ? 'lg:justify-center lg:px-0' : ''}`}
          >
            <LayoutDashboard className="h-[18px] w-[18px] shrink-0" />
            <span className={compact ? 'lg:hidden' : ''}>Dashboard</span>
          </Link>

          {NAV_GROUPS.map((group) => {
            const tone = TONES[group.tone];
            const items = group.items.filter((item) => (!item.adminOnly || user?.role === 'ADMIN') && (!item.ideasOnly || canSeeIdeas(user?.email)));
            if (!items.length) return null;
            const open = isOpen(group.key);
            const hasActive = group.key === currentGroup;
            const GroupIcon = group.icon;
            const badge = group.key === 'attivita' && unreadCount > 0 ? unreadCount : 0;
            return (
              <div key={group.key} className="rounded-2xl">
                {/* intestazione del gruppo: apre/chiude il sottomenu (nascosta nella barra a icone) */}
                <button
                  onClick={() => toggleGroup(group.key)}
                  aria-expanded={open}
                  className={`group flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition ${
                    hasActive ? 'bg-slate-50' : 'hover:bg-slate-50'
                  } ${compact ? 'lg:hidden' : ''}`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={`grid h-7 w-7 place-items-center rounded-lg ${tone.soft}`}>
                      <GroupIcon className="h-4 w-4" />
                    </span>
                    <span className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-slate-600">{group.label}</span>
                    {badge > 0 && !open && <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">{badgeText(badge)}</span>}
                  </span>
                  <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform duration-200 group-hover:text-slate-700 ${open ? 'rotate-0' : '-rotate-90'}`} />
                </button>
                {compact && <div className={`mx-auto my-2 hidden h-0.5 w-6 rounded-full lg:block ${tone.bar}`} />}

                {/* sottomenu: altezza animata con grid-rows */}
                <div className={`grid transition-[grid-template-rows] duration-200 ${open || compact ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'} ${compact && !open ? 'max-lg:grid-rows-[0fr]' : ''}`}>
                  <div className="overflow-hidden">
                    <div className={`relative mt-1 space-y-0.5 pb-1 ${compact ? 'lg:ml-0 lg:pl-0' : 'ml-[22px] border-l border-slate-200 pl-3'}`}>
                      {items.map((item) => {
                        const active = item.href === current;
                        const Icon = item.icon;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            title={item.label}
                            onClick={() => setSidebarOpen(false)}
                            className={`group relative flex items-center justify-between rounded-xl px-3 py-2 text-[13px] font-semibold transition-all ${
                              active ? 'bg-teal-50 text-teal-900 ring-1 ring-inset ring-teal-200/70 shadow-[inset_3px_0_0_#0d9488]' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                            } ${compact ? 'lg:justify-center lg:px-0' : ''}`}
                          >
                            <span className="flex items-center gap-2.5">
                              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-teal-700' : `${tone.icon} opacity-80 group-hover:opacity-100`}`} />
                              <span className={compact ? 'lg:hidden' : ''}>{item.label}</span>
                            </span>
                            {item.href === '/alert' && unreadCount > 0 && (
                              <span className={`rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 ${compact ? 'lg:absolute lg:-right-1 lg:-top-1' : ''}`}>
                                {badgeText(unreadCount)}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        {/* piede della barra: versione e utenti collegati */}
        <div
          className={`relative flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-[10px] text-slate-400 ${
            compact ? 'lg:flex-col lg:justify-center lg:px-1' : ''
          }`}
        >
          <span>v{process.env.NEXT_PUBLIC_APP_VERSION || ''}</span>
          {online && (
            <span
              className="group relative inline-flex cursor-default items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700"
            >
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              <span className="tabular-nums">{online.count}</span>
              <span className={compact ? 'lg:hidden' : ''}>{online.count === 1 ? 'collegato' : 'collegati'}</span>
              <span className="pointer-events-none absolute bottom-full right-0 z-50 mb-2 hidden min-w-40 rounded-xl border border-slate-200 bg-white p-2 text-left text-[11px] font-medium text-slate-700 shadow-xl group-hover:block">
                <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-slate-400">Collegati adesso</span>
                {online.users.map((u, i) => (
                  <span key={i} className="flex items-center gap-1.5 py-0.5">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                    {u.name}
                    {u.me && <span className="text-slate-500">(tu)</span>}
                  </span>
                ))}
              </span>
            </span>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className={`flex min-w-0 flex-col transition-[padding] duration-200 ${fullBleed ? 'h-[100dvh]' : 'min-h-screen'} ${compact ? 'lg:pl-[100px]' : 'lg:pl-[280px]'}`}>
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl px-3 py-2.5 sm:px-4 sm:py-3.5 lg:px-8 before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-gradient-to-r before:from-teal-500 before:via-teal-400 before:to-amber-400">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Apri il menu"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              {title && (
                <h1 className="truncate text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                  {title}
                </h1>
              )}
              {subtitle && <p className="line-clamp-1 text-[11px] text-slate-500 sm:text-xs">{subtitle}</p>}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = headerQuery.trim();
                const url = q ? `/ricerca?q=${encodeURIComponent(q)}&contract=ALL` : '/ricerca';
                // già su /ricerca: i filtri si leggono dall'indirizzo all'apertura, quindi si ricarica
                if (pathname === '/ricerca') window.location.assign(url);
                else router.push(url);
                setHeaderQuery('');
              }}
              className="relative hidden md:block"
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={headerQuery}
                onChange={(e) => setHeaderQuery(e.target.value)}
                placeholder="Cerca immobili…"
                className="w-64 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-[#0B192C] placeholder:text-slate-400 focus:w-80 focus:border-teal-600 focus:bg-white focus:outline-none transition-all"
              />
            </form>
            <Link href="/alert" className="relative grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 lg:hidden" title="Notifiche e Alert">
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 rounded-full bg-amber-400 px-1.5 py-px text-[9px] font-black text-slate-950">{badgeText(unreadCount)}</span>
              )}
            </Link>
          </div>
        </header>

        {fullBleed ? (
          <main className="relative min-h-0 w-full flex-1">{children}</main>
        ) : (
          <>
            <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 sm:p-4 lg:p-8">
              {children}
            </main>
            <AppFooter />
          </>
        )}
      </div>

      <AiAssistantDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
    </div>
  );
}
