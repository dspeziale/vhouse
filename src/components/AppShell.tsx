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
} from 'lucide-react';
import AiAssistantDrawer from './AiAssistantDrawer';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/ricerca', label: 'Ricerca immobili', icon: Search },
  { href: '/prospecting', label: 'Prospecting & Dialer', icon: Layers },
  { href: '/opportunita', label: 'Opportunity Radar', icon: Radar },
  { href: '/mappa', label: 'Mappa', icon: MapIcon },
  { href: '/analisi', label: 'Market Intelligence', icon: BarChart3 },
  { href: '/crm/venditori', label: 'CRM Venditori', icon: Briefcase },
  { href: '/crm/acquirenti', label: 'CRM Acquirenti', icon: Users },
  { href: '/contatti', label: 'Contatti', icon: Contact },
  { href: '/agenda', label: 'Agenda', icon: Calendar },
  { href: '/alert', label: 'Alert', icon: Bell },
  { href: '/fonti', label: 'Fonti dati', icon: Database },
  { href: '/impostazioni', label: 'Impostazioni', icon: Settings },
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

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0B192C] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 shadow-sm">
              <Building2 className="h-5 w-5 text-white" />
            </div>
            <div className="leading-tight">
              <span className="block text-xs font-bold tracking-wider text-teal-400">
                ROMA
              </span>
              <span className="block text-xs font-semibold tracking-wide text-white">
                REAL ESTATE INTEL
              </span>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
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
                className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.href === '/alert' && unreadCount > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 space-y-2">
          <button
            onClick={() => setAiOpen(true)}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-teal-600/20 border border-teal-500/40 px-3 py-2.5 text-xs font-semibold text-teal-300 hover:bg-teal-600 hover:text-white transition"
          >
            <Bot className="h-4 w-4" />
            AI Assistant Roma
          </button>

          {user && (
            <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-white">{user.name}</p>
                <p className="truncate text-[10px] text-slate-400">{user.role}</p>
              </div>
              <button
                onClick={handleLogout}
                title="Disconnetti"
                className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 backdrop-blur px-4 py-3.5 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              {title && <h1 className="text-lg font-bold text-[#0B192C]">{title}</h1>}
              {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setAiOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-teal-600/30 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100 transition"
            >
              <Bot className="h-3.5 w-3.5" />
              Chiedi all&apos;AI
            </button>
            <Link
              href="/alert"
              className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
              title="Notifiche e Alert"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      <AiAssistantDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
    </div>
  );
}
