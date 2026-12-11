'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import PropertySearchLayout, { usePropertySearch } from '@/components/PropertySearchLayout';
import DataTable from '@/components/DataTable';
import { filtersToParams } from '@/components/PropertyFilters';
import {
  Layers,
  PhoneCall,
  CheckCircle2,
  Clock,
  PhoneOff,
  CalendarPlus,
  XCircle,
  ArrowUpRight,
  ShieldCheck,
} from 'lucide-react';
import PropertyTitle from '@/components/PropertyTitle';

interface StackedProperty {
  id: string;
  title: string;
  quartiere: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number;
  daysOnMarket: number;
  condition: string;
  status: string;
  isDemoData: boolean;
  opportunityScore: number;
  deviationPct: number;
  signals: string[];
  stackCount: number;
}

interface DialerContact {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  category: string;
  zoneOfInterest: string | null;
  legalBasis: string;
  notes: string | null;
  sellerProfile: {
    propertyZone: string | null;
    estimatedValue: number | null;
    askingExpectation: number | null;
    motivation: string | null;
  } | null;
  deals: Array<{ stage: { name: string; code: string } }>;
  interactions: Array<{ summary: string; occurredAt: string }>;
}

const SIGNAL_LABELS: Record<string, string> = {
  RIBASSO_PREZZO: 'Ribasso',
  ONLINE_90GG: 'Online >90gg',
  SOTTO_MEDIA_ZONA: 'Sotto media zona',
  DA_RISTRUTTURARE: 'Da ristrutturare',
  SCORE_ALTO: 'Score 75+',
  ASTA: 'Asta',
  NUOVO: 'Nuovo (14gg)',
  RITIRATO: 'Ritirato dal mercato',
};

const SIGNAL_TONE: Record<string, string> = {
  RIBASSO_PREZZO: 'bg-rose-50 text-rose-700',
  ONLINE_90GG: 'bg-orange-50 text-orange-700',
  SOTTO_MEDIA_ZONA: 'bg-emerald-50 text-emerald-700',
  DA_RISTRUTTURARE: 'bg-slate-100 text-slate-700',
  SCORE_ALTO: 'bg-teal-600 text-white',
  ASTA: 'bg-amber-100 text-amber-800',
  NUOVO: 'bg-sky-50 text-sky-700',
  RITIRATO: 'bg-violet-50 text-violet-700',
};

export default function ProspectingPage() {
  const [tab, setTab] = useState<'STACKING' | 'DIALER'>('STACKING');
  // filtri e conteggi dal motore di ricerca; la tabella pagina i risultati sul server
  const search = usePropertySearch<StackedProperty>({ fetchItems: false });
  const [signalFilter, setSignalFilter] = useState<string[]>([]);
  const [stackTotal, setStackTotal] = useState(0);
  const [signalCounts, setSignalCounts] = useState<Record<string, number>>({});
  const [queue, setQueue] = useState<DialerContact[]>([]);
  const [dialerIdx, setDialerIdx] = useState(0);
  const [callNotes, setCallNotes] = useState('');
  const [callsDone, setCallsDone] = useState(0);
  const [minStack, setMinStack] = useState(1);

  async function load() {
    const res = await fetch('/api/prospecting?section=dialer');
    if (res.ok) {
      const d = await res.json();
      setQueue(d.dialerQueue || []);
    }
  }

  useEffect(() => {
    fetch('/api/prospecting?section=dialer')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setQueue(d.dialerQueue || []))
      .catch(() => {});
  }, []);

  async function logDialerOutcome(outcome: string, stageCode?: string) {
    const current = queue[dialerIdx];
    if (!current) return;
    await fetch('/api/prospecting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contactId: current.id,
        outcome,
        notes: callNotes,
        stageCode,
      }),
    });
    setCallNotes('');
    setCallsDone((c) => c + 1);
    if (dialerIdx < queue.length - 1) {
      setDialerIdx((i) => i + 1);
    } else {
      setDialerIdx(0);
    }
    load();
  }

  const tableParams = {
    ...filtersToParams(search.filters),
    section: 'stacking',
    minStack: String(minStack),
    signals: signalFilter.join(',') || undefined,
  };
  const currentContact = queue[dialerIdx];

  return (
    <AppShell
      title="Prospecting & Power Dialer"
      subtitle="List Stacking (stile PropStream / BatchLeads) & Coda Acquisizione (stile Mojo / RedX / Vulcan7)"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            <button
              onClick={() => setTab('STACKING')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                tab === 'STACKING'
                  ? 'bg-[#0B192C] text-white'
                  : 'text-slate-600 hover:text-[#0B192C]'
              }`}
            >
              <Layers className="h-4 w-4" /> List Stacking Immobili ({stackTotal})
            </button>
            <button
              onClick={() => setTab('DIALER')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                tab === 'DIALER'
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 hover:text-[#0B192C]'
              }`}
            >
              <PhoneCall className="h-4 w-4" /> Power Dialer Venditori ({queue.length})
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-teal-600" />
            <span>Solo fonti autorizzate &amp; contatti con base giuridica GDPR</span>
          </div>
        </div>

        {tab === 'STACKING' ? (
          <PropertySearchLayout
            search={search}
            resultLabel="immobili con segnali"
            showSort={false}
            shownCount={stackTotal}
            showEmpty={false}
            emptyHint="Riduci i segnali richiesti o togli qualche filtro."
            toolbar={
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
                <span className="px-2 text-xs text-slate-500">Segnali minimi</span>
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    onClick={() => setMinStack(n)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      minStack === n ? 'bg-[#0B192C] text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {n}+
                  </button>
                ))}
              </div>
            }
          >
            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs text-slate-600">
                  <strong className="text-[#0B192C]">Quali segnali ti interessano?</strong> Più segnali accumula un immobile, più è
                  probabile che il venditore sia motivato. Scegli quelli che deve avere.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {Object.entries(SIGNAL_LABELS).map(([key, label]) => {
                    const active = signalFilter.includes(key);
                    const n = signalCounts[key] || 0;
                    return (
                      <button
                        key={key}
                        onClick={() => setSignalFilter(active ? signalFilter.filter((s) => s !== key) : [...signalFilter, key])}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-teal-500 hover:text-teal-700'
                        }`}
                      >
                        {label}
                        <span className={`tabular-nums ${active ? 'text-teal-100' : 'text-slate-400'}`}>{n}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <DataTable<StackedProperty>
                  endpoint="/api/prospecting"
                  params={tableParams}
                  rowKey={(p) => p.id}
                  defaultSort={{ key: 'stack', dir: 'desc' }}
                  emptyText="Nessun immobile con questi segnali."
                  onData={(d) => {
                    setStackTotal(Number(d.total) || 0);
                    setSignalCounts((d.signalCounts as Record<string, number>) || {});
                  }}
                  columns={[
                    {
                      key: 'stack',
                      label: 'Segnali',
                      sortable: true,
                      render: (p) => (
                        <span
                          className={`inline-grid h-8 w-8 place-items-center rounded-xl text-sm font-extrabold ${
                            p.stackCount >= 3 ? 'bg-teal-600 text-white' : p.stackCount === 2 ? 'bg-[#0B192C] text-white' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {p.stackCount}
                        </span>
                      ),
                    },
                    {
                      key: 'title',
                      label: 'Immobile',
                      sortable: true,
                      className: 'min-w-[220px] max-w-[320px]',
                      render: (p) => (
                        <>
                          <Link href={`/immobili/${p.id}`} className="line-clamp-2 font-bold text-[#0B192C] hover:text-teal-700">
                            <PropertyTitle title={p.title} />
                          </Link>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {p.quartiere} · {p.surfaceSqm} mq {p.isDemoData ? '· DEMO' : ''}
                          </p>
                        </>
                      ),
                    },
                    {
                      key: 'signals',
                      label: 'Perché contattarlo',
                      render: (p) => (
                        <div className="flex flex-wrap gap-1">
                          {p.signals.map((s) => (
                            <span key={s} className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${SIGNAL_TONE[s] || 'bg-teal-50 text-teal-800'}`}>
                              {SIGNAL_LABELS[s] || s}
                            </span>
                          ))}
                        </div>
                      ),
                    },
                    {
                      key: 'price',
                      label: 'Prezzo',
                      sortable: true,
                      align: 'right',
                      className: 'whitespace-nowrap',
                      render: (p) => (
                        <span className="font-bold tabular-nums text-[#0B192C]">
                          €{p.price.toLocaleString('it-IT')}
                          <span className="block text-[10px] font-normal text-slate-500">€{p.pricePerSqm.toLocaleString('it-IT')}/mq</span>
                        </span>
                      ),
                    },
                    {
                      key: 'deviation',
                      label: 'Vs zona',
                      sortable: true,
                      align: 'right',
                      render: (p) => (
                        <span className={`font-bold tabular-nums ${p.deviationPct < 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {p.deviationPct > 0 ? `+${p.deviationPct}%` : `${p.deviationPct}%`}
                        </span>
                      ),
                    },
                    {
                      key: 'days',
                      label: 'Online',
                      sortable: true,
                      align: 'right',
                      className: 'whitespace-nowrap',
                      render: (p) => <span className="tabular-nums text-slate-600">{p.daysOnMarket} gg</span>,
                    },
                    {
                      key: 'score',
                      label: 'Score',
                      sortable: true,
                      align: 'right',
                      render: (p) => <span className="font-extrabold tabular-nums text-[#0B192C]">{p.opportunityScore}</span>,
                    },
                    {
                      key: 'open',
                      label: '',
                      align: 'right',
                      render: (p) => (
                        <Link href={`/immobili/${p.id}`} className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-teal-700 hover:underline">
                          Apri <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      ),
                    },
                  ]}
                />
              </div>
            </div>
          </PropertySearchLayout>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                    Sessione Power Dialer • Lead {queue.length > 0 ? dialerIdx + 1 : 0} di{' '}
                    {queue.length}
                  </span>
                  <h3 className="text-xl font-bold text-[#0B192C] mt-0.5">
                    {currentContact
                      ? `${currentContact.firstName} ${currentContact.lastName}`
                      : 'Nessun contatto in coda'}
                  </h3>
                </div>
                <div className="text-right text-xs">
                  <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
                    Chiamate sessione: {callsDone}
                  </span>
                </div>
              </div>

              {currentContact && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 p-4 text-xs">
                    <div>
                      <p className="text-slate-500">Telefono</p>
                      <p className="text-sm font-bold text-[#0B192C]">
                        {currentContact.phone || 'Non presente'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Zona Immobile</p>
                      <p className="text-sm font-bold text-[#0B192C]">
                        {currentContact.sellerProfile?.propertyZone ||
                          currentContact.zoneOfInterest ||
                          'Roma'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Fase Pipeline Venditori</p>
                      <p className="text-sm font-bold text-teal-700">
                        {currentContact.deals[0]?.stage.name || 'Nuovo potenziale contatto'}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 text-xs space-y-1">
                    <p className="font-bold text-teal-900">Traccia di chiamata suggerita</p>
                    <p className="text-teal-800 leading-relaxed">
                      &ldquo;Buongiorno {currentContact.firstName}, sono un consulente immobiliare
                      indipendente specializzato su{' '}
                      {currentContact.sellerProfile?.propertyZone || 'Roma'}. Sto seguendo
                      acquirenti qualificati in zona e volevo verificare se stesse ancora valutando
                      la vendita o una stima comparativa aggiornata senza impegno.&rdquo;
                    </p>
                  </div>

                  <textarea
                    rows={3}
                    value={callNotes}
                    onChange={(e) => setCallNotes(e.target.value)}
                    placeholder="Appunti rapidi durante la telefonata..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                  />

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <button
                      onClick={() =>
                        logDialerOutcome('APPUNTAMENTO_FISSATO', 'VEND_5_APPUNTAMENTO')
                      }
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-3 py-3 text-xs font-bold text-white hover:bg-teal-700"
                    >
                      <CalendarPlus className="h-4 w-4" /> Appuntamento
                    </button>
                    <button
                      onClick={() => logDialerOutcome('RICHIAMARE', 'VEND_4_PRIMO_CONTATTO')}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-[#0B192C] px-3 py-3 text-xs font-bold text-white hover:bg-[#132844]"
                    >
                      <Clock className="h-4 w-4" /> Richiamare
                    </button>
                    <button
                      onClick={() => logDialerOutcome('NESSUNA_RISPOSTA')}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <PhoneOff className="h-4 w-4" /> Non risponde
                    </button>
                    <button
                      onClick={() =>
                        logDialerOutcome('NON_INTERESSATO', 'VEND_10_NON_INTERESSATO')
                      }
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <XCircle className="h-4 w-4" /> Non interessato
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0B192C]">Coda Contatti</h3>
              <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                {queue.map((c, idx) => (
                  <button
                    key={c.id}
                    onClick={() => setDialerIdx(idx)}
                    className={`w-full text-left py-2.5 px-2.5 rounded-lg text-xs flex items-center justify-between ${
                      idx === dialerIdx ? 'bg-teal-50 border border-teal-200' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <p className="font-bold text-[#0B192C]">
                        {c.firstName} {c.lastName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {c.zoneOfInterest || 'Roma'} • {c.phone || '—'}
                      </p>
                    </div>
                    {c.interactions.length > 0 && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
