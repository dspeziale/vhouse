'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Globe, Loader2, MessageSquareText, X } from 'lucide-react';
import Pager, { usePaged } from '@/components/Pager';
import PropertyCard, { type PropertyItem } from '@/components/PropertyCard';

/**
 * Ricerca a parole ("trilocale a Monteverde sotto 350k con balcone"): risultati con compatibilità e,
 * quando l'archivio non ha nulla, scouting immediato sui siti autorizzati. Usata da /cerca e da Ricerca immobili.
 */

export interface Reason {
  tone: 'ok' | 'near' | 'no' | 'info';
  label: string;
}
export interface Item {
  property: PropertyItem;
  score: number;
  reasons: Reason[];
}
export interface Portal {
  name: string;
  url: string;
}
export interface ScoutState {
  id: string;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  sites: { url: string; status: string; pages?: number; created?: number }[];
  created: number;
  total?: number;
  relaxed?: boolean;
  items?: Item[];
  message?: string;
}
export interface Answer {
  summary: string;
  total: number;
  items: Item[];
  relaxed: boolean;
  hint?: string;
  leftover?: string;
  criteria?: unknown;
  scouting?: { id: string; sites: string[] } | null;
  portals?: Portal[];
}
const TONE: Record<Reason['tone'], string> = {
  ok: 'bg-emerald-50 text-emerald-700',
  near: 'bg-amber-50 text-amber-700',
  no: 'bg-rose-50 text-rose-700',
  info: 'bg-slate-100 text-slate-600',
};

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

export function Results({ items }: { items: Item[] }) {
  const pg = usePaged(items, 12);
  const [now] = useState(() => Date.now());
  if (!items.length) return null;
  return (
    <div className="mt-3">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {pg.items.map(({ property: p, score, reasons }) => (
          <PropertyCard
            key={p.id}
            p={p}
            now={now}
            hideFavorite
            scoreOverride={{ value: score, title: `Compatibilità con la ricerca: ${score}/100` }}
            extra={
              <div className="flex flex-wrap gap-1">
                {reasons.slice(0, 6).map((r) => (
                  <span key={r.label} className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${TONE[r.tone]}`}>
                    {r.label}
                  </span>
                ))}
              </div>
            }
          />
        ))}
      </div>
      <Pager {...pg} />
    </div>
  );
}

/** Stato dello scouting su internet: siti visitati, annunci nuovi, poi i risultati. */
export function Scouting({ id, portals, onDone }: { id: string; portals?: Portal[]; onDone: (s: ScoutState) => void }) {
  const [st, setSt] = useState<ScoutState | null>(null);
  const [err, setErr] = useState('');
  const doneRef = useRef(false);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await fetch(`/api/cerca/scouting?id=${encodeURIComponent(id)}`);
        const j = await r.json();
        if (!alive) return;
        if (!r.ok) {
          setErr(j.error || 'Scouting non disponibile');
          return;
        }
        setSt(j);
        if (j.status !== 'RUNNING') {
          if (!doneRef.current) {
            doneRef.current = true;
            onDone(j);
          }
          return;
        }
      } catch {
        // rete: si riprova
      }
      timer = setTimeout(tick, 4000);
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id, onDone]);

  return (
    <div className="max-w-3xl rounded-2xl border border-teal-200 bg-teal-50/60 p-4 text-sm text-slate-800">
      <p className="flex items-center gap-2 font-bold text-teal-900">
        {st?.status === 'RUNNING' || !st ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
        {st?.status === 'RUNNING' || !st ? 'Scouting su internet in corso…' : 'Scouting su internet'}
      </p>
      {err && <p className="mt-1 text-rose-700">{err}</p>}
      {st && (
        <ul className="mt-2 space-y-0.5 text-xs">
          {st.sites.map((s) => (
            <li key={s.url} className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${s.status === 'DONE' ? 'bg-emerald-500' : s.status === 'RUNNING' ? 'animate-pulse bg-teal-500' : s.status === 'FAILED' ? 'bg-rose-500' : 'bg-slate-300'}`} />
              <span className="font-semibold">{host(s.url)}</span>
              <span className="truncate text-slate-500">{s.url.replace(/^https?:\/\/[^/]+/, '')}</span>
              {s.status === 'DONE' && (
                <span className="ml-auto shrink-0 text-slate-600">
                  {s.pages ?? 0} pagine · {s.created ?? 0} nuovi
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {st?.message && <p className="mt-2 font-semibold text-teal-900">{st.message}</p>}
      <p className="mt-2 text-[11px] text-slate-500">
        Visito solo i siti autorizzati (RE/MAX, Prelios, Engel &amp; Völkers…) rispettando robots.txt e i tempi tra una pagina e l’altra; gli annunci nuovi entrano in archivio.
        Immobiliare.it, Idealista, Casa.it e Subito non si possono leggere in automatico: apri la loro ricerca qui sotto.
      </p>
      {portals?.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {portals.map((p) => (
            <a key={p.name} href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold hover:border-teal-400">
              {p.name} <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}


/** Pannello completo per una frase: interpreta, mostra cosa ha capito, i risultati e lo scouting. */
export function NaturalSearchPanel({
  text,
  contract,
  advertiser,
  withPhone,
  onClear,
  onNotUnderstood,
}: {
  text: string;
  /** pulsanti Agenzie / Privati e casella "Con telefono" della ricerca */
  advertiser?: string;
  withPhone?: boolean;
  /** pulsante Vendite / Locazioni / Tutti: vale se la frase non dice il contratto */
  contract?: string;
  onClear: () => void;
  onNotUnderstood?: (text: string) => void;
}) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const notUnderstood = useRef(onNotUnderstood);
  useEffect(() => {
    notUnderstood.current = onNotUnderstood;
  }, [onNotUnderstood]);

  useEffect(() => {
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBusy(true);
    setError('');
    fetch('/api/cerca', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, contract, advertiser, withPhone }) })
      .then(async (r) => {
        const j = (await r.json()) as Answer & { error?: string };
        if (!alive) return;
        if (!r.ok) setError(j.error || 'Qualcosa non ha funzionato, riprova.');
        else if (j.hint && notUnderstood.current) notUnderstood.current(text);
        else setAnswer(j);
      })
      .catch(() => alive && setError('Connessione non riuscita, riprova.'))
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [text, contract, advertiser, withPhone]);

  const onScoutDone = useCallback((st: ScoutState) => {
    setAnswer((a) => (a ? { ...a, total: st.total ?? 0, items: st.items ?? [], relaxed: !!st.relaxed } : a));
  }, []);

  const head = !answer
    ? ''
    : answer.hint
      ? answer.hint
      : answer.total
        ? `${answer.relaxed ? 'Nessun immobile esatto: allargando un po’ prezzo e superficie ne ho trovati' : 'Ho trovato'} ${answer.total} ${answer.total === 1 ? 'immobile' : 'immobili'}${answer.total > answer.items.length ? ` (ti mostro i ${answer.items.length} più compatibili)` : ''}.`
        : answer.scouting
          ? 'In archivio non c’è nulla con questi criteri: ho lanciato subito uno scouting su internet sui siti autorizzati. I risultati compaiono qui appena finisce (di solito qualche minuto).'
          : 'Non ho trovato immobili con questi criteri. Prova ad allargare: un po’ più di budget, un’altra zona o meno caratteristiche obbligatorie.';

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3 rounded-2xl border border-teal-200 bg-white px-4 py-3 text-sm text-slate-800 shadow-sm">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-teal-700">
            <MessageSquareText className="h-3.5 w-3.5" /> Ricerca a parole
          </p>
          {busy ? (
            <p className="mt-1 flex items-center gap-2 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Interpreto “{text}”…
            </p>
          ) : error ? (
            <p className="mt-1 text-rose-700">{error}</p>
          ) : answer ? (
            <>
              {answer.summary && <p className="mt-1 font-semibold">Cerco: {answer.summary}.</p>}
              <p className="mt-0.5 text-slate-600">{head}</p>
            </>
          ) : null}
        </div>
        <button onClick={onClear} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50" title="Torna ai filtri">
          <X className="h-3.5 w-3.5" /> Chiudi
        </button>
      </div>
      {answer?.scouting && <Scouting key={answer.scouting.id} id={answer.scouting.id} portals={answer.portals} onDone={onScoutDone} />}
      {answer && <Results key={answer.items.length} items={answer.items} />}
    </div>
  );
}
