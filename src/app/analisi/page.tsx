'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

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

const COLORS = ['#0B192C', '#0D9488', '#0284C7', '#D97706', '#64748B'];

export default function MarketIntelligencePage() {
  const [data, setData] = useState<MarketData | null>(null);
  const [quartiere, setQuartiere] = useState('');
  const [propertyType, setPropertyType] = useState('');

  useEffect(() => {
    const params = new URLSearchParams();
    if (quartiere) params.set('quartiere', quartiere);
    if (propertyType) params.set('propertyType', propertyType);
    fetch(`/api/market?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {});
  }, [quartiere, propertyType]);

  return (
    <AppShell
      title="Market Intelligence — Roma e Provincia"
      subtitle="Analisi prezzi richiesti, distribuzione per tipologia, fasce di prezzo e riferimenti OMI indicativi"
    >
      {!data ? (
        <div className="h-64 rounded-2xl bg-slate-200 animate-pulse" />
      ) : (
        <div className="space-y-6">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <select
              value={quartiere}
              onChange={(e) => setQuartiere(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              <option value="">Tutti i quartieri</option>
              {data.zoneSummary.map((z) => (
                <option key={z.id} value={z.name}>
                  {z.name}
                </option>
              ))}
            </select>

            <select
              value={propertyType}
              onChange={(e) => setPropertyType(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              <option value="">Tutte le tipologie</option>
              <option value="APPARTAMENTO">Appartamento</option>
              <option value="ATTICO">Attico</option>
              <option value="VILLINO">Villino</option>
              <option value="LOFT">Loft</option>
            </select>

            <div className="ml-auto flex gap-6 text-xs">
              <div>
                <span className="text-slate-500">Immobili analizzati: </span>
                <strong className="text-[#0B192C]">{data.totalFiltered}</strong>
              </div>
              <div>
                <span className="text-slate-500">Media richiesta: </span>
                <strong className="text-teal-700">
                  €{data.avgAskingSqm.toLocaleString('it-IT')}/mq
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Ribassi: </span>
                <strong className="text-rose-700">{data.priceReductionsCount}</strong>
              </div>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-[#0B192C] mb-4">
                Distribuzione per fascia di prezzo richiesto
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.priceBands}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Immobili" fill="#0D9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-[#0B192C] mb-4">
                Distribuzione per tipologia
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.typeDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={85}
                      label
                    >
                      {data.typeDistribution.map((_, idx) => (
                        <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Zone Table with OMI */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-[#0B192C]">
                Confronto Quartieri di Roma &amp; Provincia vs Riferimenti OMI (Indicativi)
              </h3>
              <p className="text-xs text-slate-500">
                Le quotazioni OMI sono utilizzate esclusivamente come riferimento indicativo di
                zona e non come valutazioni puntuali.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2.5">Zona / Quartiere</th>
                    <th className="py-2.5">Municipio</th>
                    <th className="py-2.5">Annunci attivi</th>
                    <th className="py-2.5">Media richiesta (€/mq)</th>
                    <th className="py-2.5">Riferimento OMI (€/mq)</th>
                    <th className="py-2.5">Periodo OMI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.zoneSummary.map((z) => (
                    <tr key={z.id} className="hover:bg-slate-50">
                      <td className="py-2.5 font-semibold text-[#0B192C]">{z.name}</td>
                      <td className="py-2.5 text-slate-500">{z.municipio || '—'}</td>
                      <td className="py-2.5">{z.activeCount}</td>
                      <td className="py-2.5 font-semibold text-teal-700">
                        {z.avgAskingSqm ? `€${z.avgAskingSqm.toLocaleString('it-IT')}` : '—'}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {z.omiMinSqm && z.omiMaxSqm
                          ? `€${z.omiMinSqm.toLocaleString('it-IT')} – €${z.omiMaxSqm.toLocaleString('it-IT')}`
                          : '—'}
                      </td>
                      <td className="py-2.5 text-slate-400">{z.omiSemester || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
