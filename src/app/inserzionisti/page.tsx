'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Ban, ChevronDown, Loader2, Phone, Search, ShieldCheck, Undo2, UserRoundSearch } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager from '@/components/Pager';
import PropertyTitle from '@/components/PropertyTitle';

interface Row {
  key: string;
  name: string;
  phone: string | null;
  total: number;
  cheap: number;
  under10: number;
  cheapPct: number;
  medianDeviation: number | null;
  medianDays: number | null;
  zones: number;
  topZones: string[];
  names: string[];
  status: 'ESCLUSO' | 'AFFIDABILE' | null;
}
interface Listing {
  id: string;
  title: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number;
  quartiere: string | null;
  comune: string;
  omiZone: string | null;
  zoneDeviationPct: number | null;
  zoneAvgSqm: number | null;
  daysOnMarket: number;
  image: string | null;
  cheap: boolean;
}
interface Data {
  key: string;
  items: Row[];
  total: number;
  page: number;
  pageSize: number;
  summary: { advertisers: number; suspicious: number; suspiciousListings: number; excluded: number; excludedListings: number; trusted: number };
}

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;
const TABS = [
  ['sospetti', 'Sospetti'],
  ['tutti', 'Tutti'],
  ['esclusi', 'Esclusi'],
  ['affidabili', 'Affidabili'],
] as const;

export default function InserzionistiPage() {
  const [tipo, setTipo] = useState<string>('sospetti');
  const [q, setQ] = useState('');
  const [min, setMin] = useState('4');
  const [sort, setSort] = useState('sospetto');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const key = `tipo=${tipo}&q=${encodeURIComponent(q.trim())}&min=${min}&sort=${sort}&page=${page}&t=${tick}`;
  const loading = data?.key !== key;

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/inserzionisti?${key}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setData({ ...d, key }))
        .catch(() => undefined);
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [key]);

  async function mark(row: Row, status: 'ESCLUSO' | 'AFFIDABILE' | null) {
    await fetch('/api/inserzionisti', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: row.key, status }) });
    setTick((x) => x + 1);
  }

  const s = data?.summary;
  return (
    <AppShell title="Inserzionisti" subtitle="Agenzie con tanti annunci molto sotto il mercato: guardali ed escludi chi pubblica prezzi civetta">
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi label="Inserzionisti con 4+ annunci" value={s?.advertisers} hint="agenzie e professionisti, annunci in vendita attivi" />
          <Kpi
            label="Sospetti"
            value={s?.suspicious}
            hint={s ? `almeno il 40% degli annunci molto sotto la zona · ${s.suspiciousListings.toLocaleString('it-IT')} annunci` : ''}
            tone="amber"
          />
          <Kpi label="Esclusi" value={s?.excluded} hint={s ? `${s.excludedListings.toLocaleString('it-IT')} annunci nascosti da ricerche, mappa e affari` : ''} tone="rose" />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-500 shadow-sm">
          <b className="text-slate-700">Come leggerlo.</b> &quot;Molto sotto&quot; = €/mq almeno il 25% sotto la media della zona. Chi vende davvero sotto
          mercato ne ha uno o due, non decine: quando un&apos;agenzia ha metà degli annunci così, spesso sono prezzi civetta per far chiamare.
          <b className="text-slate-700"> Escludi</b> toglie i suoi annunci (anche quelli che arriveranno, riconosciuti da telefono e nome) da ricerca, mappa,
          affari e alert; si può riammettere in qualsiasi momento.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {TABS.map(([v, l]) => (
              <button
                key={v}
                onClick={() => {
                  setTipo(v);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${tipo === v ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Nome o telefono…"
              className="w-56 rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          <select
            value={min}
            onChange={(e) => {
              setMin(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            {['4', '10', '20', '50'].map((v) => (
              <option key={v} value={v}>
                almeno {v} annunci
              </option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
            <option value="sospetto">% molto sotto mercato</option>
            <option value="sotto">n° molto sotto mercato</option>
            <option value="annunci">n° annunci</option>
          </select>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-teal-600" />}
        </div>

        <div className={`space-y-2 transition-opacity ${loading && data ? 'opacity-60' : ''}`}>
          {data && data.items.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Nessun inserzionista con questi filtri.</div>
          )}
          {data?.items.map((r) => (
            <AdvertiserCard key={r.key} row={r} open={open === r.key} onToggle={() => setOpen(open === r.key ? null : r.key)} onMark={(st) => mark(r, st)} />
          ))}
        </div>
        {data && data.total > data.pageSize && (
          <Pager page={data.page} pages={Math.ceil(data.total / data.pageSize)} total={data.total} pageSize={data.pageSize} setPage={setPage} />
        )}
      </div>
    </AppShell>
  );
}

function Kpi({ label, value, hint, tone = 'teal' }: { label: string; value?: number; hint: string; tone?: 'teal' | 'amber' | 'rose' }) {
  const c = { teal: 'text-teal-600', amber: 'text-amber-600', rose: 'text-rose-600' }[tone];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className={`mt-1 text-3xl font-extrabold tabular-nums ${c}`}>{value == null ? '…' : value.toLocaleString('it-IT')}</div>
      <div className="mt-1 text-[11px] text-slate-400">{hint}</div>
    </div>
  );
}

function AdvertiserCard({ row, open, onToggle, onMark }: { row: Row; open: boolean; onToggle: () => void; onMark: (s: 'ESCLUSO' | 'AFFIDABILE' | null) => void }) {
  const [items, setItems] = useState<Listing[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open || items) return;
    fetch(`/api/inserzionisti?key=${encodeURIComponent(row.key)}`)
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items || []))
      .catch(() => setItems([]));
  }, [open, items, row.key]);

  const bar = Math.min(100, row.cheapPct);
  const tone = row.cheapPct >= 60 ? 'bg-rose-500' : row.cheapPct >= 40 ? 'bg-amber-500' : 'bg-teal-500';
  const act = async (s: 'ESCLUSO' | 'AFFIDABILE' | null) => {
    setBusy(true);
    await onMark(s);
    setBusy(false);
  };

  return (
    <div className={`rounded-2xl border bg-white shadow-sm ${row.status === 'ESCLUSO' ? 'border-rose-300' : row.status === 'AFFIDABILE' ? 'border-emerald-300' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-center gap-4 p-4">
        <button onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500">
            <UserRoundSearch className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-extrabold text-[#0B192C]">{row.name}</span>
              {row.status === 'ESCLUSO' && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">ESCLUSO</span>}
              {row.status === 'AFFIDABILE' && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">AFFIDABILE</span>}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11px] text-slate-500">
              {row.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3 w-3" /> {row.phone}
                </span>
              )}
              {row.topZones.length > 0 && <span>{row.topZones.join(' · ')}{row.zones > 3 ? ` +${row.zones - 3} zone` : ''}</span>}
              {row.names.length > 1 && <span title={row.names.join(', ')}>anche come: {row.names.slice(1, 3).join(', ')}</span>}
            </span>
          </span>
        </button>

        <div className="flex items-center gap-5 text-center">
          <Stat label="annunci" value={row.total.toLocaleString('it-IT')} />
          <div className="w-36">
            <div className="flex items-baseline justify-between text-[11px]">
              <span className="font-bold text-[#0B192C]">
                {row.cheap} molto sotto
              </span>
              <span className="font-bold tabular-nums text-slate-600">{row.cheapPct}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${tone}`} style={{ width: `${bar}%` }} />
            </div>
          </div>
          <Stat label="scost. mediano" value={row.medianDeviation != null ? `${row.medianDeviation > 0 ? '+' : ''}${Math.round(row.medianDeviation)}%` : '–'} />
          <Stat label="giorni online" value={row.medianDays != null ? String(Math.round(row.medianDays)) : '–'} />
        </div>

        <div className="flex items-center gap-1.5">
          {row.status === 'ESCLUSO' || row.status === 'AFFIDABILE' ? (
            <button disabled={busy} onClick={() => act(null)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
              <Undo2 className="h-3.5 w-3.5" /> {row.status === 'ESCLUSO' ? 'Riammetti' : 'Togli segno'}
            </button>
          ) : (
            <>
              <button disabled={busy} onClick={() => act('ESCLUSO')} className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50" title="Nascondi i suoi annunci da ricerca, mappa, affari e alert">
                <Ban className="h-3.5 w-3.5" /> Escludi
              </button>
              <button disabled={busy} onClick={() => act('AFFIDABILE')} className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50" title="L'hai verificato: i prezzi sono veri">
                <ShieldCheck className="h-3.5 w-3.5" /> Affidabile
              </button>
            </>
          )}
          <button onClick={onToggle} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100" title="Vedi gli annunci">
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-slate-100 p-3">
          {!items && <Loader2 className="mx-auto h-5 w-5 animate-spin text-teal-600" />}
          {items && items.length === 0 && <p className="p-3 text-center text-xs text-slate-500">Nessun annuncio attivo.</p>}
          {items && items.length > 0 && (
            <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {items.map((p) => (
                <li key={p.id}>
                  <Link href={`/immobili/${p.id}`} className={`flex gap-3 rounded-xl border p-2 transition hover:border-teal-400 ${p.cheap ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200'}`}>
                    {p.image && (
                      // eslint-disable-next-line @next/next/no-img-element -- immagini esterne dei portali
                      <img src={p.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-16 w-20 shrink-0 rounded-lg object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
                    )}
                    <div className="min-w-0 text-xs">
                      <div className="truncate font-bold text-[#0B192C]"><PropertyTitle title={p.title} /></div>
                      <div className="truncate text-slate-500">
                        {p.quartiere || p.comune}
                        {p.omiZone ? ` · ${p.omiZone}` : ''} · {p.daysOnMarket} gg
                      </div>
                      <div className="mt-0.5 tabular-nums text-slate-700">
                        <b>{eur(p.price)}</b> · {p.surfaceSqm} mq · {eur(p.pricePerSqm)}/mq
                      </div>
                      {p.zoneDeviationPct != null && (
                        <div className={`font-bold tabular-nums ${p.zoneDeviationPct <= -25 ? 'text-amber-700' : p.zoneDeviationPct < 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {p.zoneDeviationPct > 0 ? '+' : ''}
                          {Math.round(p.zoneDeviationPct)}% vs zona{p.zoneAvgSqm ? ` (${eur(p.zoneAvgSqm)}/mq)` : ''}
                        </div>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-sm font-extrabold tabular-nums text-[#0B192C]">{value}</div>
      <div className="text-[10px] text-slate-400">{label}</div>
    </div>
  );
}
