'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Loader2, Phone, Repeat, Search, UserRound, Undo2 } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';
import { Badge, KeyFactsInline, ZoneLine, eur as euro } from '@/components/PropertyFacts';
import { TYPE_LABEL } from '@/components/PropertyFilters';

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
  daysOnMarket: number;
  removedAt: string | null;
  relistCount: number;
  lastRelistedAt: string | null;
  status: string;
  images: string[];
  ownerContactId: string | null;
  firstPrice: number;
  dropPct: number;
}

interface Data {
  removed: Item[];
  relisted: Item[];
  removedCount: number;
  days: number;
}

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: 'short' }) : '—');

function Row({ p, relist }: { p: Item; relist?: boolean }) {
  return (
    <li className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      {p.images[0] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.images[0]} alt="" className="h-20 w-28 shrink-0 rounded-xl object-cover" loading="lazy" />
      ) : (
        <div className="h-20 w-28 shrink-0 rounded-xl bg-slate-100" />
      )}
      <div className="min-w-0 flex-1">
        <Link href={`/immobili/${p.id}`} className="line-clamp-1 text-sm font-semibold text-[#0B192C] hover:underline">
          {p.title}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {p.propertyType && <Badge>{TYPE_LABEL[p.propertyType] || p.propertyType}</Badge>}
          {p.contractType === 'AFFITTO' && <Badge tone="indigo">Affitto</Badge>}
          {p.advertiserType === 'PRIVATO' && <Badge tone="violet">Privato</Badge>}
          {p.dropPct > 0 && <Badge tone="rose">−{p.dropPct}% da {euro(p.firstPrice)}</Badge>}
        </div>
        <ZoneLine quartiere={p.quartiere} comune={p.comune} omiZone={p.omiZone} className="mt-0.5" />
        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-extrabold tabular-nums text-[#0B192C]">
            {euro(p.price)}
            {p.contractType === 'AFFITTO' ? '/mese' : ''}
          </span>
          <KeyFactsInline surfaceSqm={p.surfaceSqm} price={p.price} pricePerSqm={p.pricePerSqm} rooms={p.rooms} contractType={p.contractType} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {relist ? (
            <span className="font-semibold text-amber-700">
              <Repeat className="mr-0.5 inline h-3 w-3" /> ripubblicato il {fmt(p.lastRelistedAt)}
              {p.relistCount > 1 ? ` (${p.relistCount} volte)` : ''}
            </span>
          ) : (
            <span>
              ritirato il {fmt(p.removedAt)} dopo {p.daysOnMarket} giorni online
            </span>
          )}
          <span className={p.advertiserType === 'PRIVATO' ? 'font-semibold text-emerald-700' : ''}>
            <UserRound className="mr-0.5 inline h-3 w-3" />
            {p.advertiserType === 'PRIVATO' ? 'Privato' : p.advertiserName || 'Agenzia'}
          </span>
          {p.advertiserPhone && (
            <a href={`tel:${p.advertiserPhone}`} className="font-semibold text-violet-700 hover:underline">
              <Phone className="mr-0.5 inline h-3 w-3" />
              {p.advertiserPhone.replace(/^\+39/, '')}
            </a>
          )}
          {p.ownerContactId && (
            <Link href={`/contatti/${p.ownerContactId}`} className="font-semibold text-violet-700 hover:underline">
              scheda contatto
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}

export default function RitiratiPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(90);
  const [privati, setPrivati] = useState(false);
  const [contratto, setContratto] = useState('');
  const [q, setQ] = useState('');
  const [qLive, setQLive] = useState('');
  const [tab, setTab] = useState<'ritirati' | 'ripubblicati'>('ritirati');

  const load = useCallback(async () => {
    setLoading(true);
    const p = new URLSearchParams({ days: String(days), ...(privati ? { privati: 'true' } : {}), ...(contratto ? { contratto } : {}), ...(q ? { q } : {}) });
    const r = await fetch(`/api/ritirati?${p}`);
    if (r.ok) setData(await r.json());
    setLoading(false);
  }, [days, privati, contratto, q]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const t = setTimeout(() => setQ(qLive.trim()), 400);
    return () => clearTimeout(t);
  }, [qLive]);

  const list = tab === 'ritirati' ? data?.removed : data?.relisted;
  // una paginazione per ciascuna lista: cambiando scheda si ritrova la pagina lasciata
  const pgRemoved = usePaged(data?.removed);
  const pgRelisted = usePaged(data?.relisted);
  const pg = tab === 'ritirati' ? pgRemoved : pgRelisted;

  return (
    <AppShell title="Ritirati e ripubblicati" subtitle="Proprietari che non hanno venduto e annunci rimessi online per risalire nelle liste">
      <div className="space-y-5">
        <section className="relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg sm:p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-violet-500/25 blur-3xl" />
          <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                <Undo2 className="h-5 w-5 text-violet-300" /> Perché servono
              </h2>
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300">
                Un immobile <strong className="text-white">ritirato</strong> è quasi sempre un proprietario che non è riuscito a vendere: con un approccio professionale
                può affidarti l’incarico. Un immobile <strong className="text-white">ripubblicato</strong> dopo pochi giorni è spesso un trucco per tornare in cima alle liste:
                ricevi un avviso (notifica “Annunci ripubblicati”).
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{data?.removedCount ?? '—'}</div>
                <div className="text-[11px] text-slate-400">ritirati in {days} giorni</div>
              </div>
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{data?.relisted.length ?? '—'}</div>
                <div className="text-[11px] text-slate-400">ripubblicati</div>
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          {(['ritirati', 'ripubblicati'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${tab === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {t === 'ritirati' ? 'Ritirati' : 'Ripubblicati'}
            </button>
          ))}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-xl border border-slate-200 px-2 py-1 text-xs">
            {[7, 30, 90, 180, 365].map((d) => (
              <option key={d} value={d}>
                ultimi {d} giorni
              </option>
            ))}
          </select>
          <select value={contratto} onChange={(e) => setContratto(e.target.value)} className="rounded-xl border border-slate-200 px-2 py-1 text-xs">
            <option value="">vendita e affitto</option>
            <option value="VENDITA">solo vendita</option>
            <option value="AFFITTO">solo affitto</option>
          </select>
          <label className="flex items-center gap-1 text-xs text-slate-600">
            <input type="checkbox" checked={privati} onChange={(e) => setPrivati(e.target.checked)} /> solo privati
          </label>
          <div className="ml-auto flex items-center gap-1 rounded-xl border border-slate-200 px-2 py-1">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input value={qLive} onChange={(e) => setQLive(e.target.value)} placeholder="Zona, comune, titolo" className="w-44 text-xs outline-none" />
          </div>
        </section>

        {loading && !data ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Caricamento…
          </div>
        ) : !list?.length ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Nessun immobile in questo periodo.</div>
        ) : (
          <>
            <ul className="grid gap-3 xl:grid-cols-2">
              {pg.items.map((p) => (
                <Row key={p.id} p={p} relist={tab === 'ripubblicati'} />
              ))}
            </ul>
            <Pager {...pg} />
          </>
        )}
      </div>
    </AppShell>
  );
}
