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
  Upload,
  Layers,
  MapPin,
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
      title="Control Room — Roma"
      subtitle="Panoramica operativa per Ricerca Acquirenti e Acquisizione Incarichi"
    >
      {loading || !data?.kpis ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 animate-pulse">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200/80" />
          ))}
        </div>
      ) : (
        <div className="space-y-7">
          {/* Welcome / Quick Command Bar */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#060D1A] via-[#0B192C] to-[#0F3D3E] p-6 text-white shadow-lg">
            <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-teal-400/20 blur-3xl" />
            <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-teal-400">
                  vHouse Intelligence
                </p>
                <h2 className="text-xl font-extrabold tracking-tight mt-0.5">
                  {data.kpis.totalProperties === 0
                    ? 'Inizia caricando i tuoi primi immobili reali su Roma'
                    : `${data.kpis.totalProperties} immobili monitorati • ${data.kpis.opportunitiesCount} opportunità ad alto potenziale`}
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  I valori di mercato elaborati si riferiscono ai prezzi richiesti e non
                  costituiscono perizie ufficiali di compravendita.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 shrink-0">
                <Link
                  href="/ricerca"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-teal-500/25 hover:bg-teal-400 transition"
                >
                  <Upload className="h-3.5 w-3.5" /> Importa CSV / Aggiungi
                </Link>
                <Link
                  href="/prospecting"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20 transition"
                >
                  <Layers className="h-3.5 w-3.5 text-teal-300" /> Power Dialer
                </Link>
                <Link
                  href="/mappa"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20 transition"
                >
                  <MapPin className="h-3.5 w-3.5 text-teal-300" /> Mappa Roma
                </Link>
              </div>
            </div>
          </div>

          {/* Activity A: Ricerca Immobili per Acquirenti */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-500">
                A. Ricerca Immobili &amp; Proposte Acquirenti
              </h2>
              <Link
                href="/ricerca"
                className="text-xs font-bold text-teal-700 hover:text-teal-800 flex items-center gap-1"
              >
                Ricerca avanzata <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <KpiCard label="Immobili nel DB" value={data.kpis.totalProperties} icon={Building2} accent="navy" />
              <KpiCard label="Nuovi oggi" value={data.kpis.newToday} icon={PlusCircle} accent="teal" />
              <KpiCard label="Opportunità AI (≥75)" value={data.kpis.opportunitiesCount} icon={Radar} accent="teal" />
              <KpiCard label="Ribassi di prezzo" value={data.kpis.priceReducedCount} icon={TrendingDown} accent="amber" />
              <KpiCard label="Immobili salvati" value={data.kpis.favoritesCount} icon={Bookmark} accent="navy" />
              <KpiCard label="Contatti acquirenti" value={data.kpis.buyerContactsCount} icon={Users} accent="teal" />
            </div>
          </section>

          {/* Activity B: Acquisizione Incarichi */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-500">
                B. Acquisizione Nuovi Incarichi &amp; Agenda
              </h2>
              <Link
                href="/crm/venditori"
                className="text-xs font-bold text-teal-700 hover:text-teal-800 flex items-center gap-1"
              >
                CRM Venditori <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard label="Contatti proprietari" value={data.kpis.sellerContactsCount} icon={Briefcase} accent="navy" />
              <KpiCard label="Incarichi acquisiti" value={data.kpis.acquiredMandatesCount} icon={CheckSquare} accent="teal" />
              <KpiCard label="Appuntamenti" value={data.kpis.upcomingAppointments} icon={Calendar} accent="navy" />
              <KpiCard label="Attività in sospeso" value={data.kpis.pendingTasksCount} icon={CheckSquare} accent="amber" />
            </div>
          </section>

          {/* Charts */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card-elevated rounded-2xl p-5">
              <h3 className="text-sm font-bold text-[#0B192C]">
                Prezzo richiesto medio (€/mq) per quartiere
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Calcolato in tempo reale dagli annunci nel database
              </p>
              {data.zoneChart.length === 0 ? (
                <div className="h-64 flex items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">
                  Carica almeno un immobile per visualizzare il grafico per quartiere.
                </div>
              ) : (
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
                      <Bar dataKey="avgPriceSqm" fill="#0B192C" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card-elevated rounded-2xl p-5">
              <h3 className="text-sm font-bold text-[#0B192C]">
                Andamento prezzi richiesti (€/mq) — Roma
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Serie storica mensile dai dati acquisiti
              </p>
              {data.priceTrend.length === 0 ? (
                <div className="h-64 flex items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">
                  Nessuna serie storica ancora registrata.
                </div>
              ) : (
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
                        strokeWidth={2.5}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </section>

          {/* Lists */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card-elevated rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[#0B192C]">Top Opportunity Radar</h3>
                <Link href="/opportunita" className="text-xs font-bold text-teal-700 hover:underline">
                  Vedi tutte →
                </Link>
              </div>
              {data.topOpportunities.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  Nessuna opportunità ancora censita.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.topOpportunities.map((p) => {
                    const score = p.aiAnalyses[0]?.opportunityScore ?? 0;
                    const dev = p.aiAnalyses[0]?.deviationPct ?? 0;
                    return (
                      <Link
                        key={p.id}
                        href={`/immobili/${p.id}`}
                        className="flex items-center justify-between py-3 hover:bg-slate-50 px-2 rounded-xl transition"
                      >
                        <div className="min-w-0 pr-3">
                          <p className="text-sm font-bold text-slate-900 truncate">{p.title}</p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {p.quartiere || 'Roma'} • €{p.price.toLocaleString('it-IT')} (
                            {p.pricePerSqm.toLocaleString('it-IT')} €/mq • {dev > 0 ? '+' : ''}
                            {dev}%)
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-teal-600 px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                          {score}/100
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="card-elevated rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[#0B192C]">Ultimi immobili censiti</h3>
                <Link href="/ricerca" className="text-xs font-bold text-teal-700 hover:underline">
                  Cerca tutti →
                </Link>
              </div>
              {data.recentProperties.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  Nessun immobile nel database.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.recentProperties.map((p) => (
                    <Link
                      key={p.id}
                      href={`/immobili/${p.id}`}
                      className="flex items-center justify-between py-3 hover:bg-slate-50 px-2 rounded-xl transition"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="text-sm font-bold text-slate-900 truncate">{p.title}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {p.quartiere || 'Roma'} • {p.surfaceSqm} mq • €
                          {p.pricePerSqm.toLocaleString('it-IT')}/mq
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-extrabold text-[#0B192C] tabular-nums">
                        €{p.price.toLocaleString('it-IT')}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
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
      ? 'bg-teal-500/10 text-teal-700 ring-1 ring-teal-500/20'
      : accent === 'amber'
      ? 'bg-amber-500/10 text-amber-700 ring-1 ring-amber-500/20'
      : 'bg-[#0B192C]/5 text-[#0B192C] ring-1 ring-[#0B192C]/10';

  return (
    <div className="card-elevated rounded-2xl p-4">
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-[11px] font-semibold text-slate-500">{label}</span>
        <div className={`rounded-xl p-2 ${badgeClass}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="text-2xl font-extrabold tracking-tight text-[#0B192C] tabular-nums">
        {value}
      </p>
    </div>
  );
}
