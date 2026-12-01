'use client';

import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { Panel } from '@/components/crm/ui';

interface EmailStatus {
  configured: boolean;
  provider: 'gmail' | 'smtp' | null;
  sender: string | null;
  email: string;
  enabled: boolean;
}

/** Notifiche via email (Gmail con password per le app). */
export default function EmailPanel() {
  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/email')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && d && setStatus(d))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle(enabled: boolean) {
    setBusy(true);
    const res = await fetch('/api/email', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) });
    setBusy(false);
    if (res.ok && status) {
      setStatus({ ...status, enabled });
      setMsg({ text: enabled ? 'Notifiche via email attivate: le nuove notifiche arriveranno raggruppate ogni pochi minuti.' : 'Notifiche via email disattivate.', ok: true });
    }
  }

  async function test() {
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/email', { method: 'POST' });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? { text: `Email di prova inviata a ${d.to}. Controlla anche lo spam.`, ok: true } : { text: d.error || 'Invio non riuscito', ok: false });
  }

  return (
    <Panel title="Notifiche via email" icon={Mail}>
      {!status ? (
        <p className="text-xs text-slate-500">Caricamento…</p>
      ) : !status.configured ? (
        <div className="space-y-2 text-xs text-slate-600">
          <p>L’invio email non è ancora configurato sul server.</p>
          <p>
            Serve un account Gmail con la verifica in due passaggi attiva e una <b>password per le app</b> (Account Google → Sicurezza → Password per le app). Imposta poi le
            variabili <code className="rounded bg-slate-100 px-1">GMAIL_USER</code> e <code className="rounded bg-slate-100 px-1">GMAIL_APP_PASSWORD</code>.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
            <input type="checkbox" className="mt-0.5 accent-teal-600" checked={status.enabled} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
            <span className="text-sm">
              <span className="block font-bold text-[#0B192C]">Ricevi le notifiche via email</span>
              <span className="block text-xs text-slate-500">
                Opportunità, ribassi, richiami del giorno, abbinamenti e promemoria, inviati a <b>{status.email}</b>. Più notifiche ravvicinate arrivano in un’unica email.
              </span>
            </span>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500">
              Invio tramite {status.provider === 'gmail' ? 'Gmail' : 'SMTP'}
              {status.sender ? ` (${status.sender})` : ''}
            </p>
            <button onClick={test} disabled={busy} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {busy ? 'Attendi…' : 'Invia email di prova'}
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p className={`mt-3 rounded-lg px-3 py-2 text-xs ${msg.ok ? 'bg-teal-50 text-teal-900' : 'bg-rose-50 text-rose-800'}`}>{msg.text}</p>
      )}
    </Panel>
  );
}
