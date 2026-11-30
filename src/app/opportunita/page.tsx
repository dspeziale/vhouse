'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Radar, TrendingDown, Clock, ArrowUpRight, ShieldAlert } from 'lucide-react';

interface RadarProperty {
  id: string;
  title: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number;
  quartiere: string | null;
  comune: string;
  condition: string;
  status: string;
  daysOnMarket: number;
  isDemoData: boolean;
  aiAnalyses: Array<{
    opportunityScore: number;
    zoneAvgAskingSqm: number;
    deviationPct: number;
    estimatedNegotiation: string | null;
    strengths: string[];
    risks: string[];
    summary: string;
    confidenceLevel: string;
    analyzedAt: string;
  }>;
}

export default function OpportunityRadarPage() {
  const [properties, setProperties] = useState<RadarProperty[]>([]);
  const [minScore, setMinScore] = useState(60);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/properties?sortBy=score_desc&limit=500')
      .then((r) => r.json())
      .then((d) => {
        setProperties(d.properties || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const filtered = properties.filter(
    (p) => (p.aiAnalyses[0]?.opportunityScore ?? 0) >= minScore
  );

  return (
    <AppShell
      title="Opportunity Radar"
      subtitle="Analisi trasparente delle potenziali opportunità immobiliari a Roma e provincia"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              <strong>Nota metodologica:</strong> L’Opportunity Score (0-100) confronta i{' '}
              <strong>prezzi richiesti</strong> con i comparabili presenti nel database, ribassi,
              permanenza online e caratteristiche. Non costituisce perizia ufficiale né riflette
              prezzi effettivi di compravendita.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-semibold">Soglia Score:</span>
            {[0, 60, 70, 80].map((s) => (
              <button
                key={s}
                onClick={() => setMinScore(s)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  minScore === s
                    ? 'bg-[#0B192C] text-white'
                    : 'bg-white border border-amber-300 text-amber-900'
                }`}
              >
                {s === 0 ? 'Tutti' : `≥ ${s}`}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-36 rounded-2xl bg-slate-200 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Nessun immobile supera la soglia di Opportunity Score {minScore}/100.
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((p) => {
              const ai = p.aiAnalyses[0];
              if (!ai) return null;
              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-teal-600/50 transition"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div
                        className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl font-bold ${
                          ai.opportunityScore >= 80
                            ? 'bg-teal-600 text-white'
                            : 'bg-[#0B192C] text-teal-400'
                        }`}
                      >
                        <span className="text-xl leading-none">{ai.opportunityScore}</span>
                        <span className="text-[9px] uppercase tracking-wider opacity-80">
                          Score
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/immobili/${p.id}`}
                            className="text-base font-bold text-[#0B192C] hover:text-teal-700"
                          >
                            {p.title}
                          </Link>
                          {p.isDemoData && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              DEMO
                            </span>
                          )}
                          {p.status === 'PRICE_REDUCED' && (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              <TrendingDown className="h-3 w-3" /> RIBASSATO
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-3">
                          <span>
                            <strong>{p.quartiere || p.comune}</strong> • {p.surfaceSqm} mq •{' '}
                            {p.condition}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {p.daysOnMarket} gg online
                          </span>
                          <span>Attendibilità: {ai.confidenceLevel}</span>
                        </p>

                        <p className="text-xs text-slate-700 pt-1">{ai.summary}</p>
                      </div>
                    </div>

                    <div className="flex lg:flex-col items-end justify-between gap-2 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0">
                      <div className="text-right">
                        <p className="text-lg font-bold text-[#0B192C]">
                          €{p.price.toLocaleString('it-IT')}
                        </p>
                        <p className="text-xs text-slate-500">
                          €{p.pricePerSqm.toLocaleString('it-IT')}/mq vs €
                          {ai.zoneAvgAskingSqm.toLocaleString('it-IT')}/mq zona (
                          <span
                            className={
                              ai.deviationPct < 0
                                ? 'font-bold text-teal-700'
                                : 'font-bold text-amber-700'
                            }
                          >
                            {ai.deviationPct > 0 ? '+' : ''}
                            {ai.deviationPct}%
                          </span>
                          )
                        </p>
                      </div>

                      <Link
                        href={`/immobili/${p.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#132844]"
                      >
                        <Radar className="h-3.5 w-3.5" /> Apri analisi{' '}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
