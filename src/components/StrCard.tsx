'use client';

import { useState } from 'react';
import { BedDouble, CheckCircle2, ChevronDown, Info, XCircle } from 'lucide-react';
import { STR_VERDICT, type StrPotential } from '@/lib/str-labels';

const eur = (n: number | null | undefined) => (n == null ? '—' : `€${Math.round(n).toLocaleString('it-IT')}`);
const pct = (n: number | null) => (n == null ? '' : `${n >= 0 ? '+' : ''}${n}%`);

/** Scheda "B&B / affitto breve": conviene rispetto all'affitto lungo, e perché. */
export default function StrCard({ str }: { str: StrPotential; contractType?: string }) {
  const [open, setOpen] = useState(false);
  const v = STR_VERDICT[str.verdict];
  const nightsTyp = Math.round((str.occupancyTypicalPct / 100) * 365);
  const nightsGood = Math.round((str.occupancyPct / 100) * 365);
  return (
    <section id="b-and-b" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B192C]">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal-50 text-teal-700">
            <BedDouble className="h-3.5 w-3.5" />
          </span>
          B&amp;B e affitto breve (Airbnb, Booking)
        </h3>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${v.tone}`}>{v.label}</span>
      </div>

      {/* perché: il ragionamento passo passo, con i numeri */}
      <div className="rounded-xl border border-teal-100 bg-teal-50/40 p-3">
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-teal-800">Perché questo giudizio</p>
        <ol className="list-decimal space-y-1 pl-4 text-[13px] leading-snug text-slate-800 marker:font-bold marker:text-teal-700">
          {str.why.map((t) => (
            <li key={t} className={t.startsWith('Conclusione') ? 'font-semibold' : ''}>
              {t}
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Box label="A notte" value={eur(str.nightly)} sub={`${str.bedrooms >= 3 ? '3+' : str.bedrooms} ${str.bedrooms === 1 ? 'camera' : 'camere'} · ${str.basis === 'MERCATO' ? 'mediana zona' : 'stima'}`} />
        <Box label="Notti occupate l’anno" value={`${nightsTyp} – ${nightsGood}`} sub="anno normale – gestita bene" />
        <Box label="Netto l’anno" value={`${eur(str.netTypical)} – ${eur(str.netYear)}`} sub="anno normale – gestita bene" />
        <Box label="Affitto lungo" value={str.ltrYear ? `${eur(str.ltrYear)}` : 'n.d.'} sub={str.ltrMonthly ? `${eur(str.ltrMonthly)}/mese · 11 mesi` : 'mancano dati di zona'} />
      </div>

      {str.premiumPct !== null && (
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          <span className={`rounded-lg px-2 py-1 font-bold ${str.premiumPct >= 30 ? 'bg-emerald-50 text-emerald-700' : str.premiumPct >= 10 ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
            Gestita bene {pct(str.premiumPct)} sull’affitto lungo
          </span>
          {str.typicalPremiumPct !== null && (
            <span className={`rounded-lg px-2 py-1 font-semibold ${str.typicalPremiumPct >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
              Anno normale {pct(str.typicalPremiumPct)}
            </span>
          )}
        </div>
      )}

      {(str.pros.length > 0 || str.cons.length > 0) && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ul className="space-y-1">
            {str.pros.map((t) => (
              <li key={t} className="flex items-start gap-1.5 text-xs text-slate-700">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /> {t}
              </li>
            ))}
          </ul>
          <ul className="space-y-1">
            {str.cons.map((t) => (
              <li key={t} className="flex items-start gap-1.5 text-xs text-slate-700">
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" /> {t}
              </li>
            ))}
          </ul>
        </div>
      )}

      <button onClick={() => setOpen((o) => !o)} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline">
        <ChevronDown className={`h-3.5 w-3.5 transition ${open ? 'rotate-180' : ''}`} /> Da dove vengono i dati e cosa serve per partire
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
          <p>
            {str.basis === 'MERCATO' && str.market ? (
              <>
                Prezzi, notti occupate e incassi sono quelli reali delle case intere su Airbnb nella {str.market.scope}: {str.market.source}
                {str.market.snapshot ? `, estrazione del ${new Date(str.market.snapshot).toLocaleDateString('it-IT')}` : ''}, aggiornati in automatico quando esce un’estrazione nuova.
                “Anno normale” è la metà degli host; “gestita bene” è il 25% che incassa di più (prezzi curati, buone recensioni, calendario sempre aperto).
              </>
            ) : (
              <>
                Per questa zona non ci sono abbastanza case su Airbnb nei dati aperti: la stima viene dal richiamo turistico
                {str.nearest ? ` (${str.nearest.name} a ${str.nearest.km.toLocaleString('it-IT')} km)` : ''} e da prezzi tipici, quindi è meno precisa.
              </>
            )}{' '}
            Dal lordo si tolgono commissioni (~15%), pulizie e biancheria (~18%) e utenze (~€1.800 l’anno). L’affitto lungo conta 11 mesi l’anno
            {str.ltrSource ? ` ed è preso da: ${str.ltrSource}` : ''}.
          </p>
          <ul className="space-y-1">
            {str.notes.map((n) => (
              <li key={n} className="flex items-start gap-1.5">
                <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" /> {n}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Box({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="text-sm font-extrabold tabular-nums text-[#0B192C]">{value}</p>
      {sub && <p className="truncate text-[10px] text-slate-500">{sub}</p>}
    </div>
  );
}
