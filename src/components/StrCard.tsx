'use client';

import { useState } from 'react';
import { BedDouble, CheckCircle2, ChevronDown, Footprints, Info, MapPin, XCircle } from 'lucide-react';
import { POI_KIND, STR_VERDICT, type StrNearby, type StrPotential } from '@/lib/str-labels';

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

      {str.nearby && <Nearby n={str.nearby} bedrooms={str.bedrooms} />}

      {str.pois && str.pois.items.length > 0 && <Pois pois={str.pois} />}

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

const cam = (b: number) => `${b >= 3 ? '3+' : b} ${b === 1 ? 'camera' : 'camere'}`;
const dist = (m: number) => (m >= 1000 ? `${(m / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 })} km` : `${m} m`);

/** Tariffe attuali delle case intere su Airbnb intorno all'immobile. */
function Nearby({ n, bedrooms }: { n: StrNearby; bedrooms: number }) {
  const b = bedrooms >= 3 ? 3 : bedrooms;
  return (
    <div className="mt-3 rounded-xl border border-slate-200 p-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Tariffe attuali nei dintorni</p>
      <p className="mb-2 text-[11px] text-slate-500">
        {n.total} case intere su Airbnb entro {dist(n.radiusM)} {n.center === 'INDIRIZZO' ? 'dall’indirizzo' : 'dal centro della zona OMI (indirizzo non verificato)'}
        {n.snapshot ? `, prezzi a notte rilevati il ${new Date(n.snapshot).toLocaleDateString('it-IT')}` : ''} · {n.source}
      </p>
      {n.groups.length > 0 && (
        <table className="w-full text-xs tabular-nums">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wide text-slate-400">
              <th className="py-1 font-semibold">Camere</th>
              <th className="py-1 font-semibold">Case</th>
              <th className="py-1 font-semibold">A notte (media)</th>
              <th className="py-1 font-semibold">Metà tra</th>
              <th className="py-1 font-semibold">Notti l’anno</th>
            </tr>
          </thead>
          <tbody>
            {n.groups.map((g) => (
              <tr key={g.bedrooms} className={`border-t border-slate-100 ${g.bedrooms === b ? 'font-bold text-[#0B192C]' : 'text-slate-600'}`}>
                <td className="py-1">
                  {cam(g.bedrooms)}
                  {g.bedrooms === b ? ' ←' : ''}
                </td>
                <td className="py-1">{g.n}</td>
                <td className="py-1">{eur(g.price)}</td>
                <td className="py-1">
                  {eur(g.priceP25)} – {eur(g.priceP75)}
                </td>
                <td className="py-1">{g.nights}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {n.closest.length > 0 && (
        <>
          <p className="mb-1 mt-2 text-[11px] font-semibold text-slate-500">Le più vicine con {cam(b)}</p>
          <div className="flex flex-wrap gap-1.5">
            {n.closest.map((c, i) => (
              <span key={i} className="rounded-lg bg-slate-50 px-2 py-1 text-[11px] tabular-nums text-slate-700">
                <b className="text-[#0B192C]">{eur(c.price)}</b>/notte · {c.nights} notti · {dist(c.distM)}
              </span>
            ))}
          </div>
        </>
      )}
      <p className="mt-2 text-[10px] text-slate-400">La posizione degli annunci Airbnb è approssimata (fino a ~150 m); il prezzo è quello pubblicato alla data di rilevazione.</p>
    </div>
  );
}

/** Luoghi interessanti vicini: quello che cerca chi prenota. */
function Pois({ pois }: { pois: NonNullable<StrPotential['pois']> }) {
  return (
    <div className="mt-3 rounded-xl border border-slate-200 p-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Luoghi interessanti vicini</p>
      <p className="mb-2 text-[11px] text-slate-500">
        Distanze in linea d’aria {pois.center === 'INDIRIZZO' ? 'dall’indirizzo' : 'dal centro della zona (indirizzo non verificato)'}; a piedi con il percorso stradale stimato.
      </p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {pois.items.map((x) => (
          <li key={x.name} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" />
            <span className="min-w-0 flex-1 truncate">
              <b className="text-[#0B192C]">{x.name}</b> <span className="text-slate-400">· {POI_KIND[x.kind]}</span>
            </span>
            <span className="shrink-0 tabular-nums text-slate-600">
              {x.walkMin != null ? (
                <span className="inline-flex items-center gap-0.5">
                  <Footprints className="h-3 w-3" /> {x.walkMin} min
                </span>
              ) : (
                `${x.km.toLocaleString('it-IT')} km`
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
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
