'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, Loader2, MinusCircle, Phone, Repeat, Search, Undo2, UserRound, XCircle } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager from '@/components/Pager';
import { Badge, KeyFactsInline, ZoneLine, eur as euro } from '@/components/PropertyFacts';
import { TYPE_LABEL } from '@/components/PropertyFilters';
import { exitLabel, type ExitOutcome, type ExitReason } from '@/lib/exit-labels';
import PropertyTitle from '@/components/PropertyTitle';
import { ValuationBars } from '@/components/ValuationStrip';
import type { Valuation } from '@/lib/valuation';
import { isMobilePhone, waHref } from '@/lib/phone-links';

interface Item {
  id: string;
  title: string;
  price: number;
  surfaceSqm: number;
  comune: string;
  quartiere: string | null;
  omiZone?: string | null;
  rooms?: number | null;
  pricePerSqm?: number | null;
  propertyType?: string;
  contractType: 'VENDITA' | 'AFFITTO';
  advertiserType: 'AGENZIA' | 'PRIVATO';
  advertiserName: string | null;
  advertiserPhone: string | null;
  portal: string | null;
  daysOnMarket: number;
  publishedAt: string;
  removedAt: string | null;
  relistCount: number;
  lastRelistedAt: string | null;
  status: string;
  images: string[];
  ownerContactId: string | null;
  soldAt: string | null;
  soldPrice: number | null;
  exitOutcome: ExitOutcome | null;
  exitScore: number | null;
  exitReasons: ExitReason[] | null;
  firstPrice: number;
  dropPct: number;
  valuation?: Valuation | null;
  /** probabile incarico scaduto: 90, 120 o 180 giorni */
  expiredMandate?: number | null;
}

type Tab = 'invenduti' | 'venduti' | 'incerti' | 'zone' | 'ripubblicati' | 'tutti';

interface ZoneRow {
  zone: string;
  name: string | null;
  venduti: number;
  certi: number;
  invenduti: number;
  incerti: number;
  sqmV: number | null;
  sqmI: number | null;
  daysV: number | null;
  daysI: number | null;
}

interface Data {
  tab: Tab;
  days: number;
  page: number;
  pageSize: number;
  total: number;
  counts: Record<'invenduti' | 'venduti' | 'vendutiCerti' | 'incerti' | 'tutti' | 'ripubblicati', number>;
  zones?: ZoneRow[];
  compare: { venduti: { sqm: number | null; days: number | null }; invenduti: { sqm: number | null; days: number | null } };
  items: Item[];
}

const TAB_LABEL: Record<Tab, string> = {
  invenduti: 'Non venduti',
  venduti: 'Venduti',
  incerti: 'Esito incerto',
  zone: 'Per zona',
  ripubblicati: 'Ripubblicati',
  tutti: 'Tutti i ritirati',
};

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: '2-digit' }) : '—');
const n = (x: number | null | undefined) => (x == null ? '—' : x.toLocaleString('it-IT'));

function Reasons({ reasons, outcome }: { reasons: ExitReason[]; outcome: ExitOutcome | null }) {
  const [open, setOpen] = useState(false);
  // in evidenza i motivi che spiegano l'esito: verso venduto per i venduti, verso invenduto per gli altri
  const lead = outcome === 'VENDUTO' || outcome === 'PROBABILE_VENDUTO' ? 1 : outcome === 'PROBABILE_INVENDUTO' ? -1 : 0;
  const sorted = [...reasons].sort((a, b) => Number(b.sign === lead) - Number(a.sign === lead));
  const shown = open ? sorted : sorted.slice(0, 2);
  return (
    <div className="mt-1.5">
      <ul className="space-y-0.5">
        {shown.map((r) => (
          <li key={r.text} className="flex items-start gap-1.5 text-[11px] leading-snug text-slate-600">
            {r.sign > 0 ? (
              <CheckCircle2 className="mt-px h-3 w-3 shrink-0 text-emerald-600" />
            ) : r.sign < 0 ? (
              <XCircle className="mt-px h-3 w-3 shrink-0 text-rose-500" />
            ) : (
              <MinusCircle className="mt-px h-3 w-3 shrink-0 text-slate-400" />
            )}
            {r.text}
          </li>
        ))}
      </ul>
      {reasons.length > 2 && (
        <button onClick={() => setOpen((o) => !o)} className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-semibold text-teal-700 hover:underline">
          <ChevronDown className={`h-3 w-3 transition ${open ? 'rotate-180' : ''}`} /> {open ? 'meno' : `tutti i motivi (${reasons.length})`}
        </button>
      )}
    </div>
  );
}

function Row({ p, relist }: { p: Item; relist?: boolean }) {
  const ex = p.exitOutcome ? exitLabel(p.exitOutcome, p.contractType) : null;
  return (
    <li className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      {/* foto solo se c'è: gli elenchi dei ritirati non ne hanno, niente riquadro vuoto */}
      {p.images[0] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.images[0]} alt="" className="h-20 w-28 shrink-0 rounded-xl object-cover" loading="lazy" />
      )}
      <div className="min-w-0 flex-1">
        <Link href={`/immobili/${p.id}`} className="line-clamp-1 text-sm font-semibold text-[#0B192C] hover:underline">
          <PropertyTitle title={p.title} />
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {ex && !relist && (
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${ex.tone}`}>
              {ex.label}
              {p.exitOutcome !== 'VENDUTO' && p.exitScore != null ? ` · ${p.exitScore}%` : ''}
            </span>
          )}
          {p.propertyType && <Badge>{TYPE_LABEL[p.propertyType] || p.propertyType}</Badge>}
          {p.contractType === 'AFFITTO' && <Badge tone="indigo">Locazione</Badge>}
          {p.advertiserType === 'PRIVATO' && <Badge tone="violet">Privato</Badge>}
          {p.expiredMandate && !relist && (
            <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800" title="Annuncio di agenzia sparito dopo circa questi giorni online e non ricomparso">
              Incarico scaduto? ~{p.expiredMandate} gg
            </span>
          )}
          {p.dropPct > 0 && <Badge tone="rose">−{p.dropPct}% da {euro(p.firstPrice)}</Badge>}
        </div>
        <ZoneLine quartiere={p.quartiere} comune={p.comune} omiZone={p.omiZone} className="mt-0.5" />
        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-extrabold tabular-nums text-[#0B192C]">
            {euro(p.price)}
            {p.contractType === 'AFFITTO' ? '/mese' : ''}
          </span>
          <KeyFactsInline surfaceSqm={p.surfaceSqm} price={p.price} pricePerSqm={p.pricePerSqm} rooms={p.rooms} contractType={p.contractType} />
          {p.soldPrice && <span className="text-xs font-bold text-emerald-700">venduto a {euro(p.soldPrice)}</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {relist ? (
            <span className="font-semibold text-amber-700">
              <Repeat className="mr-0.5 inline h-3 w-3" /> ripubblicato il {fmt(p.lastRelistedAt)}
              {p.relistCount > 1 ? ` (${p.relistCount} volte)` : ''}
            </span>
          ) : (
            <span>
              online dal {fmt(p.publishedAt)}, ritirato il {fmt(p.removedAt)} · <b className="text-slate-700">{p.daysOnMarket} giorni</b>
            </span>
          )}
          {p.portal && <span>{p.portal}</span>}
          <span className={p.advertiserType === 'PRIVATO' ? 'font-semibold text-emerald-700' : ''}>
            <UserRound className="mr-0.5 inline h-3 w-3" />
            {p.advertiserType === 'PRIVATO' ? 'Privato' : p.advertiserName || (p.advertiserPhone ? 'Agenzia' : 'inserzionista non indicato')}
          </span>
          {p.advertiserPhone && (
            <a href={`tel:${p.advertiserPhone}`} className="font-semibold text-teal-700 hover:underline">
              <Phone className="mr-0.5 inline h-3 w-3" />
              {p.advertiserPhone.replace(/^\+39/, '')}
            </a>
          )}
          {p.advertiserPhone && isMobilePhone(p.advertiserPhone) && (
            <a href={waHref(p.advertiserPhone)} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 hover:underline">
              WhatsApp
            </a>
          )}
          {p.ownerContactId && (
            <Link href={`/contatti/${p.ownerContactId}`} className="font-semibold text-teal-700 hover:underline">
              scheda contatto
            </Link>
          )}
        </div>
        {p.valuation && <ValuationBars valuation={p.valuation} />}
        {!relist && p.exitReasons && p.exitReasons.length > 0 && <Reasons reasons={p.exitReasons} outcome={p.exitOutcome} />}
      </div>
    </li>
  );
}

/** Venduti e non venduti per zona OMI: cosa vende davvero (prezzo al m², tempi) e dove ci sono più proprietari da prendere. */
function ZoneTable({ zones, open, rent }: { zones: ZoneRow[]; open: (zone: string) => void; rent?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-xs tabular-nums">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wide text-slate-500">
            <th className="px-3 py-2 font-semibold">Zona OMI</th>
            <th className="px-3 py-2 font-semibold text-rose-600">{rent ? 'Non affittati' : 'Non venduti'}</th>
            <th className="px-3 py-2 font-semibold text-emerald-700">{rent ? 'Affittati' : 'Venduti'}</th>
            <th className="px-3 py-2 font-semibold">Incerti</th>
            <th className="px-3 py-2 font-semibold">{rent ? '€/m² affittati' : '€/m² venduti'}</th>
            <th className="px-3 py-2 font-semibold">{rent ? '€/m² non affittati' : '€/m² non venduti'}</th>
            <th className="px-3 py-2 font-semibold">Giorni online ({rent ? 'affittati' : 'venduti'} / non)</th>
          </tr>
        </thead>
        <tbody>
          {zones.map((z) => {
            const over = z.sqmV && z.sqmI ? Math.round((z.sqmI / z.sqmV - 1) * 100) : null;
            return (
              <tr key={z.zone} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-2">
                  <button onClick={() => open(z.zone)} className="text-left font-semibold text-[#0B192C] hover:underline">
                    {z.zone}
                  </button>
                  {z.name && <span className="ml-1 text-slate-500">{z.name}</span>}
                </td>
                <td className="px-3 py-2 font-bold text-rose-600">{n(z.invenduti)}</td>
                <td className="px-3 py-2 font-bold text-emerald-700">
                  {n(z.venduti)}
                  {z.certi ? <span className="ml-1 font-normal text-slate-500">({z.certi} certi)</span> : null}
                </td>
                <td className="px-3 py-2 text-slate-500">{n(z.incerti)}</td>
                <td className="px-3 py-2">{z.sqmV ? euro(z.sqmV) : '—'}</td>
                <td className="px-3 py-2">
                  {z.sqmI ? euro(z.sqmI) : '—'}
                  {over != null && over > 0 && <span className="ml-1 text-rose-600">(+{over}%)</span>}
                </td>
                <td className="px-3 py-2">
                  {z.daysV ?? '—'} / {z.daysI ?? '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-3 py-2 text-[10px] text-slate-400">
        {rent ? 'Clic sulla zona per vedere i suoi non affittati. Il confronto €/m² mostra quanto chiedevano in più i proprietari che non hanno affittato.' : 'Clic sulla zona per vedere i suoi non venduti. Il confronto €/m² mostra quanto chiedevano in più i proprietari che non hanno venduto.'}
      </p>
    </div>
  );
}

export default function WithdrawnPage({ mode = 'ritirati' }: { mode?: 'ritirati' | 'ripubblicati' }) {
  const relistMode = mode === 'ripubblicati';
  const [data, setData] = useState<(Data & { key: string }) | null>(null);
  const [tab, setTabRaw] = useState<Tab>(relistMode ? 'ripubblicati' : 'invenduti');
  const [days, setDaysRaw] = useState(365);
  const [privati, setPrivatiRaw] = useState(false);
  const [scaduti, setScadutiRaw] = useState(false);
  const [contratto, setContrattoRaw] = useState('VENDITA');
  const [sort, setSortRaw] = useState('recenti');
  const [min, setMinRaw] = useState('');
  const [max, setMaxRaw] = useState('');
  const [q, setQ] = useState('');
  const [qLive, setQLive] = useState('');
  const [page, setPage] = useState(1);
  // ogni filtro cambiato riporta alla prima pagina
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const setTab = reset(setTabRaw);
  const setDays = reset(setDaysRaw);
  const setPrivati = reset(setPrivatiRaw);
  const setScaduti = reset(setScadutiRaw);
  const setContratto = reset(setContrattoRaw);
  const setSort = reset(setSortRaw);
  const setMin = reset(setMinRaw);
  const setMax = reset(setMaxRaw);

  const key = new URLSearchParams({
    tab,
    days: String(days),
    contratto,
    sort,
    page: String(page),
    ...(privati ? { privati: 'true' } : {}),
    ...(scaduti ? { scaduti: 'true' } : {}),
    ...(q ? { q } : {}),
    ...(min ? { min } : {}),
    ...(max ? { max } : {}),
  }).toString();
  const loading = data?.key !== key;

  useEffect(() => {
    let off = false;
    fetch(`/api/ritirati?${key}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Data | null) => {
        if (!off && d) setData({ ...d, key });
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [key]);
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qLive.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [qLive]);

  const c = data?.counts;
  const cmp = data?.compare;
  // parole della pagina secondo il contratto: per gli affitti "affittati" al posto di "venduti"
  const rent = contratto === 'AFFITTO';
  const W = rent
    ? { v: 'affittati', nv: 'non affittati', V: 'Affittati', NV: 'Non affittati', vendere: 'affittare', prezzo: 'canone' }
    : contratto === 'TUTTI'
      ? { v: 'venduti / affittati', nv: 'non venduti / non affittati', V: 'Venduti o affittati', NV: 'Non venduti o non affittati', vendere: 'vendere o affittare', prezzo: 'prezzo' }
      : { v: 'venduti', nv: 'non venduti', V: 'Venduti', NV: 'Non venduti', vendere: 'vendere', prezzo: 'prezzo' };
  const tabLabel = (t: Tab) => (t === 'venduti' ? W.V : t === 'invenduti' ? W.NV : TAB_LABEL[t]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <AppShell
      title={relistMode ? 'Ripubblicati' : rent ? 'Ritirati: affittati e non affittati' : 'Ritirati: venduti e non venduti'}
      subtitle={
        relistMode
          ? 'Annunci tolti e rimessi online (i “furbetti” che risalgono nelle liste)'
          : rent
            ? 'Chi non è riuscito ad affittare (facile da prendere) e cosa si è affittato, zona per zona'
            : 'Chi non è riuscito a vendere (facile da prendere) e cosa ha venduto, zona per zona'
      }
    >
      <div className="space-y-5">
        {relistMode && (
          <section className="vh-hero dark-island relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Repeat className="h-5 w-5 text-amber-300" /> {n(c?.ripubblicati)} immobili ripubblicati
            </h2>
            <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300">
              Un immobile <strong className="text-white">ripubblicato</strong> dopo un ritiro (stesso immobile con un nuovo codice o su un altro portale) è spesso un trucco per
              tornare in cima alle liste, e comunque un proprietario che non ha ancora venduto. Ricevi un avviso con la notifica “Annunci ripubblicati”.
            </p>
          </section>
        )}
        <section hidden={relistMode} className="vh-hero dark-island relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg sm:p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-rose-500/20 blur-3xl" />
          <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                <Undo2 className="h-5 w-5 text-rose-300" /> Perché servono
              </h2>
              {rent ? (
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300">
                Un immobile <strong className="text-white">ritirato e non affittato</strong> è un proprietario che non ha trovato l’inquilino: con un canone giusto e
                inquilini verificati ti affida la gestione. Gli <strong className="text-white">affittati</strong> mostrano il canone e i tempi giusti della zona.
                Affittato è <strong className="text-white">certo</strong> se sull’annuncio c’era la scritta “affittato”; altrimenti è una stima dai segnali: canone al m²
                contro gli affitti della zona, giorni online (un affitto giusto si chiude in poche settimane), ribassi, trattative.
              </p>
              ) : (
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300">
                Un immobile <strong className="text-white">ritirato e non venduto</strong> è un proprietario che non ci è riuscito: con un prezzo giusto e un
                approccio professionale ti affida l’incarico. I <strong className="text-white">venduti</strong> mostrano cosa funziona nella zona (prezzo, tempi),
                da usare come argomento con lui. Venduto è <strong className="text-white">certo</strong> se c’è l’atto di vendita o la scritta “venduto”; altrimenti è
                una stima dai segnali: prezzo al m² contro le vendite reali della zona, giorni online, ribassi, trattative, liquidità della zona.
              </p>
              )}
              {cmp && cmp.venduti.sqm && cmp.invenduti.sqm && (
                <p className="mt-2 max-w-3xl rounded-xl bg-white/5 px-3 py-2 text-[12px] text-slate-300">
                  Con questi filtri {rent ? 'gli affittati' : contratto === 'TUTTI' ? 'i venduti o affittati' : 'i venduti'} chiedevano in media <b className="text-emerald-300">{euro(cmp.venduti.sqm)}/m²</b> e sono rimasti online{' '}
                  <b className="text-emerald-300">{n(cmp.venduti.days)} giorni</b>; i {W.nv} <b className="text-rose-300">{euro(cmp.invenduti.sqm)}/m²</b> per{' '}
                  <b className="text-rose-300">{n(cmp.invenduti.days)} giorni</b>.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-2xl bg-rose-500/15 px-4 py-3">
                <div className="text-2xl font-bold text-white">{n(c?.invenduti)}</div>
                <div className="text-[11px] text-rose-200">{W.nv}</div>
              </div>
              <div className="rounded-2xl bg-emerald-500/15 px-4 py-3">
                <div className="text-2xl font-bold text-white">{n(c?.venduti)}</div>
                <div className="text-[11px] text-emerald-200">
                  {W.v} ({n(c?.vendutiCerti)} certi)
                </div>
              </div>
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{n(c?.incerti)}</div>
                <div className="text-[11px] text-slate-400">incerti</div>
              </div>
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{n(c?.ripubblicati)}</div>
                <div className="text-[11px] text-slate-400">ripubblicati</div>
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* vendita o affitto: cambia tutta la pagina */}
            <div className="mr-2 inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold" role="tablist" aria-label="Contratto">
              {(
                [
                  ['VENDITA', 'Vendita'],
                  ['AFFITTO', 'Locazione'],
                  ['TUTTI', 'Entrambi'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  role="tab"
                  aria-selected={contratto === v}
                  onClick={() => setContratto(v)}
                  className={`rounded-lg px-3.5 py-1.5 transition active:scale-95 ${
                    contratto === v ? (v === 'AFFITTO' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white text-teal-700 shadow-sm') : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {!relistMode && (['invenduti', 'venduti', 'incerti', 'zone', 'tutti'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${tab === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
              >
                {tabLabel(t)}
                {c && t !== 'zone' ? ` (${n(c[t])})` : ''}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-xl border border-slate-200 px-2 py-1 text-xs">
              {[30, 90, 180, 365, 730].map((d) => (
                <option key={d} value={d}>
                  ritirati negli ultimi {d >= 365 ? `${d / 365 === 1 ? '12 mesi' : '2 anni'}` : `${d} giorni`}
                </option>
              ))}
            </select>
            {tab !== 'ripubblicati' && tab !== 'zone' && (
              <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-xl border border-slate-200 px-2 py-1 text-xs">
                <option value="recenti">ritirati più di recente</option>
                <option value="esito">{tab === 'venduti' ? 'più sicuri prima' : rent ? 'più sicuramente non affittati prima' : 'più sicuramente invenduti prima'}</option>
                <option value="giorni">più giorni online</option>
                <option value="prezzo">prezzo crescente</option>
              </select>
            )}
            <input value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} placeholder="prezzo da" className="w-24 rounded-xl border border-slate-200 px-2 py-1 text-xs" />
            <input value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} placeholder="prezzo a" className="w-24 rounded-xl border border-slate-200 px-2 py-1 text-xs" />
            <label className="flex items-center gap-1 text-xs text-slate-600">
              <input type="checkbox" checked={privati} onChange={(e) => setPrivati(e.target.checked && !scaduti)} /> solo privati
            </label>
            <label
              className="flex items-center gap-1 text-xs text-slate-600"
              title="Annunci di agenzia spariti, e non ricomparsi, dopo circa 90, 120 o 180 giorni online (fino a 20 giorni in più): probabile incarico scaduto"
            >
              <input
                type="checkbox"
                checked={scaduti}
                onChange={(e) => {
                  setScaduti(e.target.checked);
                  if (e.target.checked) setPrivati(false);
                }}
              />{' '}
              solo incarichi scaduti
            </label>
            <div className="ml-auto flex items-center gap-1 rounded-xl border border-slate-200 px-2 py-1">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input value={qLive} onChange={(e) => setQLive(e.target.value)} placeholder="Zona, comune, zona OMI, titolo" className="w-52 text-xs outline-none" />
            </div>
          </div>
        </section>

        {loading && !data ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Caricamento…
          </div>
        ) : tab === 'zone' ? (
          data?.zones?.length ? (
            <div className={loading ? 'opacity-60' : ''}>
              <ZoneTable
                rent={rent}
                zones={data.zones}
                open={(zone) => {
                  setQLive(zone);
                  setQ(zone);
                  setTab('invenduti');
                }}
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Nessuna zona con questi filtri.</div>
          )
        ) : !data?.items.length ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Nessun immobile con questi filtri.</div>
        ) : (
          <>
            <ul className={`grid gap-3 xl:grid-cols-2 ${loading ? 'opacity-60' : ''}`}>
              {data.items.map((p) => (
                <Row key={p.id} p={p} relist={tab === 'ripubblicati'} />
              ))}
            </ul>
            <Pager page={page} pages={pages} total={data.total} pageSize={data.pageSize} setPage={setPage} />
          </>
        )}
      </div>
    </AppShell>
  );
}
