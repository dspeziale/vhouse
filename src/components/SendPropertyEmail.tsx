'use client';

import { useState } from 'react';
import { Loader2, Mail, Send, X } from 'lucide-react';

/** Pulsante "Invia per email": manda la scheda dell'immobile (dati, foto, link all'annuncio) a uno o più indirizzi. */
export default function SendPropertyEmail({ propertyId, title, url }: { propertyId: string; title: string; url?: string | null }) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function send() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(`/api/properties/${propertyId}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, note }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        setMsg({ ok: true, text: `Inviata a ${to}.` });
        setTo('');
        setNote('');
      } else setMsg({ ok: false, text: j.error || 'Invio non riuscito' });
    } finally {
      setBusy(false);
    }
  }

  // in alternativa, il programma di posta del computer
  const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(`Immobile: ${title}`)}&body=${encodeURIComponent(`${note ? `${note}\n\n` : ''}${title}${url ? `\n${url}` : ''}`)}`;

  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/10"
      >
        <Mail className="h-4 w-4" /> Invia per email
      </button>
      {open && (
        <div className="w-full rounded-2xl border border-white/15 bg-white/5 p-3 text-xs text-slate-200">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white">Invia questo immobile per email</span>
            <button onClick={() => setOpen(false)} aria-label="Chiudi" className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="email@esempio.it (più indirizzi separati da virgola, massimo 5)"
            className="mt-2 w-full rounded-lg border border-white/15 bg-white/10 px-2.5 py-2 text-white placeholder:text-slate-400 outline-none"
          />
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Messaggio (facoltativo)"
            className="mt-2 w-full rounded-lg border border-white/15 bg-white/10 px-2.5 py-2 text-white placeholder:text-slate-400 outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              onClick={send}
              disabled={busy || !to.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-500 px-3 py-1.5 font-bold text-white hover:bg-teal-400 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Invia
            </button>
            <a href={mailto} className="text-slate-300 underline hover:text-white">
              oppure apri il programma di posta
            </a>
            {msg && <span className={msg.ok ? 'text-emerald-300' : 'text-rose-300'}>{msg.text}</span>}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400">L’email contiene prezzo, metri quadri, foto, descrizione e il link all’annuncio originale; le risposte arrivano al tuo indirizzo.</p>
        </div>
      )}
    </>
  );
}
