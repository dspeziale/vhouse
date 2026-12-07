'use client';

import Link from 'next/link';
import { Info, Landmark, Megaphone, Receipt } from 'lucide-react';
import type { Valuation } from '@/lib/valuation';

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;

function deal(dealPct: number) {
  if (dealPct <= -15) return { label: 'Ottimo affare', tone: 'bg-emerald-400 text-emerald-950' };
  if (dealPct <= -5) return { label: 'Buon prezzo', tone: 'bg-emerald-400/25 text-emerald-200' };
  if (dealPct < 5) return { label: 'In linea', tone: 'bg-white/10 text-slate-200' };
  return { label: 'Sopra il valore', tone: 'bg-orange-400/25 text-orange-200' };
}

function DealBadge({ pct }: { pct: number }) {
  const d = deal(pct);
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold tabular-nums ${d.tone}`}>
      {pct > 0 ? '+' : ''}
      {pct}% · {d.label}
    </span>
  );
}

/** Valutazione OMI in euro (min–max e stima per caratteristiche) e prezzi reali dagli atti, con lo scostamento % del prezzo. */
export default function ValuationStrip({ valuation }: { valuation: Valuation }) {
  const { omi, sold, asking, notes } = valuation;
  if (!omi && !sold && !asking && !notes.length) return null;
  const fromAds = omi?.source === 'ANNUNCI';
  const bandLabel = fromAds ? 'da annunci' : 'OMI';
  return (
    <div className="mt-5 grid gap-3 lg:grid-cols-2">
      {omi ? (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-teal-300">
                <Landmark className="h-3 w-3" /> {fromAds ? 'Valore da annunci (manca l’OMI)' : 'Valore OMI'}{omi.semester ? ` · ${omi.semester.replace('-S', ' sem. ')}` : ''}
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{eur(omi.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {eur(omi.estimateSqm)}/mq × {valuation.surfaceSqm} mq, stimato dalle caratteristiche
              </p>
              {omi.zone ? (
                <p className="mt-0.5 text-[11px] text-teal-200/80">
                  {omi.zone.code ? (
                    <>
                      Zona OMI <b>{omi.zone.code}</b>
                    </>
                  ) : (
                    'Quotazioni OMI'
                  )}
                  {omi.zone.name
                    ? ` · ${omi.zone.name === omi.zone.name.toUpperCase() ? omi.zone.name.toLowerCase().replace(/(^|[\s(.])\S/g, (c) => c.toUpperCase()) : omi.zone.name}`
                    : ''}{' '}
                  · {omi.zone.tipo}
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] text-slate-500">Quotazione inserita per il quartiere</p>
              )}
            </div>
            <DealBadge pct={omi.dealPct} />
          </div>
          {/* forchetta: caratteristiche scarse → minimo, caratteristiche alte → massimo */}
          <div className="mt-3">
            <div className="relative h-2 rounded-full bg-gradient-to-r from-slate-600 via-teal-700 to-teal-400">
              <span className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow" style={{ left: `${omi.position}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-400">
              <span>
                Minimo {bandLabel} <b className="text-slate-200">{eur(omi.min)}</b> ({eur(omi.minSqm)}/mq)
              </span>
              <span className="text-right">
                Massimo {bandLabel} <b className="text-slate-200">{eur(omi.max)}</b> ({eur(omi.maxSqm)}/mq)
              </span>
            </div>
          </div>
          {/* scaletta: dal minimo OMI ogni caratteristica aggiunge punti verso il massimo */}
          {omi.factors.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-semibold text-slate-400">Scaletta:</span>
              {omi.factors.map((f) => (
                <span key={f.label} className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${f.delta > 0 ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/10 text-slate-300'}`}>
                  +{f.delta} {f.label}
                </span>
              ))}
              <span className="text-[10px] font-bold text-white">= {omi.position}/100</span>
            </div>
          )}
        </div>
      ) : null}

      {sold ? (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-amber-300">
                <Receipt className="h-3 w-3" /> Prezzi reali di vendita
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{eur(sold.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {eur(sold.medianSqm)}/mq: mediana di {sold.count} atti {sold.scope ? `(${sold.scope})` : 'della zona'} negli ultimi {sold.months} mesi
              </p>
            </div>
            <DealBadge pct={sold.dealPct} />
          </div>
          <p className="mt-2 text-[10px] text-slate-400">
            Prezzi effettivamente pagati dagli atti caricati in{' '}
            <Link href="/atti" className="font-bold text-amber-200 underline underline-offset-2">
              Atti di vendita
            </Link>
            .
          </p>
        </div>
      ) : null}

      {asking ? (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-sky-300">
                <Megaphone className="h-3 w-3" /> Quotazione da annunci{asking.reliable ? '' : ' · pochi annunci'}
              </p>
              <p className="mt-0.5 text-xl font-extrabold tabular-nums text-white">{eur(asking.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                Richiesta mediana {eur(asking.medianSqm)}/mq su {asking.count} annunci ({asking.scope}; metà tra {eur(asking.p25Sqm)} e {eur(asking.p75Sqm)}/mq), meno il{' '}
                {Math.round((1 - asking.ratio) * 100)}% di sconto medio tra richiesta e atti = {eur(asking.realSqm)}/mq
              </p>
            </div>
            <DealBadge pct={asking.dealPct} />
          </div>
        </div>
      ) : null}

      {notes.length > 0 && (
        <div className="flex items-start gap-2 rounded-2xl border border-dashed border-white/15 p-3 text-[11px] text-slate-400 lg:col-span-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notes.join(' ')}</span>
        </div>
      )}
    </div>
  );
}
