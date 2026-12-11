'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import type { Valuation } from '@/lib/valuation';
import { LIQUIDITY_LABEL, ROTATION_LABEL, type ZoneLiquidity } from '@/lib/liquidity-labels';
import PropertyTitle from '@/components/PropertyTitle';

/**
 * Scheda di valutazione stampabile (richiesta di Vito: "un esempio completo di valutazione").
 * Mostra, passo per passo, come vHouse arriva al giudizio su un immobile: quotazione OMI, scaletta delle
 * caratteristiche, prezzi reali degli atti, confronto con il prezzo richiesto, liquidità della zona e punteggio.
 * Tutto con regole fisse: nessuna perizia, nessuna intelligenza artificiale.
 */

interface Analysis {
  opportunityScore: number;
  zoneAvgAskingSqm: number;
  deviationPct: number;
  estimatedNegotiation: string | null;
  strengths: string[];
  risks: string[];
  scoringBreakdown: Record<string, number | boolean> | null;
  confidenceLevel: string;
}

interface Data {
  property: {
    id: string;
    title: string;
    price: number;
    surfaceSqm: number;
    pricePerSqm: number;
    comune: string | null;
    quartiere: string | null;
    address: string | null;
    omiZone: string | null;
    daysOnMarket: number;
    latestScore: number | null;
    aiAnalyses: Analysis[];
  };
  valuation: Valuation | null;
  liquidity: ZoneLiquidity | null;
  comparables: { id: string; title: string; price: number; surfaceSqm: number; pricePerSqm: number }[];
}

const eur = (n: number) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const sqm = (n: number) => `${n.toLocaleString('it-IT')} €/m²`;
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}%`;

function verdict(dealPct: number) {
  if (dealPct <= -15) return 'ottimo affare';
  if (dealPct <= -5) return 'buon prezzo';
  if (dealPct < 5) return 'in linea con il valore';
  return 'sopra il valore';
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid border-t border-slate-200 py-4">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs text-white">{n}</span>
        {title}
      </h2>
      <div className="mt-2 space-y-1.5 text-sm leading-relaxed text-slate-700">{children}</div>
    </section>
  );
}

const SCORE_PARTS: [string, string][] = [
  ['priceScore', 'Prezzo rispetto alla zona'],
  ['reductionScore', 'Ribassi di prezzo'],
  ['domScore', 'Giorni sul mercato'],
  ['featScore', 'Caratteristiche e stato'],
  ['zoneScore', 'Domanda della zona'],
];

export default function ValutazionePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Preparo la scheda…</div>}>
      <ValutazioneContent />
    </Suspense>
  );
}

function ValutazioneContent() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | null | undefined>(undefined);

  useEffect(() => {
    fetch(`/api/properties/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, [id]);

  if (data === undefined)
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Preparo la scheda…
      </div>
    );
  if (!data) return <div className="p-8 text-sm text-slate-500">Immobile non trovato.</div>;

  const { property: p, valuation: v, liquidity: l } = data;
  const a = p.aiAnalyses?.[0];
  const omi = v?.omi;
  const sold = v?.sold;
  let n = 0;

  return (
    <div className="mx-auto max-w-3xl bg-white p-6 text-slate-900 print:p-0">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link href={`/immobili/${p.id}`} className="flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" /> Torna alla scheda
        </Link>
        <button onClick={() => window.print()} className="flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white">
          <Printer className="h-4 w-4" /> Stampa o salva PDF
        </button>
      </div>

      <header className="pb-3">
        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">vHouse · scheda di valutazione</p>
        <h1 className="mt-1 text-xl font-bold"><PropertyTitle title={p.title} /></h1>
        <p className="text-sm text-slate-600">
          {[p.address, p.quartiere, p.comune].filter(Boolean).join(' · ')}
          {p.omiZone ? ` · zona OMI ${p.omiZone}` : ''}
        </p>
        <p className="mt-2 text-sm">
          Prezzo richiesto <strong>{eur(p.price)}</strong> per <strong>{p.surfaceSqm} m²</strong> = <strong>{sqm(p.pricePerSqm)}</strong>
          {p.daysOnMarket ? ` · in vendita da ${p.daysOnMarket} giorni` : ''}
        </p>
      </header>

      {!v && (
        <Step n={++n} title="Valutazione non disponibile">
          <p>La valutazione si fa solo per abitazioni in vendita con prezzo e superficie (non per affitti, box, negozi o terreni).</p>
        </Step>
      )}

      {omi && (
        <Step n={++n} title={omi.source === 'ANNUNCI' ? 'Forchetta di prezzo (dagli annunci: manca l’OMI)' : 'Quotazione ufficiale OMI della zona'}>
          <p>
            {omi.source === 'ANNUNCI'
              ? 'Per questa zona l’Agenzia delle Entrate non pubblica una quotazione: la forchetta è calcolata dai prezzi richiesti negli annunci (metà centrale), scontati come in media si sconta tra richiesta e atto.'
              : 'L’Agenzia delle Entrate pubblica ogni semestre una forchetta di prezzo al m² per ogni zona.'}
            {omi.zone && omi.source !== 'ANNUNCI' ? ` Qui vale la zona ${omi.zone.code}${omi.zone.name ? ` (${omi.zone.name})` : ''}, tipologia ${omi.zone.tipo}` : ''}
            {omi.semester ? `, semestre ${omi.semester}` : ''}.
          </p>
          <p>
            Forchetta: da <strong>{sqm(omi.minSqm)}</strong> a <strong>{sqm(omi.maxSqm)}</strong>, cioè per {p.surfaceSqm} m² da {eur(omi.min)} a {eur(omi.max)}.
          </p>
        </Step>
      )}

      {omi && (
        <Step n={++n} title="Scaletta delle caratteristiche">
          <p>Si parte dal minimo della forchetta e ogni caratteristica fa salire (o scendere) di qualche gradino verso il massimo.</p>
          {omi.factors.length ? (
            <table className="mt-1 w-full text-sm">
              <tbody>
                {omi.factors.map((f) => (
                  <tr key={f.label} className="border-b border-slate-100">
                    <td className="py-1">{f.label}</td>
                    <td className="py-1 text-right tabular-nums">{f.delta > 0 ? `+${f.delta}` : f.delta} punti</td>
                  </tr>
                ))}
                <tr>
                  <td className="py-1 font-semibold">Posizione nella forchetta</td>
                  <td className="py-1 text-right font-semibold tabular-nums">{omi.position} su 100</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p>Nessuna caratteristica nota: resta al minimo della forchetta.</p>
          )}
          <p>
            Calcolo: {sqm(omi.minSqm)} + ({sqm(omi.maxSqm)} − {sqm(omi.minSqm)}) × {omi.position}% = <strong>{sqm(omi.estimateSqm)}</strong>, × {p.surfaceSqm} m² ={' '}
            <strong>{eur(omi.estimate)}</strong>.
          </p>
          <p>
            Il prezzo richiesto è <strong>{signed(omi.dealPct)}</strong> rispetto a questo valore: <strong>{verdict(omi.dealPct)}</strong>.
          </p>
        </Step>
      )}

      {sold && (
        <Step n={++n} title="Prezzi reali degli atti di compravendita">
          <p>
            Sono i prezzi dichiarati negli atti ({sold.scope || 'zona'}, ultimi {sold.months} mesi): <strong>{sold.count}</strong> atti, prezzo mediano{' '}
            <strong>{sqm(sold.medianSqm)}</strong>. Non è una stima: è quanto si è pagato davvero.
          </p>
          <p>
            {sqm(sold.medianSqm)} × {p.surfaceSqm} m² = <strong>{eur(sold.estimate)}</strong>. Il prezzo richiesto è <strong>{signed(sold.dealPct)}</strong>:{' '}
            <strong>{verdict(sold.dealPct)}</strong>.
          </p>
        </Step>
      )}

      {v?.asking && (
        <Step n={++n} title="Quotazione da annunci">
          <p>
            Prezzo richiesto mediano negli annunci ({v.asking.scope}): <strong>{sqm(v.asking.medianSqm)}</strong> su {v.asking.count} annunci
            {v.asking.reliable ? '' : ' (pochi: dato indicativo)'}. Di solito si paga meno di quanto si chiede: in media il {Math.round((1 - v.asking.ratio) * 100)}% in meno,
            quindi <strong>{sqm(v.asking.realSqm)}</strong>.
          </p>
          <p>
            {sqm(v.asking.realSqm)} × {p.surfaceSqm} m² = <strong>{eur(v.asking.estimate)}</strong>. Il prezzo richiesto è <strong>{signed(v.asking.dealPct)}</strong>:{' '}
            <strong>{verdict(v.asking.dealPct)}</strong>.
            {omi?.source === 'ANNUNCI' ? ' In questa zona manca la quotazione OMI, quindi la forchetta dei passi precedenti viene da qui.' : ''}
          </p>
        </Step>
      )}

      {v?.notes.length ? (
        <Step n={++n} title="Cosa manca">
          <ul className="list-disc pl-5">
            {v.notes.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Step>
      ) : null}

      {l && (
        <Step n={++n} title="Liquidità della zona">
          <p>
            Compravendite dell’ultimo anno ÷ immobili in vendita oggi nella zona: {l.sold12m} ÷ {l.forSale}
            {l.indexPct !== null ? (
              <>
                {' '}= <strong>{l.indexPct}%</strong>
              </>
            ) : null}
            . Giudizio: <strong>{LIQUIDITY_LABEL[l.level]}</strong>.
          </p>
          {l.realisticPct !== null && <p>Annunci della zona con prezzo realistico (al massimo 10% sopra gli atti): {l.realisticPct}%.</p>}
          <p>{l.note}</p>
          {l.rotation && l.rotation.level !== 'DATI_INSUFFICIENTI' && (
            <p>
              Rotazione (dove si vende di più): <strong>{ROTATION_LABEL[l.rotation.level]}</strong>, {l.rotation.score} su 100
              {l.rotation.salesRank ? ` — ${l.rotation.salesRank}ª zona di Roma per numero di vendite su ${l.rotation.zonesRanked}` : ''}
              {l.rotation.medianDaysToExit != null ? `; gli annunci escono dal mercato in ${l.rotation.medianDaysToExit} giorni (mediana)` : ''}.
            </p>
          )}
        </Step>
      )}

      {a && (
        <Step n={++n} title="Punteggio di opportunità">
          <p>
            Prezzo al m² rispetto alla media degli annunci della zona ({sqm(a.zoneAvgAskingSqm)}): <strong>{signed(Math.round(a.deviationPct))}</strong>.
          </p>
          {a.scoringBreakdown && (
            <table className="mt-1 w-full text-sm">
              <tbody>
                {SCORE_PARTS.filter(([k]) => typeof a.scoringBreakdown?.[k] === 'number').map(([k, label]) => (
                  <tr key={k} className="border-b border-slate-100">
                    <td className="py-1">{label}</td>
                    <td className="py-1 text-right tabular-nums">{String(a.scoringBreakdown![k])} punti</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p>
            Punteggio finale <strong>{a.opportunityScore} su 100</strong> (affidabilità {a.confidenceLevel.toLowerCase()})
            {a.estimatedNegotiation ? `, margine di trattativa stimato ${a.estimatedNegotiation}` : ''}.
          </p>
          {a.strengths.length > 0 && <p>Punti di forza: {a.strengths.join('; ')}.</p>}
          {a.risks.length > 0 && <p>Rischi: {a.risks.join('; ')}.</p>}
        </Step>
      )}

      {data.comparables.length > 0 && (
        <Step n={++n} title="Immobili simili in vendita nella zona">
          <table className="w-full text-sm">
            <tbody>
              {data.comparables.map((c) => (
                <tr key={c.id} className="border-b border-slate-100">
                  <td className="py-1"><PropertyTitle title={c.title} /></td>
                  <td className="py-1 text-right tabular-nums">{c.surfaceSqm} m²</td>
                  <td className="py-1 text-right tabular-nums">{eur(c.price)}</td>
                  <td className="py-1 text-right tabular-nums">{sqm(c.pricePerSqm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Step>
      )}

      <p className="mt-4 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
        Calcolo con regole fisse su dati pubblici (OMI, atti caricati, annunci noti a vHouse). Non è una perizia né una valutazione ufficiale.
      </p>
    </div>
  );
}
