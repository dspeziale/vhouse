'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpRight, BadgePercent, ExternalLink, Gavel, Handshake, Home, Landmark, Lightbulb, Loader2, Phone, RefreshCw, Repeat, Search, Sparkles, TrendingDown, User } from 'lucide-react';
import AppShell from '@/components/AppShell';
import PropertyPhoto from '@/components/PropertyPhoto';
import Pager, { usePaged } from '@/components/Pager';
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

const BAIT_TODO =
  'Prima di proporlo: chiama e chiedi indirizzo esatto, foto recenti e una visita a breve. Se l’immobile “è appena stato venduto” ma te ne propongono altri, era uno specchietto.';

const PART_ICON: Record<Deal['parts'][number]['key'], typeof Home> = { omi: Landmark, annunci: Search, rotazione: Repeat, trattativa: Handshake };

const eur = (n: number) =>
  n >= 1_000_000 ? `€${(n / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 2 })} mln` : `€${n.toLocaleString('it-IT')}`;

interface Resp {
  items: Deal[];
  total: number;
  counts: Record<Kind, number>;
  verdicts: Record<Deal['verdict'], number>;
  bait: { ALTO: number; MEDIO: number };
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
  const [hideBait, setHideBait] = useState(false);
  const [data, setData] = useState<Resp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const pg = usePaged(data?.items);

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
      if (hideBait) p.set('hideBait', 'true');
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
    [kind, sort, minDiscount, maxPrice, q, verdict, hideBait]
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
                Il valore viene dalla <strong className="text-white">quotazione OMI</strong> con una scaletta: si parte dal minimo della zona e si sale verso il massimo per stato, box e
                posti auto, spazi esterni, esposizione e piano. Il confronto con gli <strong className="text-white">annunci simili</strong> conferma. Lo{' '}
                <strong className="text-white">score (0–100)</strong> somma quattro parti: prezzo rispetto all’OMI (40), prezzo rispetto agli annunci (20),{' '}
                <strong className="text-white">rotazione delle vendite</strong> nella zona per quel taglio (20) e margine di trattativa (20). È un{' '}
                <strong className="text-emerald-300">affare</strong> con score 55+ e sconto oltre il 15%.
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

        {/* spiegazione degli specchietti per le allodole */}
        <details className="group rounded-2xl border border-rose-200 bg-rose-50/50 px-4 py-3 text-[13px] leading-relaxed text-slate-700">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-rose-800">
            <AlertTriangle className="h-4 w-4" /> Cos’è uno “specchietto per le allodole” e come lo riconosco
            {data && <span className="ml-auto text-xs font-normal text-rose-700">{data.bait.ALTO} possibili, {data.bait.MEDIO} da verificare</span>}
          </summary>
          <div className="mt-2 space-y-2">
            <p>
              È un annuncio con un prezzo troppo bello per essere vero, pubblicato per far chiamare: quando chiami l’immobile “è appena stato venduto”, oppure non è quello delle foto, oppure il
              prezzo vero è un altro. Serve a raccogliere contatti di acquirenti. Non si può sapere con certezza da fuori, quindi sommo dei segnali verificabili e do un rischio da 0 a 100:
            </p>
            <ul className="grid gap-1 sm:grid-cols-2">
              <li>
                <b>Affare invenduto da mesi</b> (fino a 35 punti): un vero affare si vende in fretta. Se resta online un anno a −25%, è sospetto.
              </li>
              <li>
                <b>Sconto estremo</b> (fino a 15): oltre il 30–40% sotto il mercato libero.
              </li>
              <li>
                <b>Inserzionista con troppi affari</b> (15): almeno 4 annunci e il 40% molto sotto il mercato.
              </li>
              <li>
                <b>Testo copiato</b> (12): la stessa descrizione in 3 o più annunci con zona o prezzo diversi.
              </li>
              <li>
                <b>Non più sul sito d’origine</b> (10): sparito da 2 settimane ma ancora pubblicizzato.
              </li>
              <li>
                <b>Annuncio povero</b> (fino a 12): nessuna o poche foto, nessun indirizzo, descrizione di poche righe, titolo da richiamo.
              </li>
              <li>
                <b>Agenzia</b> (+4) o <b>privato</b> (−5): gli specchietti sono quasi sempre di agenzie.
              </li>
              <li>
                <b>Prezzo mai cambiato</b> (5): fermo da mesi nonostante non si venda.
              </li>
            </ul>
            <p>
              Con <b>45 punti o più</b> è un <b className="text-rose-700">possibile specchietto</b>: il giudizio diventa “Da verificare” e lo score scende di 25 punti. Tra 25 e 44 è{' '}
              <b>da verificare</b> (−10 punti). Le aste giudiziarie non si valutano: sono vendite ufficiali. {BAIT_TODO}
            </p>
          </div>
        </details>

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
            <label
              className="ml-auto inline-flex cursor-pointer select-none items-center gap-2 rounded-full bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 ring-1 ring-rose-200"
              title="Annunci che sembrano grandi affari ma hanno i segnali tipici degli specchietti per le allodole (online da mesi, sconto estremo, inserzionista con troppi affari, testo copiato…)"
            >
              <input type="checkbox" checked={hideBait} onChange={(e) => setHideBait(e.target.checked)} className="h-3.5 w-3.5 accent-rose-600" />
              Nascondi possibili specchietti
              {data && <span className="tabular-nums text-rose-500">{data.bait.ALTO}</span>}
            </label>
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
              <>
                <div className={`grid gap-4 xl:grid-cols-2 ${loading ? 'opacity-60' : ''}`}>
                  {pg.items.map((d) => (
                    <DealCard key={d.id} d={d} />
                  ))}
                </div>
                <Pager {...pg} />
              </>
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
            {d.bait?.level === 'ALTO' && (
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                <AlertTriangle className="h-3 w-3" /> Possibile specchietto
              </span>
            )}
            {d.bait?.level === 'MEDIO' && <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700">Annuncio da verificare</span>}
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
      <div
        className={`mx-4 flex gap-2 rounded-xl px-3 py-2 text-[13px] font-medium leading-snug ${
          d.bait?.level === 'ALTO' ? 'bg-rose-50 text-rose-900' : 'bg-emerald-50 text-emerald-900'
        }`}
      >
        <Lightbulb className={`mt-0.5 h-4 w-4 shrink-0 ${d.bait?.level === 'ALTO' ? 'text-rose-600' : 'text-emerald-600'}`} />
        <span>{d.summary}</span>
      </div>

      {/* segnali di specchietto per le allodole */}
      {d.bait && d.bait.level !== 'BASSO' && (
        <div className={`mx-4 mt-2 rounded-xl border px-3 py-2 ${d.bait.level === 'ALTO' ? 'border-rose-200 bg-rose-50/60' : 'border-rose-100 bg-white'}`}>
          <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-rose-700">
            <span>{d.bait.level === 'ALTO' ? 'Possibile specchietto per le allodole' : 'Segnali da verificare'}</span>
            <span className="tabular-nums">rischio {d.bait.points}/100</span>
          </div>
          <ul className="space-y-0.5">
            {d.bait.reasons.map((r, i) => (
              <li key={i} className="flex gap-1.5 text-[12px] leading-snug text-rose-900">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-rose-500" />
                {r}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] leading-snug text-rose-800/80">{BAIT_TODO}</p>
        </div>
      )}

      {/* score: quattro parti */}
      <div className="mx-4 mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5">
        <div className="row-span-4 flex h-16 w-16 flex-col items-center justify-center rounded-2xl bg-slate-900 text-white">
          <span className="text-2xl font-extrabold leading-none tabular-nums">{d.score}</span>
          <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">score</span>
        </div>
        {d.parts.map((p) => (
          <div key={p.key} className="flex items-center gap-2 text-[11px]">
            <span className="w-40 shrink-0 truncate font-semibold text-slate-600">{p.label}</span>
            <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <span className="absolute inset-y-0 left-0 rounded-full bg-emerald-500" style={{ width: `${(p.points / p.max) * 100}%` }} />
            </span>
            <span className="w-10 shrink-0 text-right font-bold tabular-nums text-slate-700">
              {p.points}/{p.max}
            </span>
          </div>
        ))}
      </div>

      {/* scaletta OMI: dal minimo al massimo della zona */}
      {d.ladder && (
        <div className="mx-4 mt-3 rounded-xl border border-slate-200 p-3">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Scaletta OMI · {d.ladder.zone}</span>
            <span className="tabular-nums">{d.ladder.position}/100</span>
          </div>
          <div className="relative mt-2 h-2 rounded-full bg-gradient-to-r from-slate-200 via-teal-200 to-teal-500">
            <span className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-900 shadow" style={{ left: `${d.ladder.position}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-500">
            <span>minimo €{d.ladder.minSqm.toLocaleString('it-IT')}/mq</span>
            <span className="font-bold text-slate-800">stima €{d.ladder.estimateSqm.toLocaleString('it-IT')}/mq</span>
            <span>massimo €{d.ladder.maxSqm.toLocaleString('it-IT')}/mq</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {d.ladder.steps.map((s) => (
              <span key={s.label} className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${s.points > 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                +{s.points} {s.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* spiegazione per parti */}
      <div className="flex-1 space-y-2.5 px-4 pb-3 pt-3">
        {d.parts.map((p) => {
          const Icon = PART_ICON[p.key];
          return (
            <div key={p.key}>
              <div className="mb-0.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <Icon className="h-3.5 w-3.5 text-slate-400" /> {p.label}
              </div>
              {p.lines.map((l, i) => (
                <p key={i} className="text-[12.5px] leading-snug text-slate-700">
                  {l}
                </p>
              ))}
            </div>
          );
        })}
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
      </div>
    </article>
  );
}
