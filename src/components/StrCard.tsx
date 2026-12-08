'use client';

import { useState } from 'react';
import { BedDouble, CheckCircle2, ChevronDown, Info, XCircle } from 'lucide-react';
import { STR_VERDICT, type StrPotential } from '@/lib/str-labels';

const eur = (n: number | null | undefined) => (n == null ? '—' : `€${Math.round(n).toLocaleString('it-IT')}`);

/** Scheda "B&B / affitto breve": conviene rispetto all'affitto lungo? */
export default function StrCard({ str, contractType }: { str: StrPotential; contractType?: string }) {
  const [open, setOpen] = useState(false);
  const v = STR_VERDICT[str.verdict];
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

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Box label="A notte (stima)" value={eur(str.nightly)} sub={`${str.bedrooms} ${str.bedrooms === 1 ? 'camera' : 'camere'}`} />
        <Box label="Occupazione" value={`${str.occupancyPct}%`} sub={`zona ${str.tier}: ${str.tierLabel}`} />
        <Box label="Netto affitto breve" value={`${eur(str.netYear)}/anno`} sub={`lordo ${eur(str.grossYear)}`} />
        <Box
          label="Affitto lungo"
          value={str.ltrYear ? `${eur(str.ltrYear)}/anno` : 'n.d.'}
          sub={str.ltrMonthly ? `${eur(str.ltrMonthly)}/mese` : 'mancano dati di zona'}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {str.premiumPct !== null && (
          <span className={`rounded-lg px-2 py-1 font-bold ${str.premiumPct >= 30 ? 'bg-emerald-50 text-emerald-700' : str.premiumPct >= 10 ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
            Affitto breve {str.premiumPct >= 0 ? '+' : ''}
            {str.premiumPct}% rispetto all’affitto lungo
          </span>
        )}
        {contractType === 'VENDITA' && str.yieldStrPct !== null && (
          <span className="rounded-lg bg-slate-100 px-2 py-1 font-semibold text-slate-700">
            Rendimento sul prezzo: {str.yieldStrPct.toLocaleString('it-IT')}% breve{str.yieldLtrPct !== null ? ` · ${str.yieldLtrPct.toLocaleString('it-IT')}% lungo` : ''}
          </span>
        )}
      </div>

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

      <button onClick={() => setOpen((o) => !o)} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline">
        <ChevronDown className={`h-3.5 w-3.5 transition ${open ? 'rotate-180' : ''}`} /> Come è calcolato e cosa serve
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
          <p>
            Stima a regole, senza i dati di Airbnb o Booking, che non si possono leggere in automatico. Il prezzo a notte e l’occupazione dipendono dal richiamo turistico della zona
            {str.nearest ? ` (${str.nearest.name} a ${str.nearest.km.toLocaleString('it-IT')} km)` : ''}, dalle camere da letto e dalle dotazioni. Dal lordo si tolgono commissioni (~15%),
            pulizie e biancheria (~18%) e utenze (~€1.800/anno). L’affitto lungo conta 11 mesi l’anno
            {str.ltrSource ? ` ed è preso da: ${str.ltrSource}` : ''}. Prima di decidere, confronta con annunci simili su Airbnb nella stessa via.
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
