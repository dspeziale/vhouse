'use client';

import { useState, useEffect } from 'react';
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
  Bot,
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
  Droplets,
} from 'lucide-react';
import { canSeeIdeas } from '@/lib/ideas';
import AiAssistantDrawer from './AiAssistantDrawer';
import AppFooter from './AppFooter';

type NavItem = { href: string; label: string; icon: typeof Settings; adminOnly?: boolean; ideasOnly?: boolean };
type NavGroup = { key: string; label: string; icon: typeof Settings; tone: keyof typeof TONES; items: NavItem[] };

/** Colori vivaci per gruppo (classi complete, lette da Tailwind). */
const TONES = {
  teal: { dot: 'bg-teal-400', icon: 'text-teal-300', active: 'from-teal-400 to-emerald-500 shadow-teal-500/40', bar: 'bg-teal-400', soft: 'bg-teal-400/15 text-teal-200' },
  sky: { dot: 'bg-sky-400', icon: 'text-sky-300', active: 'from-sky-400 to-blue-600 shadow-sky-500/40', bar: 'bg-sky-400', soft: 'bg-sky-400/15 text-sky-200' },
  violet: { dot: 'bg-emerald-400', icon: 'text-emerald-300', active: 'from-emerald-400 to-teal-500 shadow-emerald-500/40', bar: 'bg-emerald-400', soft: 'bg-emerald-400/15 text-emerald-200' },
  amber: { dot: 'bg-amber-400', icon: 'text-amber-300', active: 'from-amber-400 to-orange-500 shadow-amber-500/40', bar: 'bg-amber-400', soft: 'bg-amber-400/15 text-amber-200' },
  rose: { dot: 'bg-rose-400', icon: 'text-rose-300', active: 'from-rose-500 to-pink-500 shadow-rose-500/40', bar: 'bg-rose-400', soft: 'bg-rose-400/15 text-rose-200' },
  slate: { dot: 'bg-slate-300', icon: 'text-slate-300', active: 'from-slate-500 to-slate-700 shadow-slate-500/40', bar: 'bg-slate-300', soft: 'bg-white/10 text-slate-200' },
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
      { href: '/affari', label: 'Affari', icon: BadgePercent },
      { href: '/eredita', label: 'Eredità giacenti', icon: Scale },
      { href: '/npl', label: 'Crediti NPL', icon: Banknote },
      { href: '/ritirati', label: 'Ritirati e ripubblicati', icon: Undo2 },
      { href: '/opportunita', label: 'Opportunità', icon: Radar },
      { href: '/mappa', label: 'Mappa', icon: MapIcon },
      { href: '/prospecting', label: 'Prospecting', icon: Layers },
      { href: '/immobili/da-assegnare', label: 'Da assegnare a zona', icon: MapPinned },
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
      { href: '/crm/venditori', label: 'Venditori', icon: Briefcase },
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
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [headerQuery, setHeaderQuery] = useState('');
  const [user, setUser] = useState<{ name: string; email: string; role: string } | null>(null);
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

  const [loggingOut, setLoggingOut] = useState(false);
  async function handleLogout() {
    setLoggingOut(true);
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    // replace: con "indietro" non si torna alla pagina protetta; refresh svuota la cache del router
    router.replace('/login');
    router.refresh();
  }

  return (
    <div className="min-h-screen flex text-slate-900">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Barra laterale: gruppi con sottomenu che si aprono e chiudono; su desktop riducibile a icone */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-white/10 dark-island bg-gradient-to-b from-[#081428] via-[#071022] to-[#050b17] text-white transition-all duration-200 lg:static lg:translate-x-0 ${
          compact ? 'lg:w-[76px]' : 'lg:w-64'
        } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="relative flex items-center justify-between overflow-hidden border-b border-white/10 px-4 py-5">
          <div className="pointer-events-none absolute -left-10 -top-10 h-32 w-32 rounded-full bg-amber-300/15 blur-2xl" />
          <div className="pointer-events-none absolute -right-8 top-2 h-20 w-20 rounded-full bg-teal-400/30 blur-2xl" />
          <Link href="/" className="relative flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 via-teal-500 to-amber-300 shadow-lg shadow-teal-500/30">
              <Building2 className="h-5 w-5 text-white" />
            </div>
            <div className={`leading-tight ${compact ? 'lg:hidden' : ''}`}>
              <span className="block bg-gradient-to-r from-teal-200 to-amber-200 bg-clip-text text-[11px] font-black uppercase tracking-[0.22em] text-transparent">vHouse</span>
              <span className="block text-xs font-bold tracking-wide text-white">REAL ESTATE INTELLIGENCE</span>
            </div>
          </Link>
          <button onClick={() => setSidebarOpen(false)} className="text-slate-300 hover:text-white lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {/* Dashboard: voce singola */}
          <Link
            href="/"
            onClick={() => setSidebarOpen(false)}
            title="Dashboard"
            className={`mb-2 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-bold transition-all ${
              pathname === '/'
                ? 'bg-white/[0.08] text-white ring-1 ring-inset ring-amber-200/25 shadow-[inset_3px_0_0_#e3c27a,0_8px_24px_-12px_rgba(0,0,0,0.6)]'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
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
                    hasActive ? 'bg-white/[0.07]' : 'hover:bg-white/[0.06]'
                  } ${compact ? 'lg:hidden' : ''}`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={`grid h-7 w-7 place-items-center rounded-lg ${tone.soft}`}>
                      <GroupIcon className="h-4 w-4" />
                    </span>
                    <span className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-white/90">{group.label}</span>
                    {badge > 0 && !open && <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">{badge}</span>}
                  </span>
                  <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform duration-200 group-hover:text-white ${open ? 'rotate-0' : '-rotate-90'}`} />
                </button>
                {compact && <div className={`mx-auto my-2 hidden h-0.5 w-6 rounded-full lg:block ${tone.bar}`} />}

                {/* sottomenu: altezza animata con grid-rows */}
                <div className={`grid transition-[grid-template-rows] duration-200 ${open || compact ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'} ${compact && !open ? 'max-lg:grid-rows-[0fr]' : ''}`}>
                  <div className="overflow-hidden">
                    <div className={`relative mt-1 space-y-0.5 pb-1 ${compact ? 'lg:ml-0 lg:pl-0' : 'ml-[22px] border-l border-white/10 pl-3'}`}>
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
                              active ? 'bg-white/[0.08] text-white ring-1 ring-inset ring-amber-200/25 shadow-[inset_3px_0_0_#e3c27a,0_8px_24px_-12px_rgba(0,0,0,0.6)]' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                            } ${compact ? 'lg:justify-center lg:px-0' : ''}`}
                          >
                            <span className="flex items-center gap-2.5">
                              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : `${tone.icon} opacity-80 group-hover:opacity-100`}`} />
                              <span className={compact ? 'lg:hidden' : ''}>{item.label}</span>
                            </span>
                            {item.href === '/alert' && unreadCount > 0 && (
                              <span className={`rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 ${compact ? 'lg:absolute lg:-right-1 lg:-top-1' : ''}`}>
                                {unreadCount}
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

        <div className="space-y-2.5 border-t border-white/10 bg-black/20 p-3">
          <button
            onClick={toggleCompact}
            title={compact ? 'Espandi il menu' : 'Riduci il menu a icone'}
            className="hidden w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-[11px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white lg:flex"
          >
            {compact ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            <span className={compact ? 'lg:hidden' : ''}>Riduci menu</span>
          </button>
          <button
            onClick={() => setAiOpen(true)}
            title="Chiedi all'assistente AI"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-400 via-teal-300 to-amber-300 px-3 py-2.5 text-xs font-bold text-[#04121f] shadow-lg shadow-teal-500/25 transition hover:brightness-110"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className={compact ? 'lg:hidden' : ''}>Chiedi all&apos;assistente AI</span>
          </button>

          {user && (
            <div className={`flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 ${compact ? 'lg:justify-center lg:px-1' : ''}`}>
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-amber-400 text-[11px] font-bold text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
                <div className={`min-w-0 ${compact ? 'lg:hidden' : ''}`}>
                  <p className="truncate text-xs font-semibold text-white">{user.name}</p>
                  <p className="truncate text-[10px] text-slate-400">{user.role}</p>
                </div>
              </div>
              <button
                onClick={handleLogout}
                disabled={loggingOut}
                title="Esci"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50 ${compact ? 'lg:hidden' : ''}`}
              >
                <LogOut className="h-3.5 w-3.5" />
                Esci
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/[0.07] bg-[#060d1b]/75 backdrop-blur-xl px-4 py-3.5 lg:px-8 before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-gradient-to-r before:from-teal-400 before:via-teal-300 before:to-amber-300">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              {title && (
                <h1 className="bg-gradient-to-r from-white via-[#c9f5ee] to-[#f0d9a0] bg-clip-text text-lg font-extrabold tracking-tight text-transparent">
                  {title}
                </h1>
              )}
              {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = headerQuery.trim();
                const url = q ? `/ricerca?q=${encodeURIComponent(q)}` : '/ricerca';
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
                className="w-56 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-[#0B192C] placeholder:text-slate-400 focus:w-72 focus:border-teal-600 focus:bg-white focus:outline-none transition-all"
              />
            </form>
            <button
              onClick={() => setAiOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-teal-500/30 bg-teal-50/80 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 transition"
            >
              <Bot className="h-3.5 w-3.5 text-teal-600" />
              Assistente AI
            </button>
            <Link
              href="/alert"
              className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 transition"
              title="Notifiche e Alert"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 text-[10px] font-bold text-white shadow-xs">
                  {unreadCount}
                </span>
              )}
            </Link>
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              title={user ? `Esci (${user.email})` : 'Esci'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 transition disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{loggingOut ? 'Uscita…' : 'Esci'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
        <AppFooter />
      </div>

      <AiAssistantDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
    </div>
  );
}
