'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager from '@/components/Pager';
import PropertyTitle from '@/components/PropertyTitle';
import { SELLER_TYPE_LABEL, type SellerType } from '@/lib/seller-type-labels';

interface Prop {
  id: string;
  title: string;
  price: number;
  surfaceSqm: number;
  rooms: number | null;
  quartiere: string | null;
  omiZone: string | null;
  advertiserType: string;
  advertiserName: string | null;
  image: string | null;
  publishedAt: string;
  daysOnMarket: number;
}
interface Group {
  mandate: 'PRIVATO' | 'ESCLUSIVA' | 'SEMI_ESCLUSIVA';
  alsoPrivate: boolean;
  agencies: string[];
  properties: Prop[];
  contractType: string;
  reasons: string[];
  declaredExclusive: boolean;
}
interface Data {
  key: string;
  counts: { PRIVATO: number; ESCLUSIVA: number; SEMI_ESCLUSIVA: number; alsoPrivate: number; twins: number; unreliable: number };
  contacts: Record<string, number>;
  total: number;
  page: number;
  pageSize: number;
  groups: Group[];
}

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;
const SEGMENTS = [
  ['SEMI_ESCLUSIVA', 'Competitor in semi-esclusiva', 'due o più agenzie pubblicano lo stesso immobile'],
  ['ESCLUSIVA', 'Competitor in esclusiva', 'lo pubblica una sola agenzia'],
  ['PRIVATO', 'Privati in pubblicità', 'lo pubblica solo il proprietario'],
] as const;
const CRM: SellerType[] = ['CONTATTO', 'CLIENTE', 'PRIVATO', 'COMPETITOR_ESCLUSIVA', 'COMPETITOR_SEMI'];

export default function VenditoriPage() {
  const [segment, setSegment] = useState<string>('SEMI_ESCLUSIVA');
  const [contract, setContract] = useState('VENDITA');
  const [zone, setZone] = useState('');
  const [alsoPrivate, setAlsoPrivate] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Data | null>(null);

  const key = `segment=${segment}&contract=${contract}&zone=${encodeURIComponent(zone.trim())}&alsoPrivate=${alsoPrivate ? 1 : 0}&page=${page}`;
  const loading = data?.key !== key;

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/venditori?${key}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setData({ ...d, key }))
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [key]);

  const c = data?.counts;
  return (
    <AppShell title="Venditori" subtitle="Chi vende: privati in pubblicità, competitor in esclusiva o semi-esclusiva, e i tuoi contatti e clienti">
      <div className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-[#0B192C]">I tuoi venditori (contatti del CRM)</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {CRM.map((t) => (
              <Link
                key={t}
                href={`/contatti?group=venditori&sellerType=${t}`}
                className="rounded-xl border border-slate-200 px-3 py-2 transition hover:border-violet-400 hover:bg-violet-50"
              >
                <div className="text-[11px] font-semibold text-slate-500">{SELLER_TYPE_LABEL[t]}</div>
                <div className="text-2xl font-extrabold tabular-nums text-violet-700">{data ? (data.contacts[t] || 0).toLocaleString('it-IT') : '…'}</div>
              </Link>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Cliente passato = trattativa venditori arrivata a &quot;Concluso&quot;. Privato o competitor = il suo immobile è oggi in pubblicità (da solo o con
            agenzie). Gli altri sono contatti passati. Il tipo si ricalcola da solo; nella scheda del contatto puoi sceglierlo a mano.
          </p>
        </section>

        <div className="grid gap-3 sm:grid-cols-3">
          {SEGMENTS.map(([v, l, hint]) => (
            <button
              key={v}
              onClick={() => {
                setSegment(v);
                setPage(1);
              }}
              className={`rounded-2xl border p-4 text-left shadow-sm transition ${segment === v ? 'border-teal-600 bg-teal-50' : 'border-slate-200 bg-white hover:border-teal-400'}`}
            >
              <div className="text-xs font-semibold text-slate-500">{l}</div>
              <div className="mt-1 text-3xl font-extrabold tabular-nums text-teal-700">{c ? c[v].toLocaleString('it-IT') : '…'}</div>
              <div className="mt-1 text-[11px] text-slate-400">
                {hint}
                {v === 'SEMI_ESCLUSIVA' && c ? ` · ${c.alsoPrivate.toLocaleString('it-IT')} anche dal proprietario` : ''}
              </div>
            </button>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-500 shadow-sm">
          <b className="text-slate-700">Come si riconosce lo stesso immobile.</b> Annunci già uniti dall&apos;app, oppure immobili con caratteristiche quasi identiche
          pubblicati da inserzionisti diversi: stessa zona OMI e contratto, stessi locali, superficie entro 3 m², prezzo entro l&apos;8%, stessa via o a meno di 400 m
          sulla mappa (e stesso piano, se indicato). Le foto non si confrontano automaticamente: sotto ogni gruppo trovi i motivi, aprili e controlla.
          {c && c.unreliable > 0 && (
            <>
              {' '}
              <b className="text-slate-700">Esclusi {c.unreliable.toLocaleString('it-IT')} immobili</b> che uniscono annunci di più di 6 agenzie: quasi sempre
              annunci diversi uniti per errore, da verificare.
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {[
              ['VENDITA', 'Vendita'],
              ['AFFITTO', 'Affitto'],
            ].map(([v, l]) => (
              <button
                key={v}
                onClick={() => {
                  setContract(v);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${contract === v ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={zone}
              onChange={(e) => {
                setZone(e.target.value);
                setPage(1);
              }}
              placeholder="Quartiere o zona OMI (es. Olgiata, E97)…"
              className="w-72 rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          {segment !== 'PRIVATO' && (
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={alsoPrivate}
                onChange={(e) => {
                  setAlsoPrivate(e.target.checked);
                  setPage(1);
                }}
              />
              solo se lo pubblica anche il proprietario
            </label>
          )}
          {loading && <Loader2 className="h-4 w-4 animate-spin text-teal-600" />}
          {data && <span className="text-xs text-slate-400">{data.total.toLocaleString('it-IT')} immobili</span>}
        </div>

        <div className={`space-y-2 transition-opacity ${loading && data ? 'opacity-60' : ''}`}>
          {data && data.groups.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Nessun immobile con questi filtri.</div>
          )}
          {data?.groups.map((g) => <GroupCard key={g.properties[0].id} g={g} />)}
        </div>
        {data && data.total > data.pageSize && (
          <Pager page={data.page} pages={Math.ceil(data.total / data.pageSize)} total={data.total} pageSize={data.pageSize} setPage={setPage} />
        )}
      </div>
    </AppShell>
  );
}

function GroupCard({ g }: { g: Group }) {
  const p = g.properties[0];
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        {g.mandate === 'SEMI_ESCLUSIVA' && (
          <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700">{g.agencies.length} agenzie</span>
        )}
        {g.mandate === 'ESCLUSIVA' && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700">1 agenzia</span>}
        {g.mandate === 'PRIVATO' && <span className="rounded-md bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-teal-700">privato</span>}
        {g.alsoPrivate && <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-700">anche il proprietario</span>}
        {g.declaredExclusive && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">&quot;in esclusiva&quot; nell&apos;annuncio</span>}
        <span className="text-xs text-slate-500">
          {[p.quartiere, p.omiZone].filter(Boolean).join(' · ')} · {p.surfaceSqm} m²{p.rooms ? ` · ${p.rooms} locali` : ''}
        </span>
      </div>
      {g.agencies.length > 0 && <div className="mt-1 text-xs font-semibold text-slate-700">{g.agencies.join(' · ')}</div>}
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {g.properties.slice(0, 6).map((x) => (
          <Link key={x.id} href={`/immobili/${x.id}`} className="flex gap-2 rounded-xl border border-slate-100 p-2 transition hover:border-teal-400">
            {x.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={x.image} alt="" className="h-14 w-20 flex-none rounded-lg object-cover" loading="lazy" referrerPolicy="no-referrer" />
            ) : (
              <div className="h-14 w-20 flex-none rounded-lg bg-slate-100" />
            )}
            <div className="min-w-0 text-xs">
              <div className="truncate font-semibold text-[#0B192C]">
                <PropertyTitle title={x.title} max={60} />
              </div>
              <div className="text-slate-600">
                {eur(x.price)}
                {g.contractType === 'AFFITTO' ? '/mese' : ''} · {x.surfaceSqm} m²
              </div>
              <div className="truncate text-slate-400">
                {x.advertiserType === 'PRIVATO' ? 'Privato' : x.advertiserName || 'Agenzia'} · da {x.daysOnMarket} gg
              </div>
            </div>
          </Link>
        ))}
      </div>
      {g.reasons.length > 0 && <div className="mt-2 text-[11px] text-slate-400">Stesso immobile? {g.reasons.join(' · ')}</div>}
    </article>
  );
}
