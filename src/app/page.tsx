'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {
  Building2,
  Radar,
  TrendingDown,
  Bookmark,
  Users,
  Briefcase,
  Calendar,
  CheckSquare,
  PlusCircle,
  ArrowUpRight,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';

interface DashboardData {
  kpis: {
    totalProperties: number;
    newToday: number;
    priceReducedCount: number;
    favoritesCount: number;
    opportunitiesCount: number;
    sellerContactsCount: number;
    buyerContactsCount: number;
    upcomingAppointments: number;
    acquiredMandatesCount: number;
    pendingTasksCount: number;
  };
  zoneChart: Array<{ quartiere: string; avgPriceSqm: number; count: number }>;
  priceTrend: Array<{ period: string; avgAskingSqm: number }>;
  recentProperties: Array<{
    id: string;
    title: string;
    price: number;
    pricePerSqm: number;
    surfaceSqm: number;
    quartiere: string | null;
    isDemoData: boolean;
    aiAnalyses: Array<{ opportunityScore: number }>;
  }>;
  topOpportunities: Array<{
    id: string;
    title: string;
    price: number;
    pricePerSqm: number;
    quartiere: string | null;
    isDemoData: boolean;
    aiAnalyses: Array<{ opportunityScore: number; deviationPct: number }>;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/dashboard')
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <AppShell
      title="Dashboard Operativa"
      subtitle="Panoramica Roma e provincia — Ricerca Acquirenti & Acquisizione Incarichi"
    >
      {loading || !data?.kpis ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 animate-pulse">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200" />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Transparency Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs text-teal-900">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-teal-700 shrink-0" />
              <span>
                <strong>Trasparenza Dati:</strong> Gli annunci contrassegnati con badge{' '}
                <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                  DEMO
                </span>{' '}
                sono dati dimostrativi iniziali. I valori di mercato indicano{' '}
                <strong>prezzi richiesti</strong> e non prezzi effettivi di compravendita.
              </span>
            </div>
            <Link
              href="/ricerca"
              className="font-semibold text-teal-700 hover:underline flex items-center gap-1"
            >
              Importa CSV o aggiungi immobile <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Activity A: Ricerca Immobili per Acquirenti */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                A. Ricerca Immobili &amp; Proposte Acquirenti
              </h2>
              <Link href="/ricerca" className="text-xs font-semibold text-teal-700 hover:underline">
                Vai a Ricerca avanzata →
              </Link>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <KpiCard
                label="Immobili nel DB"
                value={data.kpis.totalProperties}
                icon={Building2}
                accent="navy"
              />
              <KpiCard
                label="Nuovi oggi"
                value={data.kpis.newToday}
                icon={PlusCircle}
                accent="teal"
              />
              <KpiCard
                label="Opportunità AI (≥75)"
                value={data.kpis.opportunitiesCount}
                icon={Radar}
                accent="teal"
              />
              <KpiCard
                label="Ribassi di prezzo"
                value={data.kpis.priceReducedCount}
                icon={TrendingDown}
                accent="amber"
              />
              <KpiCard
                label="Immobili salvati"
                value={data.kpis.favoritesCount}
                icon={Bookmark}
                accent="navy"
              />
              <KpiCard
                label="Contatti acquirenti"
                value={data.kpis.buyerContactsCount}
                icon={Users}
                accent="teal"
              />
            </div>
          </section>

          {/* Activity B: Acquisizione Incarichi */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                B. Acquisizione Nuovi Incarichi &amp; Agenda
              </h2>
              <Link href="/crm/venditori" className="text-xs font-semibold text-teal-700 hover:underline">
                Vai a CRM Venditori →
              </Link>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                label="Contatti proprietari"
                value={data.kpis.sellerContactsCount}
                icon={Briefcase}
                accent="navy"
              />
              <KpiCard
                label="Incarichi acquisiti"
                value={data.kpis.acquiredMandatesCount}
                icon={CheckSquare}
                accent="teal"
              />
              <KpiCard
                label="Appuntamenti in programma"
                value={data.kpis.upcomingAppointments}
                icon={Calendar}
                accent="navy"
              />
              <KpiCard
                label="Attività in sospeso"
                value={data.kpis.pendingTasksCount}
                icon={CheckSquare}
                accent="amber"
              />
            </div>
          </section>

          {/* Charts */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-[#0B192C]">
                Prezzo richiesto medio (€/mq) per quartiere
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Elaborato sui soli annunci presenti nel database
              </p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.zoneChart.slice(0, 10)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="quartiere" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: unknown) => [
                        `€${Number(val).toLocaleString('it-IT')}/mq`,
                        'Prezzo richiesto medio',
                      ]}
                    />
                    <Bar dataKey="avgPriceSqm" fill="#0B192C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-[#0B192C]">
                Andamento prezzi richiesti (€/mq) — Roma
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Serie storica mensile (dati dimostrativi di riferimento)
              </p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.priceTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                    <Tooltip
                      formatter={(val: unknown) => [
                        `€${Number(val).toLocaleString('it-IT')}/mq`,
                        'Media richiesta',
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="avgAskingSqm"
                      stroke="#0D9488"
                      fill="#0D9488"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Lists */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[#0B192C]">
                  Top Opportunity Radar
                </h3>
                <Link href="/opportunita" className="text-xs font-semibold text-teal-700 hover:underline">
                  Vedi tutte →
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {data.topOpportunities.map((p) => {
                  const score = p.aiAnalyses[0]?.opportunityScore ?? 0;
                  const dev = p.aiAnalyses[0]?.deviationPct ?? 0;
                  return (
                    <Link
                      key={p.id}
                      href={`/immobili/${p.id}`}
                      className="flex items-center justify-between py-3 hover:bg-slate-50 px-2 rounded-lg transition"
                    >
                      <div className="min-w-0 pr-3">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {p.title}
                          </p>
                          {p.isDemoData && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              DEMO
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {p.quartiere || 'Roma'} • €{p.price.toLocaleString('it-IT')} (
                          {p.pricePerSqm.toLocaleString('it-IT')} €/mq • {dev > 0 ? '+' : ''}
                          {dev}%)
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-teal-600 px-2.5 py-1 text-xs font-bold text-white">
                        {score}/100
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[#0B192C]">
                  Ultimi immobili censiti
                </h3>
                <Link href="/ricerca" className="text-xs font-semibold text-teal-700 hover:underline">
                  Cerca tutti →
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {data.recentProperties.map((p) => (
                  <Link
                    key={p.id}
                    href={`/immobili/${p.id}`}
                    className="flex items-center justify-between py-3 hover:bg-slate-50 px-2 rounded-lg transition"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {p.title}
                        </p>
                        {p.isDemoData && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            DEMO
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {p.quartiere || 'Roma'} • {p.surfaceSqm} mq • €
                        {p.pricePerSqm.toLocaleString('it-IT')}/mq
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold text-[#0B192C]">
                      €{p.price.toLocaleString('it-IT')}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  accent: 'navy' | 'teal' | 'amber';
}) {
  const badgeClass =
    accent === 'teal'
      ? 'bg-teal-50 text-teal-700'
      : accent === 'amber'
      ? 'bg-amber-50 text-amber-700'
      : 'bg-slate-100 text-[#0B192C]';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <div className={`rounded-lg p-1.5 ${badgeClass}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="text-2xl font-bold text-[#0B192C]">{value}</p>
    </div>
  );
}
