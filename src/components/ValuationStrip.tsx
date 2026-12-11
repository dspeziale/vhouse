'use client';

import Link from 'next/link';
import { Info, Landmark, Megaphone, Receipt } from 'lucide-react';
import type { Valuation } from '@/lib/valuation';

function deal(dealPct: number, rent: boolean) {
  if (dealPct <= -15) return { label: rent ? 'Canone molto basso' : 'Ottimo affare', tone: 'bg-emerald-400 text-emerald-950' };
  if (dealPct <= -5) return { label: rent ? 'Canone conveniente' : 'Buon prezzo', tone: 'bg-emerald-400/25 text-emerald-200' };
  if (dealPct < 5) return { label: 'In linea', tone: 'bg-white/10 text-slate-200' };
  return { label: rent ? 'Sopra il valore' : 'Sopra il valore', tone: 'bg-orange-400/25 text-orange-200' };
}

function DealBadge({ pct, rent }: { pct: number; rent: boolean }) {
  const d = deal(pct, rent);
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold tabular-nums ${d.tone}`}>
      {pct > 0 ? '+' : ''}
      {pct}% · {d.label}
    </span>
  );
}

/** Formati: in vendita euro interi, in affitto canoni al mese (€/m² con un decimale). */
function formats(rent: boolean) {
  const n0 = (n: number) => Math.round(n).toLocaleString('it-IT');
  return {
    total: (n: number) => `€${n0(n)}${rent ? '/mese' : ''}`,
    sqm: (n: number) => (rent ? `€${n.toLocaleString('it-IT', { maximumFractionDigits: 1 })}/mq` : `€${n0(n)}/mq`),
  };
}

/**
 * Barra min–max (come la forchetta OMI): il trattino bianco è la stima, il pallino è il prezzo di questo immobile
 * (verde se sotto la stima, arancio se sopra; ai bordi con la freccia se è fuori dalla forchetta).
 */
function Band({
  minSqm,
  maxSqm,
  markSqm,
  priceSqm,
  min,
  max,
  minLabel,
  maxLabel,
  gradient,
  rent,
}: {
  minSqm: number;
  maxSqm: number;
  markSqm: number;
  priceSqm: number;
  min: number;
  max: number;
  minLabel: string;
  maxLabel: string;
  gradient: string;
  rent: boolean;
}) {
  const f = formats(rent);
  const span = maxSqm - minSqm;
  const at = (x: number) => (span > 0 ? ((x - minSqm) / span) * 100 : 50);
  const mark = Math.max(0, Math.min(100, at(markSqm)));
  const priceAt = at(priceSqm);
  const price = Math.max(0, Math.min(100, priceAt));
  const below = priceSqm <= markSqm;
  return (
    <div className="mt-3">
      <div className={`relative h-2 rounded-full bg-gradient-to-r ${gradient}`}>
        <span className="vh-keep absolute top-1/2 h-4 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-slate-700 bg-white shadow" style={{ left: `${mark}%` }} title={`Stima ${f.sqm(markSqm)}`} />
        <span
          className={`vh-keep absolute top-1/2 grid h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-[8px] font-black text-white shadow ${below ? 'bg-emerald-500' : 'bg-orange-500'}`}
          style={{ left: `${price}%` }}
          title={`Questo immobile: ${f.sqm(priceSqm)}`}
        >
          {priceAt < 0 ? '‹' : priceAt > 100 ? '›' : ''}
        </span>
      </div>
      <div className="mt-1 flex justify-between gap-3 text-[10px] tabular-nums text-slate-400">
        <span>
          {minLabel} <b className="text-slate-200">{f.total(min)}</b> ({f.sqm(minSqm)})
        </span>
        <span className="text-right">
          {maxLabel} <b className="text-slate-200">{f.total(max)}</b> ({f.sqm(maxSqm)})
        </span>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="vh-keep inline-block h-3 w-1.5 rounded-full border border-slate-700 bg-white" /> stima {f.sqm(markSqm)}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className={`vh-keep inline-block h-2 w-2 rounded-full ${below ? 'bg-emerald-500' : 'bg-orange-500'}`} /> questo immobile {f.sqm(priceSqm)}
        </span>
      </p>
    </div>
  );
}

/** Valutazione: forchetta OMI, prezzi reali e quotazione da annunci, ognuno con la sua barra min–max e lo scostamento %. */
export default function ValuationStrip({ valuation }: { valuation: Valuation }) {
  const { omi, sold, asking, notes } = valuation;
  if (!omi && !sold && !asking && !notes.length) return null;
  const rent = valuation.kind === 'AFFITTO';
  const f = formats(rent);
  const priceSqm = valuation.askingPrice / valuation.surfaceSqm;
  const fromAds = omi?.source === 'ANNUNCI';
  const bandLabel = fromAds ? 'da annunci' : 'OMI';
  const surface = `× ${valuation.surfaceSqm} mq`;
  return (
    <div className="mt-5 grid gap-3 lg:grid-cols-2">
      {omi ? (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-teal-300">
                <Landmark className="h-3 w-3" /> {fromAds ? 'Valore da annunci (manca l’OMI)' : rent ? 'OMI locazione' : 'Valore OMI'}
                {omi.semester ? ` · ${omi.semester.replace('-S', '/').replace(' sem. ', '/')}` : ''}
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{f.total(omi.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {f.sqm(omi.estimateSqm)} {surface}, stimato dalle caratteristiche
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
            <DealBadge pct={omi.dealPct} rent={rent} />
          </div>
          {/* forchetta: caratteristiche scarse → minimo, caratteristiche alte → massimo */}
          <Band
            minSqm={omi.minSqm}
            maxSqm={omi.maxSqm}
            markSqm={omi.estimateSqm}
            priceSqm={priceSqm}
            min={omi.min}
            max={omi.max}
            minLabel={`Minimo ${bandLabel}`}
            maxLabel={`Massimo ${bandLabel}`}
            gradient="from-slate-600 via-teal-700 to-teal-400"
            rent={rent}
          />
          {/* scaletta: dal minimo OMI ogni caratteristica aggiunge punti verso il massimo */}
          {omi.factors.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-semibold text-slate-400">Scaletta:</span>
              {omi.factors.map((x) => (
                <span key={x.label} className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${x.delta > 0 ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/10 text-slate-300'}`}>
                  +{x.delta} {x.label}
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
                <Receipt className="h-3 w-3" /> {rent ? 'Prezzi reali di affitto' : 'Prezzi reali di vendita'}
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{f.total(sold.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {f.sqm(sold.medianSqm)}: mediana di {sold.count} {rent ? 'affitti conclusi' : 'atti'} {sold.scope ? `(${sold.scope})` : 'della zona'} negli ultimi {sold.months} mesi
              </p>
            </div>
            <DealBadge pct={sold.dealPct} rent={rent} />
          </div>
          {sold.p75Sqm > sold.p25Sqm && (
            <Band
              minSqm={sold.p25Sqm}
              maxSqm={sold.p75Sqm}
              markSqm={sold.medianSqm}
              priceSqm={priceSqm}
              min={sold.p25Sqm * valuation.surfaceSqm}
              max={sold.p75Sqm * valuation.surfaceSqm}
              minLabel="Basso"
              maxLabel="Alto"
              gradient="from-slate-600 via-amber-700 to-amber-400"
              rent={rent}
            />
          )}
          <p className="mt-2 text-[10px] text-slate-400">
            {rent ? (
              <>
                Canoni degli annunci in affitto della zona usciti dal mercato come affittati (vedi{' '}
                <Link href="/ritirati" className="font-bold text-amber-200 underline underline-offset-2">
                  Ritirati
                </Link>
                ). Barra: metà centrale dei canoni.
              </>
            ) : (
              <>
                Prezzi effettivamente pagati dagli atti caricati in{' '}
                <Link href="/atti" className="font-bold text-amber-200 underline underline-offset-2">
                  Atti di vendita
                </Link>
                . Barra: metà centrale dei prezzi.
              </>
            )}
          </p>
        </div>
      ) : null}

      {asking ? (
        <div className={`rounded-2xl border border-white/10 bg-white/5 p-4 ${omi && sold ? 'lg:col-span-2' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-sky-300">
                <Megaphone className="h-3 w-3" /> {rent ? 'Da affitti' : 'Quotazione da annunci'}
                {asking.reliable ? '' : ' · pochi annunci'}
              </p>
              <p className="mt-0.5 text-xl font-extrabold tabular-nums text-white">{f.total(asking.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {rent ? (
                  <>
                    Canone richiesto mediano {f.sqm(asking.medianSqm)} su {asking.count} annunci in affitto ({asking.scope})
                  </>
                ) : (
                  <>
                    Richiesta mediana {f.sqm(asking.medianSqm)} su {asking.count} annunci ({asking.scope}), meno il {Math.round((1 - asking.ratio) * 100)}% di sconto medio tra richiesta e atti ={' '}
                    {f.sqm(asking.realSqm)}
                  </>
                )}
              </p>
            </div>
            <DealBadge pct={asking.dealPct} rent={rent} />
          </div>
          {asking.p75Sqm > asking.p25Sqm && (
            <Band
              minSqm={asking.p25Sqm * asking.ratio}
              maxSqm={asking.p75Sqm * asking.ratio}
              markSqm={asking.realSqm}
              priceSqm={priceSqm}
              min={asking.p25Sqm * asking.ratio * valuation.surfaceSqm}
              max={asking.p75Sqm * asking.ratio * valuation.surfaceSqm}
              minLabel="Basso"
              maxLabel="Alto"
              gradient="from-slate-600 via-sky-700 to-sky-400"
              rent={rent}
            />
          )}
          <p className="mt-2 text-[10px] text-slate-400">
            {rent ? 'Barra: metà centrale dei canoni richiesti.' : 'Barra: metà centrale dei prezzi richiesti, già scontati come la stima.'}
          </p>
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
