'use client';

import Link from 'next/link';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';
import PropertySearchLayout, { usePropertySearch } from '@/components/PropertySearchLayout';
import { ScoreRing } from '@/components/PropertyCard';
import { TYPE_LABEL } from '@/components/PropertyFilters';
import { ArrowUpRight, CheckCircle2, Clock, FileText, Gavel, MapPin, Phone, ShieldAlert, TrendingDown } from 'lucide-react';

interface RadarProperty {
  id: string;
  title: string;
  propertyType: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number;
  quartiere: string | null;
  comune: string;
  status: string;
  daysOnMarket: number;
  isDemoData: boolean;
  latestScore: number | null;
  aiAnalyses: Array<{
    opportunityScore: number;
    zoneAvgAskingSqm: number;
    deviationPct: number;
    estimatedNegotiation: string | null;
    strengths: string[];
    risks: string[];
    summary: string;
    confidenceLevel: string;
  }>;
  listings: Array<{ contacts?: unknown[] | null; documents?: unknown[] | null }>;
}

const CONFIDENCE: Record<string, { label: string; tone: string }> = {
  ALTA: { label: 'Attendibilità alta', tone: 'bg-emerald-50 text-emerald-700' },
  MEDIA: { label: 'Attendibilità media', tone: 'bg-sky-50 text-sky-700' },
  BASSA: { label: 'Attendibilità bassa', tone: 'bg-amber-50 text-amber-800' },
};

export default function OpportunityRadarPage() {
  // parte dagli immobili con score 60+, ordinati dal migliore
  const search = usePropertySearch<RadarProperty>({ initial: { minScore: '60', sortBy: 'score_desc' }, extraQuery: 'limit=500' });
  const pg = usePaged(search.items, 25, JSON.stringify(search.filters));

  return (
    <AppShell title="Opportunity Radar" subtitle="Gli immobili con il miglior rapporto tra prezzo richiesto e mercato di zona">
      <PropertySearchLayout
        search={search}
        resultLabel="opportunità"
        emptyHint="Abbassa la soglia in “Qualità dell’affare” o togli qualche filtro."
      >
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-[11px] leading-snug text-amber-900">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              L’Opportunity Score (0-100) confronta i <strong>prezzi richiesti</strong> con immobili simili della stessa zona, ribassi e
              permanenza online. Non è una perizia e non riflette i prezzi effettivi di compravendita.
            </span>
          </div>

          {pg.items.map((p) => {
            const ai = p.aiAnalyses[0];
            const score = p.latestScore ?? ai?.opportunityScore ?? 0;
            const isAuction = p.title.startsWith('[ASTA]');
            const docs = p.listings.reduce((n, l) => n + (l.documents?.length || 0), 0);
            const hasContacts = p.listings.some((l) => (l.contacts?.length || 0) > 0);
            const conf = ai ? CONFIDENCE[ai.confidenceLevel] : undefined;
            return (
              <article
                key={p.id}
                className={`group relative overflow-hidden rounded-2xl border bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-16px_rgba(11,25,44,0.25)] sm:p-5 ${
                  score >= 75 ? 'border-teal-300' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <ScoreRing score={score} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-1">
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700">
                          {TYPE_LABEL[p.propertyType] || p.propertyType}
                        </span>
                        {isAuction && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                            <Gavel className="h-3 w-3" /> Asta
                          </span>
                        )}
                        {p.status === 'PRICE_REDUCED' && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700">
                            <TrendingDown className="h-3 w-3" /> Ribassato
                          </span>
                        )}
                        {conf && <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${conf.tone}`}>{conf.label}</span>}
                        {p.isDemoData && (
                          <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">Demo</span>
                        )}
                      </div>
                      <Link
                        href={`/immobili/${p.id}`}
                        className="line-clamp-2 text-[15px] font-bold leading-snug text-[#0B192C] after:absolute after:inset-0 group-hover:text-teal-700"
                      >
                        {p.title.replace(/^\[(PRE)?ASTA\]\s*/, '')}
                      </Link>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-teal-600" />
                          {p.quartiere ? `${p.quartiere}, ${p.comune}` : p.comune}
                        </span>
                        <span>{p.surfaceSqm} mq</span>
                        {p.daysOnMarket > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {p.daysOnMarket} gg online
                          </span>
                        )}
                        {docs > 0 && (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <FileText className="h-3 w-3" /> {docs} documenti
                          </span>
                        )}
                        {hasContacts && (
                          <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                            <Phone className="h-3 w-3" /> contatti
                          </span>
                        )}
                      </p>
                      {ai && ai.strengths.length > 0 && (
                        <ul className="mt-2.5 space-y-1">
                          {ai.strengths.slice(0, 2).map((s) => (
                            <li key={s} className="flex items-start gap-1.5 text-xs text-slate-700">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                              <span className="line-clamp-2">{s}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-end justify-between gap-4 border-t border-slate-100 pt-3 lg:w-56 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0">
                    <div className="lg:text-right">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{isAuction ? 'Prezzo base' : 'Prezzo'}</p>
                      <p className="text-xl font-extrabold tabular-nums tracking-tight text-[#0B192C]">€{p.price.toLocaleString('it-IT')}</p>
                      {ai && (
                        <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                          €{p.pricePerSqm.toLocaleString('it-IT')}/mq contro €{ai.zoneAvgAskingSqm.toLocaleString('it-IT')}/mq
                        </p>
                      )}
                      {ai && ai.deviationPct !== 0 && (
                        <span
                          className={`mt-1.5 inline-block rounded-lg px-2 py-1 text-[11px] font-bold tabular-nums ${
                            ai.deviationPct < 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {ai.deviationPct > 0 ? '+' : ''}
                          {ai.deviationPct}% vs zona
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-xl bg-[#0B192C] px-3 py-2 text-xs font-bold text-white group-hover:bg-teal-700">
                      Apri analisi <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
          <Pager {...pg} />
        </div>
      </PropertySearchLayout>
    </AppShell>
  );
}
