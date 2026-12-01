'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Send } from 'lucide-react';
import { Panel } from '@/components/crm/ui';

interface TgStatus {
  configured: boolean;
  botUsername: string | null;
  linked: boolean;
  username: string | null;
  linkedAt: string | null;
}

/** Collegamento della chat Telegram per ricevere le notifiche. */
export default function TelegramPanel() {
  const [status, setStatus] = useState<TgStatus | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/telegram/link')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        setStatus(d);
        if (d.linked) setWaiting(false);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // dopo aver aperto il link: controlla ogni 3 secondi se il collegamento è avvenuto (max 3 minuti)
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setReloadKey((k) => k + 1), 3000);
    const stop = setTimeout(() => setWaiting(false), 180000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [waiting]);

  async function link() {
    setMsg(null);
    const r = await fetch('/api/telegram/link', { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(d.error || 'Collegamento non disponibile');
      return;
    }
    window.open(d.url, '_blank', 'noopener');
    setWaiting(true);
    setMsg('Si è aperto Telegram: premi “Avvia” (Start) nella chat del bot. Il collegamento vale 15 minuti.');
  }

  async function unlink() {
    await fetch('/api/telegram/link', { method: 'DELETE' });
    setMsg('Telegram scollegato.');
    setReloadKey((k) => k + 1);
  }

  async function test() {
    const r = await fetch('/api/telegram/test', { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? 'Messaggio di prova inviato: controlla Telegram.' : d.error || 'Invio non riuscito');
  }

  if (!status) return null;

  return (
    <Panel title="Notifiche Telegram" icon={Send}>
      {!status.configured ? (
        <div className="space-y-2 text-xs text-slate-600">
          <p>Il bot non è ancora configurato. Per attivarlo (una volta sola, da parte dell’amministratore):</p>
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              In Telegram apri{' '}
              <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="font-bold text-teal-700 hover:underline">
                @BotFather
              </a>{' '}
              e invia <code>/newbot</code>.
            </li>
            <li>Scegli un nome (es. “vHouse Roma”) e uno username che finisca con “bot”.</li>
            <li>
              Copia il <strong>token</strong> che ti restituisce e impostalo sul server come <code>TELEGRAM_BOT_TOKEN</code>, poi riavvia.
            </li>
          </ol>
        </div>
      ) : status.linked ? (
        <div className="space-y-3">
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-bold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            Collegato{status.username ? ` come @${status.username}` : ''}
          </p>
          <p className="text-xs text-slate-600">
            Ricevi su Telegram tutte le notifiche di vHouse. Nel bot{status.botUsername ? ` @${status.botUsername}` : ''} puoi usare <code>/oggi</code>, <code>/opportunita</code>, <code>/stato</code>.
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={test} className="rounded-xl bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700">
              Invia un messaggio di prova
            </button>
            <button onClick={unlink} className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:border-rose-300 hover:text-rose-700">
              Scollega
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            Ricevi su Telegram richiami del giorno, nuove opportunità, ribassi e annunci ritirati. Il collegamento è personale: ogni utente collega la propria chat.
          </p>
          <button onClick={link} disabled={waiting} className="inline-flex items-center gap-1.5 rounded-xl bg-[#229ED9] px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60">
            <Send className="h-4 w-4" /> {waiting ? 'In attesa di Telegram…' : 'Collega Telegram'} <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {msg && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">{msg}</p>}
    </Panel>
  );
}
