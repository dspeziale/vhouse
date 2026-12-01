'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Search,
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
} from 'lucide-react';
import AiAssistantDrawer from './AiAssistantDrawer';
import AppFooter from './AppFooter';

const NAV_GROUPS: { label: string; items: { href: string; label: string; icon: typeof Settings; adminOnly?: boolean }[] }[] = [
  {
    label: 'Immobili',
    items: [
      { href: '/', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/ricerca', label: 'Ricerca immobili', icon: Search },
      { href: '/opportunita', label: 'Opportunità', icon: Radar },
      { href: '/mappa', label: 'Mappa', icon: MapIcon },
      { href: '/prospecting', label: 'Prospecting', icon: Layers },
      { href: '/analisi', label: 'Analisi di mercato', icon: BarChart3 },
      { href: '/atti', label: 'Atti di vendita', icon: FileSignature },
    ],
  },
  {
    label: 'Clienti',
    items: [
      { href: '/crm/venditori', label: 'Venditori', icon: Briefcase },
      { href: '/crm/acquirenti', label: 'Acquirenti', icon: Users },
      { href: '/contatti', label: 'Contatti', icon: Contact },
      { href: '/agenda', label: 'Agenda', icon: Calendar },
    ],
  },
  {
    label: 'Sistema',
    items: [
      { href: '/alert', label: 'Alert', icon: Bell },
      { href: '/fonti', label: 'Fonti dati', icon: Database },
      { href: '/monitoraggio-fonti', label: 'Monitoraggio fonti', icon: Activity },
      { href: '/utenti', label: 'Utenti', icon: UserCog, adminOnly: true },
      { href: '/impostazioni', label: 'Impostazioni', icon: Settings },
      { href: '/guida', label: 'Guida', icon: BookOpen },
    ],
  },
];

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
    <div className="min-h-screen flex bg-[#F4F7FA] text-slate-900">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Obsidian Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#060D1A] text-white flex flex-col border-r border-white/5 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="relative flex items-center justify-between px-5 py-5 border-b border-white/10 overflow-hidden">
          <div className="pointer-events-none absolute -top-10 -left-10 h-28 w-28 rounded-full bg-teal-500/20 blur-2xl" />
          <Link href="/" className="relative flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-600 shadow-lg shadow-teal-500/25">
              <Building2 className="h-5 w-5 text-white" />
            </div>
            <div className="leading-tight">
              <span className="block text-[10px] font-bold uppercase tracking-[0.2em] text-teal-400">
                vHouse
              </span>
              <span className="block text-xs font-bold tracking-wide text-white">
                ROMA INTELLIGENCE
              </span>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.filter((item) => !item.adminOnly || user?.role === 'ADMIN').map((item) => {
                  const active =
                    item.href === '/'
                      ? pathname === '/'
                      : pathname.startsWith(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={`group flex items-center justify-between rounded-xl px-3 py-2 text-[13px] font-medium transition-all ${
                        active
                          ? 'bg-teal-500 text-white border border-teal-400 shadow-[0_8px_24px_-10px_rgba(20,184,166,0.9)]'
                          : 'text-slate-400 hover:bg-white/5 hover:text-white border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${
                            active ? 'text-white' : 'text-slate-500 group-hover:text-slate-300'
                          }`}
                        />
                        {item.label}
                      </span>
                      {item.href === '/alert' && unreadCount > 0 && (
                        <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                          {unreadCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3 space-y-2.5 bg-[#040913]">
          <button
            onClick={() => setAiOpen(true)}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 px-3 py-2.5 text-xs font-bold text-white shadow-lg shadow-teal-500/20 hover:brightness-110 transition"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Chiedi all&apos;assistente AI
          </button>

          {user && (
            <div className="flex items-center justify-between rounded-xl bg-white/5 border border-white/5 px-3 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-500/20 text-[11px] font-bold text-teal-300">
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{user.name}</p>
                  <p className="truncate text-[10px] text-slate-400">{user.role}</p>
                </div>
              </div>
              <button
                onClick={handleLogout}
                disabled={loggingOut}
                title="Esci"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white transition disabled:opacity-50"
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
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-white/80 backdrop-blur-md px-4 py-3.5 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              {title && (
                <h1 className="text-lg font-extrabold tracking-tight text-[#0B192C]">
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
