'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, Landmark, Link2, Loader2, Lock, Search } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';
import PropertyTitle from '@/components/PropertyTitle';

interface Asset {
  id: string;
  extId: number;
  url: string;
  title: string;
  propertyType: string | null;
  creditCategory: string | null;
  comune: string | null;
  provincia: string | null;
  regione: string | null;
  price: number | null;
  available: boolean;
  imageUrl: string | null;
  status: 'NUOVA' | 'DA_CONTATTARE' | 'CONTATTATO' | 'SCARTATA';
  notes: string | null;
  firstSeenAt: string;
  matched: { id: string; title: string; surfaceSqm: number; address: string | null; quartiere: string | null } | null;
}

interface Data {
  items: Asset[];
  total: number;
  provinces: Record<string, number>;
  types: Record<string, number>;
  scanned: number;
  lastSeen: string | null;
  matchedCount?: number;
}

const STATUS: { value: Asset['status']; label: string; tone: string }[] = [
  { value: 'NUOVA', label: 'Nuovo', tone: 'border-slate-300 text-slate-700' },
  { value: 'DA_CONTATTARE', label: 'Da approfondire', tone: 'border-amber-300 bg-amber-50 text-amber-800' },
  { value: 'CONTATTATO', label: 'Contattato', tone: 'border-emerald-300 bg-emerald-50 text-emerald-800' },
  { value: 'SCARTATA', label: 'Scartato', tone: 'border-slate-200 bg-slate-50 text-slate-400' },
];

const CATEGORY_HINT: Record<string, string> = {
  IPOTECARI: 'Credito garantito da ipoteca sull’immobile: la banca (o chi ha comprato il credito) può accettare un saldo e stralcio pur di chiudere.',
  CHIROGRAFARI: 'Credito senza ipoteca: l’immobile è solo nel patrimonio del debitore.',
  UTP: 'Inadempienza probabile: il debitore non è ancora in default pieno, spazio per accordi.',
};

const eur = (n: number) => `€ ${n.toLocaleString('it-IT')}`;

export default function NplPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [provincia, setProvincia] = useState('');
  const [tipo, setTipo] = useState('');
  const [status, setStatus] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [qLive, setQLive] = useState('');
  const [q, setQ] = useState('');
  const [onlyMatched, setOnlyMatched] = useState(false);
  // cambiare stato o note non fa tornare alla prima pagina
  const pg = usePaged(data?.items, 24, `${provincia}|${tipo}|${status}|${maxPrice}|${q}|${onlyMatched}`);

  useEffect(() => {
    const t = setTimeout(() => setQ(qLive), 350);
    return () => clearTimeout(t);
  }, [qLive]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const p = new URLSearchParams();
    if (provincia) p.set('provincia', provincia);
    if (tipo) p.set('tipo', tipo);
    if (status) p.set('status', status);
    if (maxPrice) p.set('maxPrice', maxPrice);
    if (q) p.set('q', q);
    if (onlyMatched) p.set('matched', '1');
    try {
      const r = await fetch(`/api/npl?${p}`);
      if (!r.ok) throw new Error();
      setData(await r.json());
    } catch {
      setError('Non riesco a caricare gli immobili NPL. Riprova tra poco.');
    } finally {
      setLoading(false);
    }
  }, [provincia, tipo, status, maxPrice, q, onlyMatched]);

  useEffect(() => {
    load();
  }, [load]);

  const patch = async (id: string, body: Partial<Pick<Asset, 'status' | 'notes'>>) => {
    setData((d) => (d ? { ...d, items: d.items.map((n) => (n.id === id ? { ...n, ...body } : n)) } : d));
    await fetch(`/api/npl/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);
  };

  const inArea = data ? Object.values(data.provinces).reduce((s, n) => s + n, 0) : 0;

  return (
    <AppShell title="Crediti NPL" subtitle="Immobili a garanzia di crediti deteriorati: possibili saldi e stralci">
      <div className="space-y-5">
        <section className="vh-hero relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg sm:p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-amber-500/25 blur-3xl" />
          <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                <Landmark className="h-5 w-5 text-amber-300" /> Cosa sono
              </h2>
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300">
                Immobili che garantiscono un <strong className="text-white">credito non pagato</strong> (NPL) di una banca o di chi l’ha comprato. Chi detiene il credito
                spesso preferisce <strong className="text-white">chiudere prima dell’asta</strong>: è lo spazio del saldo e stralcio. Molti sono già in procedura esecutiva.
              </p>
              <p className="mt-2 flex max-w-3xl items-start gap-1.5 text-[12px] leading-relaxed text-slate-400">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Da NPL Immobiliare si vedono in chiaro solo tipologia, comune, prezzo e tipo di credito: superficie, indirizzo,
                perizie e valore del credito sono riservati agli abbonati. Quando riconosco l’immobile tra gli annunci di vHouse (stesso comune e prezzo) lo collego.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{data?.provinces.RM ?? 0}</div>
                <div className="text-[11px] text-slate-400">provincia di Roma</div>
              </div>
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{inArea}</div>
                <div className="text-[11px] text-slate-400">nelle nostre aree</div>
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <select value={provincia} onChange={(e) => setProvincia(e.target.value)} className="rounded-full border border-slate-200 px-3 py-1.5 text-xs">
            <option value="">Tutte le province</option>
            {Object.entries(data?.provinces || {})
              .sort((a, b) => Number(b[0] === 'RM') - Number(a[0] === 'RM') || b[1] - a[1])
              .map(([p, n]) => (
                <option key={p} value={p}>
                  {p} ({n})
                </option>
              ))}
          </select>
          <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="rounded-full border border-slate-200 px-3 py-1.5 text-xs">
            <option value="">Tutte le tipologie</option>
            {Object.entries(data?.types || {}).map(([t, n]) => (
              <option key={t} value={t}>
                {t} ({n})
              </option>
            ))}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-full border border-slate-200 px-3 py-1.5 text-xs">
            <option value="">Qualsiasi stato</option>
            {STATUS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <input
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ''))}
            placeholder="Prezzo max €"
            className="w-28 rounded-full border border-slate-200 px-3 py-1.5 text-xs outline-none"
          />
          <label
            className={`inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${onlyMatched ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-700'}`}
            title="Solo i crediti di cui ho riconosciuto l'immobile tra gli annunci di vHouse (stesso comune, tipologia e prezzo compatibile)"
          >
            <input type="checkbox" checked={onlyMatched} onChange={(e) => setOnlyMatched(e.target.checked)} className="h-3.5 w-3.5 accent-teal-600" />
            Immobile trovato in vHouse{data?.matchedCount != null ? ` (${data.matchedCount})` : ''}
          </label>
          <label className="ml-auto flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input value={qLive} onChange={(e) => setQLive(e.target.value)} placeholder="Comune" className="w-40 text-xs outline-none" />
          </label>
        </section>

        <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" /> I termini d’uso di NPL Immobiliare vietano l’estrazione automatica: fonte inclusa su decisione
          dell’amministratore. Per i dati completi serve l’abbonamento o un accordo con loro.
        </p>

        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        {loading && !data && (
          <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Carico gli immobili…
          </div>
        )}
        {data && data.items.length === 0 && !loading && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {data.scanned === 0 ? 'NPL Immobiliare non è ancora stato letto: la lettura parte con il caricamento notturno.' : 'Nessun immobile con questi filtri.'}
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {pg.items.map((a) => (
            <article key={a.id} className={`flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${a.status === 'SCARTATA' ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {a.creditCategory && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800" title={CATEGORY_HINT[a.creditCategory] || ''}>
                        Credito {a.creditCategory.toLowerCase()}
                      </span>
                    )}
                    <span className="text-slate-500">
                      {a.provincia}
                      {a.regione ? ` · ${a.regione}` : ''}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-slate-900">{a.title}</h3>
                </div>
                <div className="text-right text-lg font-bold text-slate-900">{a.price ? eur(a.price) : '—'}</div>
              </div>
              {a.matched ? (
                <Link href={`/immobili/${a.matched.id}`} className="mt-2 flex items-start gap-1.5 rounded-lg bg-teal-50 p-2 text-xs text-teal-800 hover:bg-teal-100">
                  <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Probabilmente è questo annuncio in vHouse: <strong><PropertyTitle title={a.matched.title} max={70} /></strong> · {a.matched.surfaceSqm} mq
                    {a.matched.address ? ` · ${a.matched.address}` : a.matched.quartiere ? ` · ${a.matched.quartiere}` : ''}
                  </span>
                </Link>
              ) : (
                <p className="mt-2 text-[11px] text-slate-400">Superficie e indirizzo riservati agli abbonati di NPL Immobiliare.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-1">
                {STATUS.map((s) => (
                  <button
                    key={s.value}
                    onClick={() => patch(a.id, { status: s.value })}
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${a.status === s.value ? s.tone + ' ring-2 ring-amber-200' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <textarea
                defaultValue={a.notes || ''}
                onBlur={(e) => e.target.value !== (a.notes || '') && patch(a.id, { notes: e.target.value })}
                placeholder="Note"
                rows={1}
                className="mt-2 w-full resize-y rounded-lg border border-slate-200 px-2 py-1 text-xs outline-none focus:border-amber-300"
              />
              <a href={a.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline">
                Scheda su NPL Immobiliare (rif. {a.extId}) <ExternalLink className="h-3 w-3" />
              </a>
            </article>
          ))}
        </div>
        <Pager {...pg} />
        {data && data.total > data.items.length && <p className="text-center text-xs text-slate-500">Mostro {data.items.length} su {data.total}: usa i filtri per restringere.</p>}
      </div>
    </AppShell>
  );
}
