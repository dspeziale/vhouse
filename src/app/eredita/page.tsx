'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Gavel, Home, Info, Loader2, Mail, MapPin, Phone, Scale, Search, UserRound } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';
import PropertyTitle from '@/components/PropertyTitle';

interface Notice {
  id: string;
  code: string;
  publishedAt: string;
  kind: 'NOMINA' | 'CREDITORI' | 'VENDITA' | 'CHIUSURA' | 'ALTRO';
  tribunale: string;
  rg: string | null;
  deceasedName: string;
  deathPlace: string | null;
  deathDate: string | null;
  lastAddress: string | null;
  comune: string | null;
  curatorName: string | null;
  curatorAddress: string | null;
  curatorEmail: string | null;
  curatorPhone: string | null;
  curatorContactSource: string | null;
  title: string;
  text: string;
  url: string;
  status: 'NUOVA' | 'DA_CONTATTARE' | 'CONTATTATO' | 'SCARTATA';
  notes: string | null;
  forSale: { id: string; title: string; price: number; surfaceSqm: number; address: string | null }[];
}

interface Data {
  items: Notice[];
  total: number;
  kinds: Record<string, number>;
  tribunali: Record<string, number>;
  issuesRead: number;
  oldestIssue: string | null;
  lastRead: string | null;
}

const KIND: Record<Notice['kind'], { label: string; tone: string; hint: string }> = {
  NOMINA: { label: 'Nuova eredità', tone: 'bg-violet-100 text-violet-800', hint: 'Il tribunale ha appena nominato il curatore: i beni andranno gestiti e spesso venduti.' },
  CREDITORI: { label: 'Liquidazione', tone: 'bg-amber-100 text-amber-800', hint: 'Ci sono debiti: il curatore liquida l’eredità, quindi gli immobili vengono venduti.' },
  VENDITA: { label: 'Vendita', tone: 'bg-emerald-100 text-emerald-800', hint: 'L’atto parla di vendita di beni dell’eredità.' },
  CHIUSURA: { label: 'Chiusa', tone: 'bg-slate-100 text-slate-600', hint: 'Procedura chiusa (eredità accettata o beni esauriti): di solito non c’è più nulla da fare.' },
  ALTRO: { label: 'Altro', tone: 'bg-slate-100 text-slate-700', hint: 'Altro avviso sull’eredità.' },
};

const STATUS: { value: Notice['status']; label: string; tone: string }[] = [
  { value: 'NUOVA', label: 'Nuova', tone: 'border-slate-300 text-slate-700' },
  { value: 'DA_CONTATTARE', label: 'Da contattare', tone: 'border-violet-300 bg-violet-50 text-violet-800' },
  { value: 'CONTATTATO', label: 'Curatore contattato', tone: 'border-emerald-300 bg-emerald-50 text-emerald-800' },
  { value: 'SCARTATA', label: 'Scartata', tone: 'border-slate-200 bg-slate-50 text-slate-400' },
];

const fmtDate = (s: string) => new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
const eur = (n: number) => `€ ${n.toLocaleString('it-IT')}`;

export default function EreditaPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kind, setKind] = useState('attive');
  const [status, setStatus] = useState('');
  const [tribunale, setTribunale] = useState('');
  const [qLive, setQLive] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  // cambiare stato o note non fa tornare alla prima pagina
  const pg = usePaged(data?.items, 25, `${kind}|${status}|${tribunale}|${q}`);

  useEffect(() => {
    const t = setTimeout(() => setQ(qLive), 350);
    return () => clearTimeout(t);
  }, [qLive]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const p = new URLSearchParams({ kind });
    if (status) p.set('status', status);
    if (tribunale) p.set('tribunale', tribunale);
    if (q) p.set('q', q);
    try {
      const r = await fetch(`/api/eredita?${p}`);
      if (!r.ok) throw new Error();
      setData(await r.json());
    } catch {
      setError('Non riesco a caricare le eredità. Riprova tra poco.');
    } finally {
      setLoading(false);
    }
  }, [kind, status, tribunale, q]);

  useEffect(() => {
    load();
  }, [load]);

  const patch = async (id: string, body: Partial<Pick<Notice, 'status' | 'notes'>>) => {
    setData((d) => (d ? { ...d, items: d.items.map((n) => (n.id === id ? { ...n, ...body } : n)) } : d));
    await fetch(`/api/eredita/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);
  };

  const active = data ? Object.entries(data.kinds).filter(([k]) => k !== 'CHIUSURA').reduce((s, [, n]) => s + n, 0) : 0;

  return (
    <AppShell title="Eredità giacenti" subtitle="Dalla Gazzetta Ufficiale: case senza eredi, gestite da un curatore">
      <div className="space-y-5">
        <section className="vh-hero relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg sm:p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-violet-500/25 blur-3xl" />
          <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                <Scale className="h-5 w-5 text-violet-300" /> Perché ci interessano
              </h2>
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300">
                Quando una persona muore e nessuno accetta l’eredità, il tribunale nomina un <strong className="text-white">curatore</strong> (di solito un avvocato) che
                amministra i beni e, se servono soldi per i debiti o non si trovano eredi, <strong className="text-white">vende gli immobili</strong>, spesso a prezzi
                interessanti. L’<strong className="text-white">ultima residenza</strong> del defunto è spesso proprio la casa da vendere: chi contatta per primo il curatore
                ha un vantaggio.
              </p>
              <p className="mt-2 max-w-3xl text-[12px] leading-relaxed text-slate-400">
                Leggo ogni numero della Gazzetta Ufficiale (Parte II, annunzi giudiziari) per i tribunali di Roma, Tivoli, Velletri e Civitavecchia. Salvo solo quello che
                serve per lavorare: niente codice fiscale né dati di nascita.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{active}</div>
                <div className="text-[11px] text-slate-400">aperte</div>
              </div>
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{data?.kinds.CREDITORI ?? 0}</div>
                <div className="text-[11px] text-slate-400">in liquidazione</div>
              </div>
              <div className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="text-2xl font-bold text-white">{data?.issuesRead ?? 0}</div>
                <div className="text-[11px] text-slate-400">numeri letti</div>
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          {[
            ['attive', 'Aperte'],
            ['NOMINA', 'Nuove'],
            ['CREDITORI', 'In liquidazione'],
            ['VENDITA', 'Vendita'],
            ['CHIUSURA', 'Chiuse'],
            ['tutte', 'Tutte'],
          ].map(([v, l]) => (
            <button
              key={v}
              onClick={() => setKind(v)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${kind === v ? 'bg-violet-600 text-white shadow' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            >
              {l}
              {v !== 'attive' && v !== 'tutte' && data?.kinds[v] ? <span className="ml-1 opacity-70">{data.kinds[v]}</span> : null}
            </button>
          ))}
          <select value={tribunale} onChange={(e) => setTribunale(e.target.value)} className="rounded-full border border-slate-200 px-3 py-1.5 text-xs">
            <option value="">Tutti i tribunali</option>
            {Object.entries(data?.tribunali || {}).map(([t, n]) => (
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
          <label className="ml-auto flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input value={qLive} onChange={(e) => setQLive(e.target.value)} placeholder="Nome, via, comune, curatore, R.G." className="w-56 text-xs outline-none" />
          </label>
        </section>

        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        {loading && !data && (
          <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Carico le eredità…
          </div>
        )}
        {data && data.items.length === 0 && !loading && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {data.issuesRead === 0
              ? 'La Gazzetta non è ancora stata letta: la prima lettura parte con il caricamento notturno (o dall’amministratore).'
              : 'Nessuna eredità con questi filtri.'}
          </div>
        )}

        <div className="grid gap-3">
          {pg.items.map((n) => {
            const k = KIND[n.kind];
            const expanded = open === n.id;
            return (
              <article key={n.id} className={`rounded-2xl border bg-white p-4 shadow-sm ${n.status === 'SCARTATA' ? 'opacity-60' : ''} border-slate-200`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${k.tone}`} title={k.hint}>
                        {k.label}
                      </span>
                      <span className="flex items-center gap-1 text-slate-500">
                        <Gavel className="h-3 w-3" /> Tribunale di {n.tribunale}
                        {n.rg ? ` · R.G. ${n.rg}` : ''}
                      </span>
                      <span className="text-slate-400">Gazzetta del {fmtDate(n.publishedAt)}</span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-slate-900">Eredità di {n.deceasedName}</h3>
                    <p className="text-xs text-slate-500">
                      {n.deathPlace ? `Deceduto/a a ${n.deathPlace}` : ''}
                      {n.deathDate ? ` il ${n.deathDate}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {STATUS.map((s) => (
                      <button
                        key={s.value}
                        onClick={() => patch(n.id, { status: s.value })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${n.status === s.value ? s.tone + ' ring-2 ring-violet-200' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl bg-violet-50/60 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-violet-700">
                      <MapPin className="h-3.5 w-3.5" /> Ultima residenza
                    </div>
                    {n.lastAddress ? (
                      <>
                        <div className="mt-1 text-sm font-semibold text-slate-900">
                          {n.lastAddress}
                          {n.comune ? `, ${n.comune}` : ''}
                        </div>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${n.lastAddress}, ${n.comune || 'Roma'}`)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline"
                        >
                          Vedi sulla mappa <ExternalLink className="h-3 w-3" />
                        </a>
                      </>
                    ) : (
                      <div className="mt-1 text-xs text-slate-500">Non indicata nell’atto{n.comune ? ` (comune: ${n.comune})` : ''}: chiedila al curatore.</div>
                    )}
                    {n.forSale.length > 0 && (
                      <div className="mt-2 border-t border-violet-100 pt-2">
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                          <Home className="h-3 w-3" /> In vendita sulla stessa via
                        </div>
                        <ul className="mt-1 space-y-0.5">
                          {n.forSale.map((p) => (
                            <li key={p.id}>
                              <Link href={`/immobili/${p.id}`} className="text-xs text-slate-700 hover:text-violet-700 hover:underline">
                                <PropertyTitle title={p.title} max={60} /> · {eur(p.price)} · {p.surfaceSqm} mq
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <UserRound className="h-3.5 w-3.5" /> Curatore
                    </div>
                    {n.curatorName ? <div className="mt-1 text-sm font-semibold text-slate-900">{n.curatorName}</div> : <div className="mt-1 text-xs text-slate-500">Nome nel testo dell’atto</div>}
                    {n.curatorAddress && <div className="text-xs text-slate-600">Studio: {n.curatorAddress}</div>}
                    {n.curatorEmail && (
                      <div className="mt-1 flex flex-wrap gap-2">
                        {n.curatorEmail.split(', ').map((e) => (
                          <a key={e} href={`mailto:${e}`} className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline">
                            <Mail className="h-3 w-3" /> {e}
                          </a>
                        ))}
                      </div>
                    )}
                    {n.curatorPhone && (
                      <a href={`tel:${n.curatorPhone}`} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline">
                        <Phone className="h-3 w-3" /> {n.curatorPhone.replace(/^\+39/, '')}
                      </a>
                    )}
                    {n.curatorContactSource && (n.curatorPhone || n.curatorEmail) && (
                      <div className="mt-1 break-words text-[10px] leading-snug text-slate-400">
                        Fonte: {n.curatorContactSource.split(' · ')[0]}
                        {n.curatorContactSource.includes(' · http') && (
                          <a href={n.curatorContactSource.split(' · ')[1].split(' + ')[0]} target="_blank" rel="noreferrer" className="ml-1 text-violet-600 hover:underline">
                            annuncio
                          </a>
                        )}
                        {n.curatorContactSource.includes('Annuncio') && ' · omonimia possibile: verifica'}
                      </div>
                    )}
                    {n.curatorName && !n.curatorPhone && (
                      <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px]">
                        <span className="text-slate-500">Cerca il telefono:</span>
                        {n.tribunale === 'Roma' && (
                          <a href="https://pubblico.sferabit.com/servizi/alboonline/index.php?id=1118" target="_blank" rel="noreferrer" className="font-semibold text-violet-700 hover:underline">
                            Albo avvocati di Roma
                          </a>
                        )}
                        <a href="https://www.consiglionazionaleforense.it/ricerca-avvocati" target="_blank" rel="noreferrer" className="font-semibold text-violet-700 hover:underline">
                          Albo nazionale (CNF)
                        </a>
                        <a
                          href={`https://www.google.com/search?q=${encodeURIComponent(`${n.curatorName} ${n.tribunale} studio telefono`)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-violet-700 hover:underline"
                        >
                          Google
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                  <button onClick={() => setOpen(expanded ? null : n.id)} className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900">
                    <Info className="h-3.5 w-3.5" /> {expanded ? 'Nascondi il testo' : 'Leggi il testo dell’atto'}
                  </button>
                  <a href={n.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:underline">
                    Atto in Gazzetta Ufficiale <ExternalLink className="h-3 w-3" />
                  </a>
                  <span className="text-slate-400">{k.hint}</span>
                </div>
                {expanded && <p className="mt-2 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">{n.text}</p>}
                <textarea
                  defaultValue={n.notes || ''}
                  onBlur={(e) => e.target.value !== (n.notes || '') && patch(n.id, { notes: e.target.value })}
                  placeholder="Note (es. chiamato il curatore il…, immobile in via…)"
                  rows={1}
                  className="mt-2 w-full resize-y rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-violet-300"
                />
              </article>
            );
          })}
        </div>
        <Pager {...pg} />
        {data && data.total > data.items.length && <p className="text-center text-xs text-slate-500">Mostro le {data.items.length} più recenti su {data.total}: usa i filtri per restringere.</p>}
      </div>
    </AppShell>
  );
}
