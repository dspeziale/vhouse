'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BadgePercent, Info, Landmark, Megaphone, Receipt, TriangleAlert } from 'lucide-react';
import type { Valuation } from '@/lib/valuation';
import { offScale } from '@/lib/off-scale';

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

/** Riquadro della valutazione: a sinistra titolo, stima e spiegazione, a destra la barra (su smartphone uno sotto l'altro). */
function Panel({ head, side, children }: { head: ReactNode; side: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div className="grid gap-x-6 gap-y-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center">
        <div className="min-w-0">{head}</div>
        <div className="min-w-0 lg:-mt-2">{side}</div>
      </div>
      {children}
    </div>
  );
}

function Title({ icon: Icon, tone, children }: { icon: typeof Landmark; tone: string; children: ReactNode }) {
  return (
    <p className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest ${tone}`}>
      <Icon className="h-3 w-3" /> {children}
    </p>
  );
}

const titleCase = (n: string) => (n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s(.'’])\S/g, (c) => c.toUpperCase()) : n);

/**
 * Valutazione, tre riquadri uno sopra l'altro con la loro barra min–max e lo scostamento %.
 * Vendite: valore OMI, prezzi reali (atti), quotazione da annunci. Locazioni: OMI, accordo territoriale, annunci in locazione.
 */
export default function ValuationStrip({ valuation }: { valuation: Valuation }) {
  const { omi, sold, asking, accordo, notes } = valuation;
  if (!omi && !sold && !asking && !accordo && !notes.length) return null;
  const rent = valuation.kind === 'AFFITTO';
  const f = formats(rent);
  const priceSqm = valuation.askingPrice / valuation.surfaceSqm;
  const fromAds = omi?.source === 'ANNUNCI';
  const bandLabel = fromAds ? 'da annunci' : 'OMI';
  const surface = `× ${valuation.surfaceSqm} mq`;
  return (
    <div className="mt-5 space-y-3">
      {omi ? (
        <Panel
          head={
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Title icon={Landmark} tone="text-teal-300">
                  {fromAds ? 'Valore da annunci (manca l’OMI)' : rent ? 'OMI locazione' : 'Valore OMI'}
                  {omi.semester ? ` · ${omi.semester.replace('-S', '/').replace(' sem. ', '/')}` : ''}
                </Title>
                <DealBadge pct={omi.dealPct} rent={rent} />
              </div>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{f.total(omi.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {f.sqm(omi.estimateSqm)} {surface}, stimato dalle caratteristiche
              </p>
              {omi.zone ? (
                <p className="mt-0.5 text-[11px] text-slate-300">
                  {omi.zone.code ? (
                    <>
                      Zona OMI <b>{omi.zone.code}</b>
                    </>
                  ) : (
                    'Quotazioni OMI'
                  )}
                  {omi.zone.name ? ` · ${titleCase(omi.zone.name)}` : ''} · {omi.zone.tipo}
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] text-slate-500">Quotazione inserita per il quartiere</p>
              )}
            </>
          }
          side={
            /* forchetta: caratteristiche scarse → minimo, caratteristiche alte → massimo */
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
          }
        >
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
        </Panel>
      ) : null}

      {accordo ? (
        <Panel
          head={
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Title icon={BadgePercent} tone="text-amber-300">
                  Accordo territoriale · canone concordato
                </Title>
                <DealBadge pct={accordo.dealPct} rent />
              </div>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{f.total(accordo.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {f.sqm(accordo.estimateSqm)} {surface}, stessa scaletta dell’OMI
              </p>
              {accordo.overMaxPct != null && (
                <p className="vh-keep mt-1 inline-flex items-center gap-1 rounded-md bg-orange-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                  <TriangleAlert className="h-3 w-3" /> Canone {accordo.overMaxPct}% sopra il massimo dell’accordo
                </p>
              )}
            </>
          }
          side={
            <Band
              minSqm={accordo.minSqm}
              maxSqm={accordo.maxSqm}
              markSqm={accordo.estimateSqm}
              priceSqm={priceSqm}
              min={accordo.min}
              max={accordo.max}
              minLabel="Minimo accordo"
              maxLabel="Massimo accordo"
              gradient="from-slate-600 via-amber-700 to-amber-400"
              rent
            />
          }
        >
          <p className="mt-2 text-[10px] text-slate-400">
            Accordo territoriale di Roma (cedolare secca al 10%), zona {accordo.zone}
            {accordo.adiacente ? ' (zona attigua: questa non ha valori propri)' : ''}
            {accordo.maggiorazionePct ? `, con l’aumento del ${String(accordo.maggiorazionePct).replace('.', ',')}% finché manca il nuovo accordo` : ''}.
          </p>
        </Panel>
      ) : null}

      {sold ? (
        <Panel
          head={
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Title icon={Receipt} tone="text-amber-300">
                  {rent ? 'Prezzi reali di locazione' : 'Prezzi reali di vendita'}
                </Title>
                <DealBadge pct={sold.dealPct} rent={rent} />
              </div>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{f.total(sold.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {f.sqm(sold.medianSqm)}: mediana di {sold.count} {rent ? 'locazioni concluse' : 'atti'} {sold.scope ? `(${sold.scope})` : 'della zona'} negli ultimi {sold.months} mesi
              </p>
            </>
          }
          side={
            sold.p75Sqm > sold.p25Sqm ? (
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
            ) : null
          }
        >
          <p className="mt-2 text-[10px] text-slate-400">
            Prezzi effettivamente pagati dagli atti caricati in{' '}
            <Link href="/atti" className="font-bold text-amber-200 underline underline-offset-2">
              Atti di vendita
            </Link>
            . Barra: metà centrale dei prezzi.
          </p>
        </Panel>
      ) : null}

      {asking ? (
        <Panel
          head={
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Title icon={Megaphone} tone="text-sky-300">
                  {rent ? 'Da annunci di locazione' : 'Quotazione da annunci'}
                  {asking.reliable ? '' : ' · pochi annunci'}
                </Title>
                <DealBadge pct={asking.dealPct} rent={rent} />
              </div>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{f.total(asking.estimate)}</p>
              <p className="text-[11px] text-slate-400">
                {rent ? (
                  <>
                    Canone richiesto mediano {f.sqm(asking.medianSqm)} su {asking.count} annunci di locazione ({asking.scope})
                  </>
                ) : (
                  <>
                    Richiesta mediana {f.sqm(asking.medianSqm)} su {asking.count} annunci ({asking.scope}), meno il {Math.round((1 - asking.ratio) * 100)}% di sconto medio tra richiesta e atti ={' '}
                    {f.sqm(asking.realSqm)}
                  </>
                )}
              </p>
            </>
          }
          side={
            asking.p75Sqm > asking.p25Sqm ? (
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
            ) : null
          }
        >
          <p className="mt-2 text-[10px] text-slate-400">
            {rent ? 'Barra: metà centrale dei canoni richiesti.' : 'Barra: metà centrale dei prezzi richiesti, già scontati come la stima.'}
          </p>
        </Panel>
      ) : null}

      {notes.length > 0 && (
        <div className="flex items-start gap-2 rounded-2xl border border-dashed border-white/15 p-3 text-[11px] text-slate-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notes.join(' ')}</span>
        </div>
      )}
    </div>
  );
}

/** Versione compatta per gli elenchi (ritirati): una riga per riferimento con la barra min–max e il pallino del prezzo. */
export function ValuationBars({ valuation }: { valuation: Valuation }) {
  const rent = valuation.kind === 'AFFITTO';
  const f = formats(rent);
  const priceSqm = valuation.askingPrice / valuation.surfaceSqm;
  const { omi, accordo, sold, asking } = valuation;
  const rows: { key: string; label: string; min: number; max: number; mark: number; dealPct: number; bar: string; text: string }[] = [];
  if (omi) rows.push({ key: 'omi', label: omi.source === 'ANNUNCI' ? 'Da annunci' : rent ? 'OMI locazione' : 'OMI', min: omi.minSqm, max: omi.maxSqm, mark: omi.estimateSqm, dealPct: omi.dealPct, bar: 'from-teal-200 to-teal-500', text: 'text-teal-700' });
  if (accordo) rows.push({ key: 'acc', label: 'Accordo', min: accordo.minSqm, max: accordo.maxSqm, mark: accordo.estimateSqm, dealPct: accordo.dealPct, bar: 'from-amber-200 to-amber-500', text: 'text-amber-700' });
  if (sold && sold.p75Sqm > sold.p25Sqm) rows.push({ key: 'sold', label: 'Venduti reali', min: sold.p25Sqm, max: sold.p75Sqm, mark: sold.medianSqm, dealPct: sold.dealPct, bar: 'from-amber-200 to-amber-500', text: 'text-amber-700' });
  if (asking && asking.p75Sqm > asking.p25Sqm)
    rows.push({ key: 'ask', label: rent ? 'Annunci attivi' : 'Annunci attivi', min: asking.p25Sqm * asking.ratio, max: asking.p75Sqm * asking.ratio, mark: asking.realSqm, dealPct: asking.dealPct, bar: 'from-sky-200 to-sky-500', text: 'text-sky-700' });
  if (!rows.length) return null;
  const off = offScale(valuation);
  return (
    <div className="mt-2 space-y-1 rounded-xl bg-slate-50 px-2.5 py-2">
      {off && (
        <span
          className="vh-keep inline-flex items-center rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-white"
          title="Prezzo al m² al limite alto o oltre il massimo di tutte le scale di valutazione"
        >
          Off scale{off.overPct > 0 ? ` +${off.overPct}%` : ''}
        </span>
      )}
      {rows.map((r) => {
        const span = r.max - r.min;
        const at = (x: number) => (span > 0 ? ((x - r.min) / span) * 100 : 50);
        const pAt = at(priceSqm);
        const below = priceSqm <= r.mark;
        return (
          <div key={r.key} className="grid grid-cols-[84px_minmax(0,1fr)_auto] items-center gap-2 text-[10px] tabular-nums sm:grid-cols-[96px_minmax(0,1fr)_150px]">
            <span className={`truncate font-bold ${r.text}`}>{r.label}</span>
            <div className={`relative h-1.5 rounded-full bg-gradient-to-r ${r.bar}`} title={`${f.sqm(r.min)} – ${f.sqm(r.max)}, stima ${f.sqm(r.mark)}`}>
              <span className="vh-keep absolute top-1/2 h-3 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-700 bg-white" style={{ left: `${Math.max(0, Math.min(100, at(r.mark)))}%` }} />
              <span
                className={`vh-keep absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ${below ? 'bg-emerald-500' : 'bg-orange-500'}`}
                style={{ left: `${Math.max(0, Math.min(100, pAt))}%` }}
                title={`Questo immobile: ${f.sqm(priceSqm)}`}
              />
            </div>
            <span className="text-right text-slate-500">
              <span className="hidden sm:inline">
                {f.sqm(r.min)}–{f.sqm(r.max).replace('€', '')}{' '}
              </span>
              <b className={r.dealPct > 0 ? 'text-orange-600' : 'text-emerald-600'}>
                {r.dealPct > 0 ? '+' : ''}
                {r.dealPct}%
              </b>
            </span>
          </div>
        );
      })}
    </div>
  );
}
