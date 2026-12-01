'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, DoorOpen, Gavel, Home, Lock, Ruler, Scale, TrendingDown, Wrench } from 'lucide-react';
import type { AuctionDetails, Occupancy } from '@/lib/connectors/auction-extract';

const eur = (n?: number) => (n ? `€${n.toLocaleString('it-IT')}` : '—');

function fmtDateTime(s?: string): string {
  if (!s) return '—';
  const [d, t] = s.split('T');
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${y}${t ? ` ore ${t.slice(0, 5)}` : ''}`;
}

export const OCCUPANCY_META: Record<Occupancy, { label: string; tone: string; desc: string }> = {
  LIBERO: { label: 'Libero', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200', desc: 'Immobile libero: disponibile subito dopo il decreto di trasferimento.' },
  OCCUPATO_DEBITORE: {
    label: 'Occupato dal debitore',
    tone: 'bg-orange-50 text-orange-700 ring-orange-200',
    desc: 'Abitato dall’esecutato: la liberazione è a cura del custode, di norma senza costi per l’aggiudicatario.',
  },
  OCCUPATO_TERZI: {
    label: 'Occupato da terzi',
    tone: 'bg-rose-50 text-rose-700 ring-rose-200',
    desc: 'Occupato da terzi (es. inquilino): verifica in perizia se il contratto è opponibile all’acquirente.',
  },
  OCCUPATO: { label: 'Occupato', tone: 'bg-orange-50 text-orange-700 ring-orange-200', desc: 'Il portale lo indica come occupato: dettagli nella perizia.' },
};

const CONDITION_LABEL: Record<string, string> = { OTTIMO: 'Ottimo stato', BUONO: 'Buono stato', ABITABILE: 'Abitabile', DA_RISTRUTTURARE: 'Da ristrutturare' };

function Row({ label, value }: { label: string; value?: string | number | null }) {
  if (value === undefined || value === null || value === '') return null;
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-xs">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-semibold text-[#0B192C]">{value}</span>
    </div>
  );
}

/** Dati dell'asta letti dalla scheda del portale: prezzi, date, ribassi, occupazione, stato, composizione e procedura. */
export default function AuctionDetailsCard({ details }: { details: AuctionDetails }) {
  const [now] = useState(() => Date.now());
  const a = details;
  const days = a.auctionDate ? Math.ceil((new Date(a.auctionDate.length === 10 ? `${a.auctionDate}T12:00:00` : a.auctionDate).getTime() - now) / 86400000) : null;
  const history = a.history || [];
  const first = history[0]?.basePrice;
  const occ = a.occupancy ? OCCUPANCY_META[a.occupancy] : null;

  return (
    <section className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-xs">
      <div className="flex items-center justify-between gap-2 bg-amber-50 px-5 py-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
          <Gavel className="h-4 w-4" /> Dettagli dell’asta
        </h3>
        {days !== null && (
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${days < 0 ? 'bg-slate-200 text-slate-600' : days <= 7 ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'}`}>
            {days < 0 ? 'Asta già svolta' : days === 0 ? 'Asta oggi' : `tra ${days} giorni`}
          </span>
        )}
      </div>

      <div className="space-y-4 p-5">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Prezzo base</p>
            <p className="text-lg font-extrabold tabular-nums text-[#0B192C]">{eur(a.basePrice)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Offerta minima</p>
            <p className="text-lg font-extrabold tabular-nums text-teal-700">{eur(a.minOffer)}</p>
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          <Row label="Data asta" value={fmtDateTime(a.auctionDate)} />
          <Row label="Termine offerte" value={a.offerDeadline ? fmtDateTime(a.offerDeadline) : undefined} />
          <Row label="Rilancio minimo" value={a.minRaise ? eur(a.minRaise) : undefined} />
          <Row label="Valore di stima" value={a.appraisalValue ? eur(a.appraisalValue) : undefined} />
          <Row label="Vendita" value={[a.saleType, a.saleMode].filter(Boolean).join(' · ') || undefined} />
        </div>

        {history.length > 1 && (
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <TrendingDown className="h-3.5 w-3.5 text-rose-600" />
              {a.rounds ? `${a.rounds} ${a.rounds === 1 ? 'ribasso' : 'ribassi'}` : 'Storico delle vendite'}
              {a.reductionPct ? <span className="text-rose-600">· −{a.reductionPct}% dal primo prezzo</span> : null}
            </p>
            <ol className="space-y-1">
              {history.map((h, i) => {
                const pct = first && i > 0 ? Math.round(((h.basePrice - first) / first) * 100) : 0;
                const current = i === history.length - 1;
                return (
                  <li key={h.date} className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${current ? 'bg-amber-50 font-bold' : 'text-slate-600'}`}>
                    <span className="tabular-nums">
                      {fmtDateTime(h.date)} {current ? '· attuale' : i < history.length - 1 ? '· deserta' : ''}
                    </span>
                    <span className="tabular-nums">
                      {eur(h.basePrice)}
                      {pct !== 0 && <span className="ml-1.5 text-rose-600">{pct}%</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {occ && (
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              {a.occupancy === 'LIBERO' ? <DoorOpen className="h-3.5 w-3.5 text-emerald-600" /> : <Lock className="h-3.5 w-3.5 text-orange-600" />} Occupazione
            </p>
            <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 ${occ.tone}`}>{occ.label}</span>
            {a.liberationOrder && <span className="ml-1.5 inline-block rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-700 ring-1 ring-teal-200">Ordine di liberazione emesso</span>}
            <p className="text-[11px] text-slate-500">{occ.desc}</p>
            {a.occupancyNote && <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] italic text-slate-600">“{a.occupancyNote}”</p>}
          </div>
        )}

        {(a.condition || a.layout || a.compliance) && (
          <div className="space-y-2">
            {a.condition && (
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Wrench className="h-3.5 w-3.5" /> Stato: <span className="text-[#0B192C]">{CONDITION_LABEL[a.condition]}</span>
                </p>
                {a.conditionNote && <p className="mt-0.5 text-[11px] italic text-slate-500">“{a.conditionNote}”</p>}
              </div>
            )}
            {a.layout && (
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Ruler className="h-3.5 w-3.5" /> Composizione
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{a.layout}</p>
              </div>
            )}
            {a.compliance && (
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  {a.compliance === 'CONFORME' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />}
                  {a.compliance === 'CONFORME' ? 'Conforme (urbanistica/catasto)' : 'Difformità segnalate'}
                </p>
                {a.complianceNote && <p className="mt-0.5 text-[11px] italic text-slate-500">“{a.complianceNote}”</p>}
              </div>
            )}
          </div>
        )}

        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Scale className="h-3.5 w-3.5" /> Procedura
          </p>
          <div className="divide-y divide-slate-100">
            <Row label="Tribunale" value={a.court} />
            <Row label="Procedura n." value={a.procedure} />
            <Row label="Lotto" value={a.lot} />
            <Row label="Tipo" value={a.procedureType} />
            <Row label="Giudice" value={a.judge} />
            <Row label="Delegato alla vendita" value={a.delegate} />
            <Row label="Custode (visite)" value={a.custodian} />
            <Row label="Categoria catastale" value={a.cadastralCategory} />
          </div>
        </div>

        <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-400">
          <Home className="mt-0.5 h-3 w-3 shrink-0" />
          Dati letti in automatico dalla scheda del portale d’aste. Fanno fede l’avviso di vendita e la perizia nei documenti.
        </p>
      </div>
    </section>
  );
}
