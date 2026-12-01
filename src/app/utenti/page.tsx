'use client';

import { useEffect, useState, type FormEvent } from 'react';
import AppShell from '@/components/AppShell';
import DataTable, { type Column } from '@/components/DataTable';
import { Field, Modal, PageHero, Panel, heroPrimaryBtn, inputCls, primaryBtn, secondaryBtn } from '@/components/crm/ui';
import { KeyRound, Pencil, Plus, Search, ShieldAlert, Trash2, UserCheck, UserX, Users } from 'lucide-react';

type Role = 'ADMIN' | 'AGENT' | 'ANALYST';

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  telegramUsername: string | null;
  telegramLinkedAt: string | null;
}

const ROLE_META: Record<Role, { label: string; desc: string; tone: string }> = {
  ADMIN: { label: 'Amministratore', desc: 'Tutto, compresi utenti, fonti e manutenzione.', tone: 'bg-rose-50 text-rose-700 ring-rose-200' },
  AGENT: { label: 'Agente', desc: 'Immobili, CRM, contatti, agenda e import.', tone: 'bg-teal-50 text-teal-700 ring-teal-200' },
  ANALYST: { label: 'Analista', desc: 'Consultazione di immobili e analisi di mercato.', tone: 'bg-sky-50 text-sky-700 ring-sky-200' },
};

const fmtDate = (s: string | null) =>
  s ? new Date(s).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

/** Password casuale leggibile (senza caratteri ambigui) per i reset. */
function randomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(12);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join('');
}

type Editing = { mode: 'create' } | { mode: 'edit'; user: UserRow } | { mode: 'password'; user: UserRow } | { mode: 'delete'; user: UserRow };

export default function UtentiPage() {
  const [me, setMe] = useState<{ userId: string; role: string } | null | undefined>(undefined);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const [emailReady, setEmailReady] = useState(false);
  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setMe(d?.user ?? null))
      .catch(() => setMe(null));
    fetch('/api/email')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setEmailReady(Boolean(d?.configured)))
      .catch(() => {});
  }, []);

  const reload = (text: string, tone: 'ok' | 'err' = 'ok') => {
    setMsg({ text, tone });
    setReloadKey((k) => k + 1);
  };

  async function toggleActive(u: UserRow) {
    const res = await fetch(`/api/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg({ text: d.error || 'Operazione non riuscita', tone: 'err' });
    reload(u.isActive ? `${u.name} disattivato: non può più accedere.` : `${u.name} riattivato.`);
  }

  const columns: Column<UserRow>[] = [
    {
      key: 'name',
      label: 'Utente',
      sortable: true,
      render: (u) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-extrabold ${u.isActive ? 'bg-[#0B192C] text-white' : 'bg-slate-200 text-slate-500'}`}>
            {u.name
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase())
              .join('')}
          </span>
          <div className="min-w-0">
            <p className="truncate font-bold text-[#0B192C]">
              {u.name}
              {me?.userId === u.id && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">tu</span>}
            </p>
            <p className="truncate text-xs text-slate-500">{u.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Ruolo',
      sortable: true,
      render: (u) => <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 ${ROLE_META[u.role].tone}`}>{ROLE_META[u.role].label}</span>,
    },
    {
      key: 'isActive',
      label: 'Stato',
      sortable: true,
      render: (u) =>
        u.isActive ? (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Attivo
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> Disattivato
          </span>
        ),
    },
    { key: 'telegram', label: 'Telegram', render: (u) => <span className="text-xs text-slate-600">{u.telegramLinkedAt ? `@${u.telegramUsername || 'collegato'}` : '—'}</span> },
    { key: 'lastLoginAt', label: 'Ultimo accesso', sortable: true, render: (u) => <span className="text-xs tabular-nums text-slate-600">{fmtDate(u.lastLoginAt)}</span> },
    { key: 'createdAt', label: 'Creato il', sortable: true, render: (u) => <span className="text-xs tabular-nums text-slate-600">{fmtDate(u.createdAt)}</span> },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (u) => {
        const self = me?.userId === u.id;
        const btn = 'rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0B192C] disabled:cursor-not-allowed disabled:opacity-30';
        return (
          <div className="flex justify-end gap-0.5">
            <button className={btn} title="Modifica" onClick={() => setEditing({ mode: 'edit', user: u })}>
              <Pencil className="h-4 w-4" />
            </button>
            <button className={btn} title="Reimposta password" onClick={() => setEditing({ mode: 'password', user: u })}>
              <KeyRound className="h-4 w-4" />
            </button>
            <button className={btn} title={u.isActive ? 'Disattiva' : 'Riattiva'} disabled={self} onClick={() => toggleActive(u)}>
              {u.isActive ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
            </button>
            <button className={`${btn} hover:!bg-rose-50 hover:!text-rose-600`} title="Elimina" disabled={self} onClick={() => setEditing({ mode: 'delete', user: u })}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        );
      },
    },
  ];

  if (me === undefined) return <AppShell title="Utenti">{null}</AppShell>;

  if (!me || me.role !== 'ADMIN') {
    return (
      <AppShell title="Utenti" subtitle="Gestione degli accessi">
        <Panel title="Accesso riservato" icon={ShieldAlert}>
          <p className="text-sm text-slate-600">La gestione degli utenti è disponibile solo per gli amministratori.</p>
        </Panel>
      </AppShell>
    );
  }

  const tiles: [string, number | undefined][] = [
    ['Utenti', counts.total],
    ['Attivi', counts.active],
    ['Amministratori', counts.ADMIN],
    ['Agenti', counts.AGENT],
    ['Analisti', counts.ANALYST],
  ];

  return (
    <AppShell title="Utenti" subtitle="Accessi, ruoli e password">
      <div className="space-y-6">
        <PageHero
          eyebrow="Sistema"
          title="Utenti e accessi"
          subtitle="Crea gli account del team, assegna i ruoli, reimposta le password e disattiva chi non deve più entrare."
          actions={
            <button className={heroPrimaryBtn} onClick={() => setEditing({ mode: 'create' })}>
              <Plus className="h-4 w-4" /> Nuovo utente
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {tiles.map(([label, n]) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
                <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{n ?? 0}</p>
              </div>
            ))}
          </div>
        </PageHero>

        {msg && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${msg.tone === 'ok' ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}
          >
            <span>{msg.text}</span>
            <button onClick={() => setMsg(null)} className="font-bold">
              ✕
            </button>
          </div>
        )}

        <Panel title="Elenco utenti" icon={Users}>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className={`${inputCls} pl-9`} placeholder="Cerca per nome o email" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className={`${inputCls} sm:w-48`} value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">Tutti i ruoli</option>
              {(Object.keys(ROLE_META) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_META[r].label}
                </option>
              ))}
            </select>
            <select className={`${inputCls} sm:w-44`} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Attivi e disattivati</option>
              <option value="active">Solo attivi</option>
              <option value="inactive">Solo disattivati</option>
            </select>
          </div>
          <DataTable<UserRow>
            endpoint="/api/users"
            params={{ q: q.trim() || undefined, role: role || undefined, status: status || undefined }}
            columns={columns}
            rowKey={(u) => u.id}
            defaultSort={{ key: 'createdAt', dir: 'desc' }}
            emptyText="Nessun utente con questi filtri"
            reloadKey={reloadKey}
            onData={(d) => setCounts((d.counts as Record<string, number>) || {})}
          />
        </Panel>
      </div>

      {editing?.mode === 'create' && <UserForm emailReady={emailReady} onClose={() => setEditing(null)} onDone={(t) => (setEditing(null), reload(t))} />}
      {editing?.mode === 'edit' && (
        <UserForm user={editing.user} self={me.userId === editing.user.id} onClose={() => setEditing(null)} onDone={(t) => (setEditing(null), reload(t))} />
      )}
      {editing?.mode === 'password' && <PasswordForm emailReady={emailReady} user={editing.user} onClose={() => setEditing(null)} onDone={(t) => (setEditing(null), reload(t))} />}
      {editing?.mode === 'delete' && (
        <DeleteConfirm
          user={editing.user}
          onClose={() => setEditing(null)}
          onDone={(t, tone) => {
            setEditing(null);
            reload(t, tone);
          }}
        />
      )}
    </AppShell>
  );
}

function emailNote(d: { emailSent?: boolean; emailError?: string }): string {
  if (d.emailSent) return ' Credenziali inviate via email.';
  if (d.emailSent === false) return ` Email non inviata: ${d.emailError || 'errore'}. Comunicale tu.`;
  return '';
}

function EmailCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" className="accent-teal-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      Invia email e password all’utente via email
    </label>
  );
}

function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{text}</p>;
}

function UserForm({
  user,
  self = false,
  emailReady = false,
  onClose,
  onDone,
}: {
  user?: UserRow;
  self?: boolean;
  emailReady?: boolean;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [notify, setNotify] = useState(emailReady);
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [role, setRole] = useState<Role>(user?.role || 'AGENT');
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [password, setPassword] = useState('');
  const [unlinkTelegram, setUnlinkTelegram] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError('Il nome deve avere almeno 2 caratteri.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Email non valida.');
    if (!user && password.length < 8) return setError('La password deve avere almeno 8 caratteri.');
    setBusy(true);
    const body = user
      ? { name: name.trim(), email: email.trim(), role, isActive, ...(unlinkTelegram ? { unlinkTelegram: true } : {}) }
      : { name: name.trim(), email: email.trim(), role, isActive, password, sendEmail: emailReady && notify };
    const res = await fetch(user ? `/api/users/${user.id}` : '/api/users', {
      method: user ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || 'Salvataggio non riuscito');
    onDone(user ? `Utente ${name.trim()} aggiornato.` : `Utente ${name.trim()} creato.${emailNote(d) || ' Comunicagli email e password.'}`);
  }

  return (
    <Modal
      title={user ? 'Modifica utente' : 'Nuovo utente'}
      subtitle={user ? user.email : 'L’utente potrà accedere subito con email e password.'}
      onClose={onClose}
      footer={
        <>
          <button className={secondaryBtn} onClick={onClose}>
            Annulla
          </button>
          <button className={primaryBtn} disabled={busy} onClick={() => submit()}>
            {busy ? 'Salvataggio…' : user ? 'Salva modifiche' : 'Crea utente'}
          </button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <ErrorBox text={error} />
        <Field label="Nome e cognome">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Email (usata per l’accesso)">
          <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </Field>
        {!user && (
          <Field label="Password iniziale" hint="Almeno 8 caratteri. Potrai reimpostarla in qualsiasi momento.">
            <div className="flex gap-2">
              <input className={`${inputCls} font-mono`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              <button type="button" className={secondaryBtn} onClick={() => setPassword(randomPassword())}>
                Genera
              </button>
            </div>
          </Field>
        )}
        {!user && emailReady && <EmailCheckbox checked={notify} onChange={setNotify} />}
        <div>
          <span className="mb-1 block text-xs font-bold text-slate-700">Ruolo</span>
          <div className="grid gap-2">
            {(Object.keys(ROLE_META) as Role[]).map((r) => (
              <label
                key={r}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${role === r ? 'border-teal-600 bg-teal-50/60' : 'border-slate-200 hover:bg-slate-50'} ${self && r !== 'ADMIN' ? 'cursor-not-allowed opacity-40' : ''}`}
              >
                <input type="radio" className="mt-0.5 accent-teal-600" checked={role === r} disabled={self && r !== 'ADMIN'} onChange={() => setRole(r)} />
                <span>
                  <span className="block text-sm font-bold text-[#0B192C]">{ROLE_META[r].label}</span>
                  <span className="block text-xs text-slate-500">{ROLE_META[r].desc}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <label className={`flex items-center gap-2 text-sm text-slate-700 ${self ? 'opacity-40' : ''}`}>
          <input type="checkbox" className="accent-teal-600" checked={isActive} disabled={self} onChange={(e) => setIsActive(e.target.checked)} />
          Account attivo (può accedere)
        </label>
        {user?.telegramLinkedAt && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" className="accent-teal-600" checked={unlinkTelegram} onChange={(e) => setUnlinkTelegram(e.target.checked)} />
            Scollega Telegram (@{user.telegramUsername || 'chat collegata'})
          </label>
        )}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

function PasswordForm({ user, emailReady = false, onClose, onDone }: { user: UserRow; emailReady?: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [password, setPassword] = useState('');
  const [notify, setNotify] = useState(emailReady);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (password.length < 8) return setError('La password deve avere almeno 8 caratteri.');
    setBusy(true);
    const res = await fetch(`/api/users/${user.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, sendEmail: emailReady && notify }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || 'Operazione non riuscita');
    onDone(`Password di ${user.name} reimpostata.${emailNote(d)}`);
  }

  return (
    <Modal
      title="Reimposta password"
      subtitle={`${user.name} · ${user.email}`}
      onClose={onClose}
      footer={
        <>
          <button className={secondaryBtn} onClick={onClose}>
            Annulla
          </button>
          <button className={primaryBtn} disabled={busy} onClick={submit}>
            {busy ? 'Salvataggio…' : 'Imposta password'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorBox text={error} />
        <Field label="Nuova password" hint="Almeno 8 caratteri. Copiala prima di salvare: non sarà più visibile.">
          <div className="flex gap-2">
            <input className={`${inputCls} font-mono`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus />
            <button type="button" className={secondaryBtn} onClick={() => setPassword(randomPassword())}>
              Genera
            </button>
          </div>
        </Field>
        {emailReady && <EmailCheckbox checked={notify} onChange={setNotify} />}
      </div>
    </Modal>
  );
}

function DeleteConfirm({ user, onClose, onDone }: { user: UserRow; onClose: () => void; onDone: (msg: string, tone: 'ok' | 'err') => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    const res = await fetch(`/api/users/${user.id}`, { method: 'DELETE' });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || 'Eliminazione non riuscita');
    onDone(
      d.deleted
        ? `Utente ${user.name} eliminato.`
        : `${user.name} ha dati collegati (appuntamenti, trattative o attività): l’account è stato disattivato per non perdere lo storico.`,
      'ok'
    );
  }

  return (
    <Modal
      title="Eliminare l’utente?"
      subtitle={`${user.name} · ${user.email}`}
      onClose={onClose}
      footer={
        <>
          <button className={secondaryBtn} onClick={onClose}>
            Annulla
          </button>
          <button className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50" disabled={busy} onClick={confirm}>
            {busy ? 'Eliminazione…' : 'Elimina'}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <ErrorBox text={error} />
        <p>L’utente non potrà più accedere. Ricerche salvate, preferiti e notifiche personali vengono cancellati.</p>
        <p>Se ha appuntamenti, trattative, attività o interazioni registrate, l’account viene disattivato invece che eliminato, così lo storico resta.</p>
      </div>
    </Modal>
  );
}
