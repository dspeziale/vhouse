import { BadgePercent, Building2, Landmark, Megaphone } from 'lucide-react';
import type { RentReference } from '@/lib/rent-reference';

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;
const eur2 = (n: number) => `€${n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Status({ sqm, min, max }: { sqm: number | null; min: number; max: number }) {
  if (sqm == null) return null;
  if (sqm > max) {
    const over = Math.round((sqm / max - 1) * 100);
    return <span className="vh-keep rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-bold text-white">+{over}% sopra il massimo</span>;
  }
  if (sqm < min) return <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">sotto il minimo</span>;
  return <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">dentro la forchetta</span>;
}

/**
 * Canone di riferimento dell'immobile, nell'ordine d'importanza indicato da Vito:
 * 1. canone concordato (accordo territoriale di Roma, cedolare secca al 10%), 2. quotazione OMI di locazione, 3. annunci della zona.
 */
export default function RentReferenceCard({ rent, contractType }: { rent: RentReference; contractType: string }) {
  const s = rent.surfaceSqm;
  const rows: { key: string; icon: typeof Landmark; title: string; note: string; min: number; max: number; main?: boolean }[] = [];
  if (rent.concordato)
    rows.push({
      key: 'conc',
      icon: BadgePercent,
      title: 'Canone concordato · cedolare al 10%',
      note: `Accordo territoriale di Roma, zona ${rent.concordato.zone}${rent.concordato.adiacente ? ' (zona attigua: questa non ha valori propri)' : ''}${
        rent.concordato.maggiorazionePct ? `, con l’aumento del ${String(rent.concordato.maggiorazionePct).replace('.', ',')}% finché manca il nuovo accordo` : ''
      }`,
      min: rent.concordato.min,
      max: rent.concordato.max,
      main: true,
    });
  if (rent.omi) rows.push({ key: 'omi', icon: Landmark, title: 'Quotazione OMI di locazione', note: rent.omi.tipo || 'Abitazioni', min: rent.omi.min, max: rent.omi.max });
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Building2 className="h-4 w-4 text-indigo-600" />
        <h3 className="text-sm font-bold text-[#0B192C]">{contractType === 'AFFITTO' ? 'Il canone è giusto?' : 'Se lo affitti: canone di riferimento'}</h3>
        {rent.canoneSqm != null && (
          <span className="text-[11px] text-slate-500">
            richiesto {eur2(rent.canoneSqm)}/m² al mese su {s} m²
          </span>
        )}
      </div>
      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.key} className={`rounded-xl border p-3 ${r.main ? 'border-indigo-300 bg-indigo-50/60' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <r.icon className={`h-4 w-4 ${r.main ? 'text-indigo-600' : 'text-slate-500'}`} />
              <span className="text-xs font-bold text-[#0B192C]">{r.title}</span>
              {r.main && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">riferimento principale</span>}
              <span className="ml-auto">
                <Status sqm={rent.canoneSqm} min={r.min} max={r.max} />
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="text-base font-extrabold tabular-nums text-[#0B192C]">
                {eur(r.min * s)} – {eur(r.max * s)} <span className="text-xs font-semibold text-slate-500">al mese</span>
              </span>
              <span className="text-[11px] tabular-nums text-slate-500">
                {eur2(r.min)} – {eur2(r.max)}/m²
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">{r.note}</p>
          </li>
        ))}
        {rent.market && (
          <li className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Megaphone className="h-4 w-4 text-slate-500" />
              <span className="text-xs font-bold text-[#0B192C]">Canoni richiesti in zona</span>
              {rent.canoneSqm != null && (
                <span className="ml-auto text-[10px] font-bold text-slate-600">
                  {rent.canoneSqm <= rent.market.sqm ? 'in linea o sotto' : `+${Math.round((rent.canoneSqm / rent.market.sqm - 1) * 100)}% sulla media`}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
              <span className="text-base font-extrabold tabular-nums text-[#0B192C]">
                {eur(rent.market.sqm * s)} <span className="text-xs font-semibold text-slate-500">al mese di media</span>
              </span>
              <span className="text-[11px] tabular-nums text-slate-500">
                {eur2(rent.market.sqm)}/m² · {rent.market.n} annunci in affitto della zona
              </span>
            </div>
          </li>
        )}
      </ul>
      <p className="mt-2 text-[10px] text-slate-400">
        Importi calcolati sui m² dell’annuncio. Il concordato si calcola sulla superficie convenzionale (balconi al 25%, box al 50%, piccoli tagli aumentati): il valore esatto va
        verificato con la scheda dell’accordo.
      </p>
    </section>
  );
}
