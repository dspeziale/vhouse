'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { PageHero, Panel, heroGhostBtn } from '@/components/crm/ui';
import DataTable from '@/components/DataTable';
import { PROPERTY_TYPES, TYPE_LABEL } from '@/components/PropertyFilters';
import { BarChart3, Building2, Euro, Info, Landmark, MapPin, Search, TrendingDown, type LucideIcon } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

interface MarketData {
  totalFiltered: number;
  avgAskingSqm: number;
  priceReductionsCount: number;
  typeDistribution: Array<{ name: string; value: number }>;
  priceBands: Array<{ label: string; count: number }>;
  zoneSummary: Array<{
    id: string;
    name: string;
    municipio: string | null;
    activeCount: number;
    avgAskingSqm: number | null;
    omiMinSqm: number | null;
    omiMaxSqm: number | null;
    omiSemester: string | null;
  }>;
}

type ZoneRow = MarketData['zoneSummary'][number];

const CHART = { bar: '#0d9488', grid: '#e2e8f0', axis: '#64748b' };
const eur = (n: number) => `€${n.toLocaleString('it-IT')}`;

function ChartTooltip({ active, payload, label, unit }: { active?: boolean; payload?: Array<{ value: number }>; label?: string; unit: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-bold text-[#0B192C]">{label}</p>
      <p className="mt-0.5 tabular-nums text-slate-600">
        {payload[0].value} {unit}
      </p>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
        <Icon className="h-3.5 w-3.5" /> {label}
      </p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight text-white">{value}</p>
    </div>
  );
}

/** Prezzo richiesto medio rispetto alla forchetta OMI della zona. */
function OmiRange({ avg, min, max, scaleMax }: { avg: number | null; min: number | null; max: number | null; scaleMax: number }) {
  if (!min || !max) return <span className="text-[11px] text-slate-400">nessun dato OMI</span>;
  const pct = (v: number) => `${Math.min(100, (v / scaleMax) * 100)}%`;
  const above = avg !== null && avg > max;
  const below = avg !== null && avg < min;
  return (
    <div className="min-w-[160px]">
      <div className="relative h-2.5 rounded-full bg-slate-100">
        <div className="absolute inset-y-0 rounded-full bg-slate-300" style={{ left: pct(min), width: `calc(${pct(max)} - ${pct(min)})` }} />
        {avg !== null && (
          <span
            className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ${above ? 'bg-amber-500' : below ? 'bg-emerald-500' : 'bg-teal-600'}`}
            style={{ left: pct(avg) }}
          />
        )}
      </div>
      <p className="mt-1 text-[10px] tabular-nums text-slate-500">
        OMI {eur(min)}–{eur(max)}
        {avg !== null && (above ? ' · sopra' : below ? ' · sotto' : ' · in linea')}
      </p>
    </div>
  );
}

export default function MarketIntelligencePage() {
  const [data, setData] = useState<MarketData | null>(null);
  const [zones, setZones] = useState<MarketData['zoneSummary']>([]);
  const [loading, setLoading] = useState(true);
  const [quartiere, setQuartiere] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [zoneQuery, setZoneQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (quartiere) params.set('quartiere', quartiere);
    if (propertyType) params.set('propertyType', propertyType);
    fetch(`/api/market?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        setData(d);
        // l'elenco delle zone per il filtro resta quello completo
        if (!quartiere) setZones(d.zoneSummary || []);
        setLoading(false);
      })
      .catch(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [quartiere, propertyType]);

  const typeData = useMemo(
    () =>
      (data?.typeDistribution || [])
        .map((t) => ({ name: TYPE_LABEL[t.name] || t.name, value: t.value }))
        .sort((a, b) => b.value - a.value),
    [data]
  );

  const [scaleMax, setScaleMax] = useState(1);
  const [zoneTotal, setZoneTotal] = useState(0);

  return (
    <AppShell title="Analisi di mercato" subtitle="Prezzi richiesti a Roma e provincia, per zona e tipologia">
      <div className="space-y-6">
        <PageHero
          eyebrow="Analisi di mercato"
          title={quartiere ? `Zona ${quartiere}` : 'Roma e provincia'}
          subtitle="Basata sui prezzi richiesti degli immobili nel database; le quotazioni OMI sono un riferimento indicativo."
          actions={
            <Link href="/analisi/omi" className={heroGhostBtn}>
              <Landmark className="h-4 w-4" /> Quotazioni OMI
            </Link>
          }
        >
          <div className="flex flex-col gap-3 lg:flex-row">
            <select
              value={quartiere}
              onChange={(e) => setQuartiere(e.target.value)}
              className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3 text-sm font-semibold text-white focus:border-teal-400 focus:outline-none lg:w-72 [&>option]:text-slate-900"
            >
              <option value="">Tutte le zone</option>
              {[...zones].sort((a, b) => a.name.localeCompare(b.name, 'it')).map((z) => (
                <option key={z.id} value={z.name}>
                  {z.name} ({z.activeCount})
                </option>
              ))}
            </select>
            <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 pb-1">
              {[{ value: '', label: 'Tutte le tipologie' }, ...PROPERTY_TYPES].map((t) => {
                const active = propertyType === t.value;
                return (
                  <button
                    key={t.value || 'all'}
                    onClick={() => setPropertyType(t.value)}
                    className={`shrink-0 rounded-full border px-3 py-2 text-xs font-bold transition ${
                      active ? 'border-teal-400 bg-teal-500 text-white' : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
          {data && (
            <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Stat icon={Building2} label="Immobili analizzati" value={data.totalFiltered.toLocaleString('it-IT')} />
              <Stat icon={Euro} label="Prezzo medio richiesto" value={`${eur(data.avgAskingSqm)}/mq`} />
              <Stat icon={TrendingDown} label="Con prezzo ribassato" value={String(data.priceReductionsCount)} />
              <Stat icon={MapPin} label="Zone con annunci" value={String(data.zoneSummary.filter((z) => z.activeCount > 0).length)} />
            </div>
          )}
        </PageHero>

        {loading || !data ? (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="h-80 animate-pulse rounded-2xl bg-slate-200" />
            <div className="h-80 animate-pulse rounded-2xl bg-slate-200" />
          </div>
        ) : (
          <>
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Quanti immobili per fascia di prezzo" icon={BarChart3}>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.priceBands} margin={{ left: -16, right: 8, top: 16, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={CHART.grid} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: CHART.axis }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: CHART.axis }} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ fill: 'rgba(13,148,136,0.06)' }} content={<ChartTooltip unit="immobili" />} />
                      <Bar dataKey="count" fill={CHART.bar} radius={[4, 4, 0, 0]} maxBarSize={48}>
                        <LabelList dataKey="count" position="top" style={{ fontSize: 11, fill: '#334155', fontWeight: 700 }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              <Panel title="Quanti immobili per tipologia" icon={Building2}>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={typeData} layout="vertical" margin={{ left: 8, right: 36, top: 0, bottom: 0 }}>
                      <CartesianGrid horizontal={false} stroke={CHART.grid} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: CHART.axis }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ fill: 'rgba(13,148,136,0.06)' }} content={<ChartTooltip unit="immobili" />} />
                      <Bar dataKey="value" fill={CHART.bar} radius={[0, 4, 4, 0]} barSize={14}>
                        <LabelList dataKey="value" position="right" style={{ fontSize: 11, fill: '#334155', fontWeight: 700 }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B192C]">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal-50 text-teal-700">
                      <MapPin className="h-3.5 w-3.5" />
                    </span>
                    Zone a confronto ({zoneTotal})
                  </h3>
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                    <Info className="h-3 w-3" /> Il pallino è il prezzo medio richiesto, la barra grigia la forchetta OMI: verde = sotto, arancione = sopra.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={zoneQuery}
                    onChange={(e) => setZoneQuery(e.target.value)}
                    placeholder="Cerca zona o municipio…"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <DataTable<ZoneRow>
                endpoint="/api/market/zones"
                params={{ quartiere: quartiere || undefined, propertyType: propertyType || undefined, q: zoneQuery.trim() || undefined }}
                rowKey={(z) => z.id}
                defaultSort={{ key: 'activeCount', dir: 'desc' }}
                emptyText="Nessuna zona trovata."
                onData={(d) => {
                  setScaleMax(Number(d.scaleMax) * 1.05 || 1);
                  setZoneTotal(Number(d.total) || 0);
                }}
                columns={[
                  {
                    key: 'name',
                    label: 'Zona',
                    sortable: true,
                    render: (z) => (
                      <Link href={`/ricerca?quartiere=${encodeURIComponent(z.name)}`} className="font-bold text-[#0B192C] hover:text-teal-700">
                        {z.name}
                      </Link>
                    ),
                  },
                  { key: 'municipio', label: 'Municipio', sortable: true, render: (z) => <span className="text-slate-500">{z.municipio || '—'}</span> },
                  { key: 'activeCount', label: 'Annunci', sortable: true, align: 'right', render: (z) => <span className="font-semibold tabular-nums">{z.activeCount}</span> },
                  {
                    key: 'avgAskingSqm',
                    label: 'Richiesto €/mq',
                    sortable: true,
                    align: 'right',
                    render: (z) => <span className="font-extrabold tabular-nums text-[#0B192C]">{z.avgAskingSqm ? eur(z.avgAskingSqm) : '—'}</span>,
                  },
                  {
                    key: 'omiMaxSqm',
                    label: 'Rispetto all’OMI',
                    sortable: true,
                    render: (z) => <OmiRange avg={z.avgAskingSqm} min={z.omiMinSqm} max={z.omiMaxSqm} scaleMax={scaleMax} />,
                  },
                ]}
              />
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
