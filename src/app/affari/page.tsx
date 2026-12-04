'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpRight, BadgePercent, CheckCircle2, ExternalLink, Gavel, Home, Info, Lightbulb, Loader2, Phone, RefreshCw, Search, Sparkles, TrendingDown, User } from 'lucide-react';
import AppShell from '@/components/AppShell';
import PropertyPhoto from '@/components/PropertyPhoto';
import { TYPE_ICON, TYPE_LABEL } from '@/components/PropertyFilters';
import type { Deal } from '@/lib/deals';

type Kind = 'tutti' | 'mercato' | 'aste' | 'privati' | 'ribassati' | 'nuovi';

const KINDS: { value: Kind; label: string; icon: typeof Home }[] = [
  { value: 'tutti', label: 'Tutti', icon: BadgePercent },
  { value: 'mercato', label: 'Mercato', icon: Home },
  { value: 'aste', label: 'Aste e preaste', icon: Gavel },
  { value: 'privati', label: 'Privati', icon: User },
  { value: 'ribassati', label: 'Prezzo sceso', icon: TrendingDown },
  { value: 'nuovi', label: 'Nuovi (7 giorni)', icon: Sparkles },
];

const VERDICT: Record<Deal['verdict'], { label: string; tone: string; ring: string }> = {
  AFFARE: { label: 'Affare', tone: 'bg-emerald-600 text-white', ring: 'border-emerald-300' },
  BUON_PREZZO: { label: 'Buon prezzo', tone: 'bg-teal-100 text-teal-800', ring: 'border-slate-200' },
  DA_VERIFICARE: { label: 'Da verificare', tone: 'bg-amber-100 text-amber-800', ring: 'border-slate-200' },
};

const CONF: Record<Deal['confidence'], string> = { ALTA: 'Affidabilità alta', MEDIA: 'Affidabilità media', BASSA: 'Affidabilità bassa' };

const eur = (n: number) =>
  n >= 1_000_000 ? `€${(n / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 2 })} mln` : `€${n.toLocaleString('it-IT')}`;

interface Resp {
  items: Deal[];
  total: number;
  counts: Record<Kind, number>;
  verdicts: Record<Deal['verdict'], number>;
  computedAt: number;
}

export default function AffariPage() {
  const [kind, setKind] = useState<Kind>('tutti');
  const [minDiscount, setMinDiscount] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [q, setQ] = useState('');
  const [qLive, setQLive] = useState('');
  const [verdict, setVerdict] = useState('');
  const [sort, setSort] = useState('score');
  const [data, setData] = useState<Resp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQ(qLive), 350);
    return () => clearTimeout(t);
  }, [qLive]);

  const load = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setError('');
      const p = new URLSearchParams({ kind, sort });
      if (minDiscount) p.set('minDiscount', minDiscount);
      if (maxPrice) p.set('maxPrice', maxPrice);
      if (q) p.set('q', q);
      if (verdict) p.set('verdict', verdict);
      if (refresh) p.set('refresh', 'true');
      try {
        const r = await fetch(`/api/affari?${p}`);
        if (!r.ok) throw new Error();
        setData(await r.json());
      } catch {
        setError('Non riesco a caricare gli affari. Riprova tra poco.');
      } finally {
        setLoading(false);
      }
    },
    [kind, sort, minDiscount, maxPrice, q, verdict]
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell title="Affari" subtitle="Immobili in vendita sotto il loro valore, con il perché">
      <div className="space-y-5">
        {/* testata: come si decide se è un affare */}
        <section className="relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg sm:p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-emerald-500/25 blur-3xl" />
          <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                <BadgePercent className="h-5 w-5 text-emerald-300" /> Come capisco se è un affare
              </h2>
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300">
                Per ogni immobile stimo il valore con tre riferimenti indipendenti: i <strong className="text-white">prezzi reali</strong> delle compravendite della zona, la{' '}
                <strong className="text-white">quotazione OMI</strong> corretta per le caratteristiche (stato, piano, esterni) e i <strong className="text-white">prezzi chiesti</strong> dagli
                annunci simili. È un <strong className="text-emerald-300">affare</strong> quando lo sconto supera il 15% e almeno due riferimenti sono d’accordo. Ribassi, tempo online,
                vendita da privato e dati d’asta pesano sul punteggio.
              </p>
            </div>
            {data && (
              <div className="flex gap-2 text-center">
                {(['AFFARE', 'BUON_PREZZO', 'DA_VERIFICARE'] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => setVerdict(verdict === v ? '' : v)}
                    className={`min-w-24 rounded-2xl px-3 py-2.5 ring-1 transition ${verdict === v ? 'bg-white text-slate-900 ring-white' : 'bg-white/5 ring-white/10 hover:bg-white/10'}`}
                  >
                    <div className="text-2xl font-bold tabular-nums">{data.verdicts[v]}</div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{VERDICT[v].label}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* filtri */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <button
                key={k.value}
                onClick={() => setKind(k.value)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  kind === k.value ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <k.icon className="h-3.5 w-3.5" />
                {k.label}
                {data && <span className={`tabular-nums ${kind === k.value ? 'text-slate-300' : 'text-slate-500'}`}>{data.counts[k.value]}</span>}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={qLive}
                onChange={(e) => setQLive(e.target.value)}
                placeholder="Zona, quartiere o comune (es. Monteverde, Fiumicino)"
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
              />
            </label>
            <select value={minDiscount} onChange={(e) => setMinDiscount(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="">Qualsiasi sconto</option>
              <option value="10">Sconto 10%+</option>
              <option value="15">Sconto 15%+</option>
              <option value="20">Sconto 20%+</option>
              <option value="30">Sconto 30%+</option>
            </select>
            <select value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="">Qualsiasi prezzo</option>
              {[100000, 150000, 200000, 250000, 300000, 400000, 500000, 750000, 1000000].map((v) => (
                <option key={v} value={v}>
                  fino a {eur(v)}
                </option>
              ))}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="score">I migliori prima</option>
              <option value="discount">Sconto più alto</option>
              <option value="saving">Risparmio in euro</option>
              <option value="new">Più recenti</option>
              <option value="price">Prezzo più basso</option>
            </select>
            <button
              onClick={() => load(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              title="Ricalcola subito (di solito si aggiorna da solo ogni 15 minuti)"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Ricalcola
            </button>
          </div>
        </section>

        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}

        {loading && !data && (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" /> Sto valutando tutti gli immobili in vendita…
          </div>
        )}

        {data && (
          <>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                <strong className="text-slate-800">{data.total}</strong> {data.total === 1 ? 'immobile' : 'immobili'}
                {data.total > data.items.length ? ` (mostrati i primi ${data.items.length})` : ''}
              </span>
              <span>calcolato alle {new Date(data.computedAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            {data.items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center text-sm text-slate-500">
                Nessun affare con questi filtri. Prova ad abbassare lo sconto minimo o ad allargare la zona.
              </div>
            ) : (
              <div className={`grid gap-4 xl:grid-cols-2 ${loading ? 'opacity-60' : ''}`}>
                {data.items.map((d) => (
                  <DealCard key={d.id} d={d} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

function DealCard({ d }: { d: Deal }) {
  const v = VERDICT[d.verdict];
  const TypeIcon = TYPE_ICON[d.propertyType] || Home;
  const place = d.quartiere ? `${d.quartiere}, ${d.comune}` : d.comune;
  const off = Math.abs(Math.round(d.discountPct));
  return (
    <article className={`flex flex-col overflow-hidden rounded-2xl border bg-white ${v.ring}`}>
      <div className="flex gap-4 p-4">
        <Link href={`/immobili/${d.id}`} className="relative h-28 w-36 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:h-32 sm:w-44">
          <PropertyPhoto src={d.image} alt={d.title} icon={TypeIcon} className="h-full w-full" />
          <span className="absolute left-1.5 top-1.5 rounded-lg bg-emerald-600 px-2 py-1 text-sm font-extrabold text-white shadow">−{off}%</span>
        </Link>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-1">
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${v.tone}`}>{v.label}</span>
            {d.kind === 'ASTA' && <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800"><Gavel className="h-3 w-3" /> Asta</span>}
            {d.kind === 'PREASTA' && <span className="rounded-md bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-orange-800">Preasta</span>}
            {d.isPrivate && <span className="rounded-md bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Privato</span>}
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{CONF[d.confidence]}</span>
          </div>
          <Link href={`/immobili/${d.id}`} className="line-clamp-2 text-sm font-bold text-slate-900 hover:text-teal-700">
            {d.title}
          </Link>
          <div className="mt-0.5 truncate text-xs text-slate-500">
            {place} · {TYPE_LABEL[d.propertyType] || d.propertyType} · {d.surfaceSqm} mq{d.rooms ? ` · ${d.rooms} locali` : ''}
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-1">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{d.kind === 'ASTA' ? 'Prezzo base' : 'Prezzo'}</div>
              <div className="text-lg font-extrabold tabular-nums text-slate-900">{eur(d.price)}</div>
            </div>
            {d.value && (
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Valore stimato</div>
                <div className="text-sm font-bold tabular-nums text-slate-500 line-through decoration-slate-300">{eur(d.value)}</div>
              </div>
            )}
            {d.saving ? (
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Risparmio</div>
                <div className="text-sm font-bold tabular-nums text-emerald-700">{eur(d.saving)}</div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* giudizio */}
      <div className="mx-4 flex gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-[13px] font-medium leading-snug text-emerald-900">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <span>{d.summary}</span>
      </div>

      {/* riferimenti a colpo d'occhio */}
      <div className="mx-4 mt-2 flex flex-wrap gap-1.5">
        {d.references.map((r) => (
          <span
            key={r.key}
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.pct <= -10 ? 'bg-emerald-100 text-emerald-800' : r.pct < 5 ? 'bg-slate-100 text-slate-700' : 'bg-rose-50 text-rose-700'}`}
          >
            {r.label}: {r.pct > 0 ? '+' : r.pct < 0 ? '−' : ''}
            {Math.abs(Math.round(r.pct))}%
          </span>
        ))}
      </div>

      {/* perché */}
      <div className="flex-1 px-4 pb-3 pt-3">
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Perché è un affare</div>
        <ul className="space-y-1">
          {d.why.map((w, i) => (
            <li key={i} className="flex gap-2 text-[12.5px] leading-snug text-slate-700">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
        {d.watch.length > 0 && (
          <>
            <div className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wide text-slate-500">Da verificare</div>
            <ul className="space-y-1">
              {d.watch.map((w, i) => (
                <li key={i} className="flex gap-2 text-[12.5px] leading-snug text-slate-600">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* azioni */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5">
        <Link href={`/immobili/${d.id}`} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700">
          Apri la scheda <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
        {d.url && (
          <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            Annuncio originale <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        {d.phone && (
          <a href={`tel:${d.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Phone className="h-3.5 w-3.5" /> {d.phone}
          </a>
        )}
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400" title="Punteggio usato per l'ordinamento: sconto, accordo tra i riferimenti, ribassi, privato, novità">
          <Info className="h-3 w-3" /> punteggio {d.score}
        </span>
      </div>
    </article>
  );
}
