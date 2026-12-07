'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2, MessageSquareText, RotateCcw, Send } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';

interface Reason {
  tone: 'ok' | 'near' | 'no' | 'info';
  label: string;
}
interface Item {
  property: {
    id: string;
    title: string;
    price: number;
    surfaceSqm: number;
    rooms: number | null;
    quartiere: string | null;
    comune: string;
    images: string[];
    contractType: string;
    advertiserType: string;
  };
  score: number;
  reasons: Reason[];
}
interface Answer {
  summary: string;
  total: number;
  items: Item[];
  relaxed: boolean;
  hint?: string;
  leftover?: string;
  criteria?: unknown;
}
interface Msg {
  role: 'user' | 'bot';
  text: string;
  answer?: Answer;
}

const EXAMPLES = [
  'immobile a Roma sud tra 100-200k con balcone e ascensore e almeno 2 camere',
  'attico a Roma nord sotto 700k e 3 camere da letto',
  'appartamentino con giardino sotto 250k sulla Cassia',
  'trilocale in affitto a Monteverde max 1300 euro',
];

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;
const TONE: Record<Reason['tone'], string> = {
  ok: 'bg-emerald-50 text-emerald-700',
  near: 'bg-amber-50 text-amber-700',
  no: 'bg-rose-50 text-rose-700',
  info: 'bg-slate-100 text-slate-600',
};

function Results({ answer }: { answer: Answer }) {
  const pg = usePaged(answer.items, 12);
  if (!answer.items.length) return null;
  return (
    <div className="mt-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {pg.items.map(({ property: p, score, reasons }) => (
          <Link key={p.id} href={`/immobili/${p.id}`} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-teal-300">
            <div className="h-32 bg-slate-100">
              {p.images?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.images[0]} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : null}
            </div>
            <div className="p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="line-clamp-2 text-sm font-semibold text-slate-900 group-hover:text-teal-700">{p.title}</p>
                <span className="shrink-0 rounded-lg bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-white">{score}</span>
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {eur(p.price)}
                {p.contractType === 'AFFITTO' ? '/mese' : ''}
                <span className="ml-1 font-normal text-slate-500">
                  · {p.surfaceSqm} m²{p.rooms ? ` · ${p.rooms} locali` : ''}
                </span>
              </p>
              <p className="text-[11px] text-slate-500">
                {[p.quartiere, p.comune].filter(Boolean).join(', ')}
                {p.advertiserType === 'PRIVATO' ? ' · privato' : ''}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {reasons.slice(0, 5).map((r) => (
                  <span key={r.label} className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${TONE[r.tone]}`}>
                    {r.label}
                  </span>
                ))}
              </div>
            </div>
          </Link>
        ))}
      </div>
      <Pager {...pg} />
    </div>
  );
}

export default function CercaPage() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [criteria, setCriteria] = useState<unknown>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs]);

  async function ask(q: string) {
    const t = q.trim();
    if (!t || busy) return;
    setText('');
    setMsgs((m) => [...m, { role: 'user', text: t }]);
    setBusy(true);
    try {
      const r = await fetch('/api/cerca', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: t, previous: criteria }) });
      const j = (await r.json()) as Answer & { error?: string };
      if (!r.ok) {
        setMsgs((m) => [...m, { role: 'bot', text: j.error || 'Qualcosa non ha funzionato, riprova.' }]);
        return;
      }
      if (j.hint) {
        setMsgs((m) => [...m, { role: 'bot', text: j.hint! }]);
        return;
      }
      setCriteria(j.criteria);
      const head = j.total
        ? `${j.relaxed ? 'Nessun immobile esatto: allargando un po’ prezzo e superficie ne ho trovati' : 'Ho trovato'} ${j.total} ${j.total === 1 ? 'immobile' : 'immobili'}${j.total > j.items.length ? ` (ti mostro i ${j.items.length} più compatibili)` : ''}.`
        : 'Non ho trovato immobili con questi criteri. Prova ad allargare: un po’ più di budget, un’altra zona o meno caratteristiche obbligatorie.';
      setMsgs((m) => [...m, { role: 'bot', text: `Cerco: ${j.summary}.\n${head}`, answer: j }]);
    } catch {
      setMsgs((m) => [...m, { role: 'bot', text: 'Connessione non riuscita, riprova.' }]);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setMsgs([]);
    setCriteria(null);
  }

  const lastBot = [...msgs].reverse().find((m) => m.answer)?.answer;

  return (
    <AppShell title="Cerca a parole" subtitle="Scrivi cosa cerchi come lo diresti a un collega">
      <div className="mx-auto max-w-6xl space-y-4">
        <section className="rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <MessageSquareText className="h-5 w-5 text-teal-300" /> Cosa stai cercando?
          </h2>
          <p className="mt-1 text-[13px] text-slate-300">
            Capisco tipologia, zona (quartieri, comuni, Roma nord/sud/est/ovest/centro, strade come “sulla Cassia”), prezzo, metri quadri, camere e dotazioni (balcone, terrazzo,
            giardino, box, ascensore…). Poi puoi affinare: “e con il box?”, “sotto 300k invece”, “anche a Ostia”, “senza ascensore”, “ricomincia”.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map((e) => (
              <button key={e} onClick={() => ask(e)} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-left text-xs hover:bg-white/10">
                {e}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          {msgs.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'flex justify-end' : ''}>
              <div className={`max-w-3xl whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm ${m.role === 'user' ? 'bg-teal-600 text-white' : 'border border-slate-200 bg-white text-slate-800 shadow-sm'}`}>
                {m.text}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Cerco…
            </div>
          )}
          {lastBot && <Results key={msgs.length} answer={lastBot} />}
          <div ref={endRef} />
        </section>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
          className="sticky bottom-3 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={criteria ? 'Affina la ricerca… (es. “e con il terrazzo?”)' : 'Es. trilocale a Monteverde sotto 350k con balcone'}
            className="flex-1 px-2 py-1.5 text-sm outline-none"
            autoFocus
          />
          {msgs.length > 0 && (
            <button type="button" onClick={reset} title="Nuova ricerca" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100">
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          <button type="submit" disabled={busy || !text.trim()} className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
            <Send className="h-4 w-4" /> Cerca
          </button>
        </form>
      </div>
    </AppShell>
  );
}
