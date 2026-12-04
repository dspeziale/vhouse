'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

const LEDS = 8;

interface Status {
  running: boolean;
  trigger?: string | null;
  progress?: string | null;
  startedAt?: string | null;
}

/** Nel piè di pagina: "Caricamento annunci in corso" mentre il server aggiorna le fonti in background. */
export default function RefreshIndicator() {
  const [s, setS] = useState<Status | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await fetch('/api/refresh-status', { cache: 'no-store' });
        if (r.status === 401) return; // non autenticato (es. pagina di login): niente indicatore
        if (r.ok && !stop) setS(await r.json());
      } catch {
        /* rete assente: si riprova al giro dopo */
      }
      if (!stop) timer = setTimeout(load, document.hidden ? 120_000 : 30_000);
    };
    load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);

  if (!s?.running) return null;
  // "fonte 12/68: www.remax.it" → "fonte 12/68 · remax.it"
  const progress = (s.progress || '').replace(/:\s*(www\.)?/, ' · ');
  const since = s.startedAt ? new Date(s.startedAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <Link
      href="/fonti"
      className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 ring-1 ring-teal-200 hover:bg-teal-100"
      title={`Caricamento ${s.trigger === 'SCHEDULED' ? 'programmato' : 'manuale'}${since ? ` avviato alle ${since}` : ''}. Gli annunci si aggiornano mentre usi l'app.`}
    >
      {/* fila di LED che si accendono uno dopo l'altro */}
      <span className="flex shrink-0 items-center gap-[3px]" aria-hidden>
        {Array.from({ length: LEDS }, (_, i) => (
          <span key={i} className="led-run h-1.5 w-1.5 rounded-full" style={{ animationDelay: `${(i * 1.4) / LEDS}s` }} />
        ))}
      </span>
      <span className="sr-only" role="status">Caricamento annunci in corso</span>
      <span className="truncate" aria-hidden>Caricamento annunci in corso{progress ? ` · ${progress}` : ''}</span>
    </Link>
  );
}
