'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import PropertyCard, { type PropertyItem } from '@/components/PropertyCard';
import {
  ArrowUpRight,
  BellRing,
  Briefcase,
  KeyRound,
  Phone,
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  Gavel,
  Layers,
  MapPin,
  Radar,
  Search,
  Sparkles,
  TrendingDown,
  Undo2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import PropertyTitle from '@/components/PropertyTitle';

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
    auctionsCount: number;
    removedCount: number;
    unsoldCount?: number;
    recallsDue: number;
    privatePhones: number;
  };
  split: Record<string, number>;
  scoreBuckets: Array<{ from: number; to: number; count: number }>;
  lastRefresh: {
    status: string;
    startedAt: string;
    finishedAt: string | null;
    progress: string | null;
    summary: { created: number; updated: number; removed: number; checked: number } | null;
  } | null;
  zoneChart: Array<{ quartiere: string; avgPriceSqm: number; count: number }>;
  recentProperties: Array<{
    id: string;
    title: string;
    price: number;
    pricePerSqm: number;
    surfaceSqm: number;
    quartiere: string | null;
    comune: string;
    createdAt: string;
    latestScore: number | null;
  }>;
}

const CHART = { bar: '#0d9488', grid: '#e2e8f0', axis: '#64748b' };
const eur = (n: number) => `€${n.toLocaleString('it-IT')}`;
const fmtDate = (d: string) => new Date(d).toLocaleString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Tooltip dei grafici: testo nei colori del testo, mai nel colore della serie. */
function ChartTooltip({
  active,
  payload,
  label,
  format,
}: {
  active?: boolean;
  payload?: Array<{ value: number; payload: Record<string, unknown> }>;
  label?: string;
  format: (v: number, row: Record<string, unknown>) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-bold text-[#0B192C]">{label}</p>
      <p className="mt-0.5 tabular-nums text-slate-600">{format(payload[0].value, payload[0].payload)}</p>
    </div>
  );
}

function StatTile({
  href,
  icon: Icon,
  label,
  value,
  hint,
  tone = 'slate',
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  value: number;
  hint: string;
  tone?: 'teal' | 'amber' | 'rose' | 'sky' | 'violet' | 'slate';
}) {
  const tones: Record<string, string> = {
    teal: 'bg-teal-600 text-white',
    amber: 'bg-amber-500 text-white',
    rose: 'bg-rose-500 text-white',
    sky: 'bg-sky-500 text-white',
    violet: 'bg-violet-500 text-white',
    slate: 'bg-[#0B192C] text-white',
  };
  return (
    <Link
      href={href}
      className="group relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-[0_16px_40px_-16px_rgba(11,25,44,0.25)]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`grid h-9 w-9 place-items-center rounded-xl ${tones[tone]}`}>
          <Icon className="h-4 w-4" />
        </span>
        <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-teal-600" />
      </div>
      <div className="mt-3">
        <p className="text-[28px] font-extrabold leading-none tabular-nums tracking-tight text-[#0B192C]">{value.toLocaleString('it-IT')}</p>
        <p className="mt-1.5 text-xs font-bold text-slate-700">{label}</p>
        <p className="text-[11px] text-slate-500">{hint}</p>
      </div>
    </Link>
  );
}

function SectionTitle({ title, href, cta }: { title: string; href?: string; cta?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="text-base font-extrabold tracking-tight text-[#0B192C]">{title}</h2>
      {href && (
        <Link href={href} className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:text-teal-800">
          {cta} <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [top, setTop] = useState<PropertyItem[]>([]);
  const [loadedAt, setLoadedAt] = useState(0);
  const [q, setQ] = useState('');

  useEffect(() => {
    Promise.all([
      fetch('/api/dashboard').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/properties?minScore=75&sortBy=score_desc&limit=6').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([d, t]) => {
        setLoadedAt(Date.now());
        if (d?.kpis) setData(d);
        if (t) setTop(t.properties || []);
      })
      .catch(() => {});
  }, []);

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    router.push(q.trim() ? `/ricerca?q=${encodeURIComponent(q.trim())}` : '/ricerca');
  }

  if (!data) {
    return (
      <AppShell title="Dashboard" subtitle="Panoramica del mercato e delle attività">
        <div className="space-y-5 animate-pulse">
          <div className="h-56 rounded-3xl bg-slate-200/80" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-36 rounded-2xl bg-slate-200/80" />
            ))}
          </div>
        </div>
      </AppShell>
    );
  }

  const k = data.kpis;
  const hour = loadedAt ? new Date(loadedAt).getHours() : 12;
  const greeting = hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera';
  // zone con più immobili: il prezzo medio ha senso solo con abbastanza annunci
  const zones = data.zoneChart
    .filter((z) => z.count >= 3)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)
    .sort((a, b) => b.avgPriceSqm - a.avgPriceSqm);
  const scoreData = data.scoreBuckets.map((b) => ({ ...b, label: `${b.from}–${b.to}` }));
  const scored = data.scoreBuckets.reduce((n, b) => n + b.count, 0);
  const refresh = data.lastRefresh;

  return (
    <AppShell title="Dashboard" subtitle="Panoramica del mercato e delle attività">
      <div className="space-y-8">
        {/* Hero */}
        <section className="vh-hero relative overflow-hidden rounded-3xl bg-[#0B192C] p-6 shadow-lg sm:p-8">
          <div className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-teal-500/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 left-1/4 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl" />
          <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-teal-300">{greeting}</p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {k.totalProperties.toLocaleString('it-IT')} immobili attivi,{' '}
                <span className="text-teal-300">{k.opportunitiesCount} opportunità</span> da valutare
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Roma e provincia, mercato libero e aste giudiziarie. I valori sono prezzi richiesti, non perizie.
              </p>
              <form onSubmit={submitSearch} className="relative mt-5 max-w-2xl">
                <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-teal-300" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Cerca subito: “Prati”, “attico con terrazzo”, “Ostia”…"
                  className="w-full rounded-2xl border border-white/10 bg-white/10 py-3.5 pl-12 pr-28 text-[15px] font-medium text-white placeholder:text-slate-400 backdrop-blur focus:border-teal-400 focus:bg-white/15 focus:outline-none"
                />
                <button
                  type="submit"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-teal-500 px-4 py-2 text-xs font-bold text-white hover:bg-teal-400"
                >
                  Cerca
                </button>
              </form>
            </div>

            <div className="flex flex-wrap gap-2 lg:flex-col lg:items-stretch">
              <Link
                href="/mappa"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10"
              >
                <MapPin className="h-4 w-4 text-teal-300" /> Apri la mappa
              </Link>
              <Link
                href="/prospecting"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10"
              >
                <Layers className="h-4 w-4 text-teal-300" /> Prospecting
              </Link>
              {refresh && (
                <Link
                  href="/fonti"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-[11px] text-slate-300 hover:bg-white/10"
                >
                  <CalendarClock className="h-4 w-4 shrink-0 text-teal-300" />
                  {refresh.status === 'RUNNING' ? (
                    <span>Aggiornamento in corso…</span>
                  ) : (
                    <span>
                      Aggiornato {fmtDate(refresh.finishedAt || refresh.startedAt)}
                      {refresh.summary ? ` · +${refresh.summary.created} nuovi` : ''}
                    </span>
                  )}
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Vendite / locazioni × agenzie / privati, aste a parte */}
        <section>
          <SectionTitle title="Vendite, aste e locazioni" href="/ricerca?advertiser=PRIVATO" cta="Privati con telefono" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <StatTile href="/ricerca?contract=VENDITA&advertiser=AGENZIA&view=market" icon={Building2} label="Vendite · agenzie" value={data.split?.VENDITA_AGENZIA || 0} hint="aste escluse" tone="slate" />
            <StatTile href="/ricerca?contract=VENDITA&advertiser=PRIVATO&view=market" icon={Phone} label="Vendite · privati" value={data.split?.VENDITA_PRIVATO || 0} hint="con telefono del proprietario" tone="violet" />
            <StatTile href="/ricerca?view=auctions" icon={Gavel} label="Aste" value={k.auctionsCount} hint="aste giudiziarie, con perizia" tone="amber" />
            <StatTile href="/ricerca?contract=AFFITTO&advertiser=AGENZIA" icon={KeyRound} label="Locazioni · agenzie" value={data.split?.AFFITTO_AGENZIA || 0} hint="canone mensile" tone="sky" />
            <StatTile href="/ricerca?contract=AFFITTO&advertiser=PRIVATO" icon={Phone} label="Locazioni · privati" value={data.split?.AFFITTO_PRIVATO || 0} hint="con telefono del proprietario" tone="violet" />
          </div>
        </section>

        {/* Mercato */}
        <section>
          <SectionTitle title="Mercato" href="/ricerca" cta="Vai alla ricerca" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <StatTile href="/ricerca" icon={Building2} label="Immobili attivi" value={k.totalProperties} hint="mercato + aste" tone="slate" />
            <StatTile href="/opportunita" icon={Radar} label="Opportunità" value={k.opportunitiesCount} hint="score 75 o più" tone="teal" />
            <StatTile href="/ricerca?view=reduced" icon={TrendingDown} label="Ribassati" value={k.priceReducedCount} hint="prezzo sceso" tone="rose" />
            <StatTile href="/ricerca?view=new" icon={Sparkles} label="Nuovi oggi" value={k.newToday} hint="importati da stanotte" tone="sky" />
            <StatTile
              href="/ritirati"
              icon={Undo2}
              label="Ritirati"
              value={k.removedCount}
              hint={k.unsoldCount ? `${k.unsoldCount.toLocaleString('it-IT')} probabilmente non venduti` : 'tolti dal mercato'}
              tone="violet"
            />
          </div>
        </section>

        {/* Migliori opportunità */}
        <section>
          <SectionTitle title="Le migliori opportunità adesso" href="/opportunita" cta="Vedi tutte" />
          {top.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
              Nessun immobile con score 75 o più al momento.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {top.map((p) => (
                <PropertyCard key={p.id} p={p} now={loadedAt} onToggleFavorite={() => {}} hideFavorite />
              ))}
            </div>
          )}
        </section>

        {/* Grafici */}
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-[#0B192C]">Prezzo richiesto medio al mq, per zona</h3>
            <p className="mb-4 text-xs text-slate-500">Le 10 zone con più annunci (almeno 3), dalla più cara</p>
            {zones.length === 0 ? (
              <div className="grid h-72 place-items-center rounded-xl bg-slate-50 text-xs text-slate-400">Dati insufficienti</div>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={zones} layout="vertical" margin={{ left: 8, right: 16, top: 0, bottom: 0 }}>
                    <CartesianGrid horizontal={false} stroke={CHART.grid} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: CHART.axis }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => `€${(v / 1000).toLocaleString('it-IT')}k`}
                    />
                    <YAxis type="category" dataKey="quartiere" width={118} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: 'rgba(13,148,136,0.06)' }}
                      content={<ChartTooltip format={(v, row) => `${eur(v)}/mq · ${row.count} annunci`} />}
                    />
                    <Bar dataKey="avgPriceSqm" fill={CHART.bar} radius={[0, 4, 4, 0]} barSize={14} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-[#0B192C]">Come si distribuiscono gli Opportunity Score</h3>
            <p className="mb-4 text-xs text-slate-500">
              {scored.toLocaleString('it-IT')} immobili analizzati · da 75 in su sono le opportunità
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scoreData} margin={{ left: -12, right: 8, top: 4, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: CHART.axis }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: CHART.axis }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip cursor={{ fill: 'rgba(13,148,136,0.06)' }} content={<ChartTooltip format={(v) => `${v} immobili`} />} />
                  <Bar dataKey="count" fill={CHART.bar} radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* Attività e ultimi arrivi */}
        <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div>
            <SectionTitle title="Acquisizione e agenda" href="/crm/venditori" cta="CRM venditori" />
            <div className="grid grid-cols-2 gap-3">
              <StatTile href="/contatti?due=today" icon={BellRing} label="Da richiamare oggi" value={k.recallsDue} hint="secondo la classe A–D" tone={k.recallsDue ? 'rose' : 'slate'} />
              <StatTile href="/contatti?group=venditori" icon={Briefcase} label="Proprietari" value={k.sellerContactsCount} hint="potenziali venditori" />
              <StatTile href="/crm/acquirenti" icon={Users} label="Acquirenti" value={k.buyerContactsCount} hint="profili di ricerca" tone="teal" />
              <StatTile href="/crm/venditori" icon={CheckSquare} label="Incarichi" value={k.acquiredMandatesCount} hint="acquisiti" tone="sky" />
              <StatTile href="/agenda" icon={Calendar} label="Appuntamenti" value={k.upcomingAppointments} hint={`${k.pendingTasksCount} attività aperte`} tone="amber" />
            </div>
          </div>

          <div>
            <SectionTitle title="Ultimi arrivi" href="/ricerca?view=new" cta="Tutti i nuovi" />
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              {data.recentProperties.map((p) => (
                <Link key={p.id} href={`/immobili/${p.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-teal-50/50">
                  <span
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-extrabold tabular-nums ${
                      (p.latestScore ?? 0) >= 75 ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                    title="Opportunity Score"
                  >
                    {p.latestScore ?? '—'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-[#0B192C]"><PropertyTitle title={p.title} /></span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {p.quartiere ? `${p.quartiere}, ${p.comune}` : p.comune} · {p.surfaceSqm} mq · {eur(p.pricePerSqm)}/mq
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-extrabold tabular-nums text-[#0B192C]">{eur(p.price)}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
