'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Bell, CheckCheck, Trash2, ArrowUpRight } from 'lucide-react';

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
  createdAt: string;
}

export default function AlertPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearchItem[]>([]);

  async function load() {
    const [nRes, sRes] = await Promise.all([
      fetch('/api/notifications'),
      fetch('/api/saved-searches'),
    ]);
    if (nRes.ok) {
      const n = await nRes.json();
      setNotifications(n.notifications || []);
    }
    if (sRes.ok) {
      const s = await sRes.json();
      setSavedSearches(s.savedSearches || []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function markAllRead() {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAllRead: true }),
    });
    load();
  }

  async function deleteSearch(id: string) {
    await fetch(`/api/saved-searches?id=${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <AppShell
      title="Alert & Notifiche Automatiche"
      subtitle="Monitoraggio ribassi, nuove opportunità, appuntamenti imminenti e ricerche salvate"
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B192C] flex items-center gap-2">
              <Bell className="h-4 w-4 text-teal-600" /> Centro Notifiche
            </h3>
            <button
              onClick={markAllRead}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Segna tutte lette
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`py-3 px-3 rounded-lg ${n.isRead ? 'bg-white' : 'bg-teal-50/60'}`}
              >
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-bold text-teal-800">{n.type}</span>
                  <span className="text-slate-400">
                    {new Date(n.createdAt).toLocaleString('it-IT')}
                  </span>
                </div>
                <p className="text-sm font-semibold text-[#0B192C]">{n.title}</p>
                <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                {n.linkUrl && (
                  <Link
                    href={n.linkUrl}
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                  >
                    Apri dettaglio <ArrowUpRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0B192C]">Ricerche Salvate &amp; Criteri Alert</h3>
          {savedSearches.length === 0 ? (
            <p className="text-xs text-slate-500">
              Nessuna ricerca salvata. Vai su{' '}
              <Link href="/ricerca" className="text-teal-700 underline">
                Ricerca immobili
              </Link>{' '}
              per salvare un alert personalizzato.
            </p>
          ) : (
            <div className="space-y-2">
              {savedSearches.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#0B192C]">{s.name}</p>
                    <p className="text-slate-500">Frequenza: {s.frequency}</p>
                  </div>
                  <button
                    onClick={() => deleteSearch(s.id)}
                    className="text-slate-400 hover:text-red-600"
                    title="Elimina alert"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
