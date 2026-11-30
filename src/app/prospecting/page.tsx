'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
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
  SCORE_ALTO: 'Score ≥75',
  ASTA: 'Asta',
  NUOVO: 'Nuovo (14gg)',
};

export default function ProspectingPage() {
  const [tab, setTab] = useState<'STACKING' | 'DIALER'>('STACKING');
  const [properties, setProperties] = useState<StackedProperty[]>([]);
  const [queue, setQueue] = useState<DialerContact[]>([]);
  const [dialerIdx, setDialerIdx] = useState(0);
  const [callNotes, setCallNotes] = useState('');
  const [callsDone, setCallsDone] = useState(0);
  const [minStack, setMinStack] = useState(1);

  async function load() {
    const res = await fetch('/api/prospecting');
    if (res.ok) {
      const d = await res.json();
      setProperties(d.stackedProperties || []);
      setQueue(d.dialerQueue || []);
    }
  }

  useEffect(() => {
    load();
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

  const filteredProps = properties.filter((p) => p.stackCount >= minStack);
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
              <Layers className="h-4 w-4" /> List Stacking Immobili ({filteredProps.length})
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
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-600">
                <strong>List Stacking:</strong> gli immobili che accumulano più segnali di
                motivazione (ribasso, permanenza &gt;90gg, sotto media zona, da ristrutturare)
                appaiono in cima.
              </p>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">Segnali minimi:</span>
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    onClick={() => setMinStack(n)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      minStack === n
                        ? 'bg-[#0B192C] text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {n}x+ Stack
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Stack</th>
                      <th className="px-4 py-3">Immobile / Zona</th>
                      <th className="px-4 py-3">Segnali Motivazione</th>
                      <th className="px-4 py-3">Prezzo / €/mq</th>
                      <th className="px-4 py-3">Scostamento</th>
                      <th className="px-4 py-3">Giorni</th>
                      <th className="px-4 py-3">Score</th>
                      <th className="px-4 py-3 text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProps.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center justify-center rounded-lg px-2 py-1 font-bold ${
                              p.stackCount >= 3
                                ? 'bg-teal-600 text-white'
                                : p.stackCount === 2
                                ? 'bg-[#0B192C] text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {p.stackCount}x
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#0B192C]">{p.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {p.quartiere} • {p.surfaceSqm} mq {p.isDemoData ? '• DEMO' : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {p.signals.map((s) => (
                              <span
                                key={s}
                                className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-semibold text-teal-800"
                              >
                                {SIGNAL_LABELS[s] || s}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          €{p.price.toLocaleString('it-IT')}
                          <span className="block text-[10px] text-slate-500">
                            €{p.pricePerSqm.toLocaleString('it-IT')}/mq
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold text-teal-700">
                          {p.deviationPct > 0 ? `+${p.deviationPct}%` : `${p.deviationPct}%`}
                        </td>
                        <td className="px-4 py-3">{p.daysOnMarket} gg</td>
                        <td className="px-4 py-3 font-bold">{p.opportunityScore}/100</td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/immobili/${p.id}`}
                            className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                          >
                            Apri <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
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
