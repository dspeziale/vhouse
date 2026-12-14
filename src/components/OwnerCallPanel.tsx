'use client';

import { useState } from 'react';
import Link from 'next/link';
import { isMobilePhone, waHref } from '@/lib/phone-links';
import { AtSign, History, IdCard, Link2, PhoneCall, PhoneMissed, PhoneOff, Plus, UserRound } from 'lucide-react';

export interface OwnerInteraction {
  id: string;
  channel: string;
  outcome: string | null;
  summary: string;
  phoneNumber: string | null;
  occurredAt: string;
}

export interface OwnerContactInfo {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  phone2: string | null;
  email?: string | null;
  linkedin?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  rating: string | null;
  callStatus: string | null;
  motivation: string | null;
  lastContactedAt: string | null;
  nextActivityAt: string | null;
  interactions: OwnerInteraction[];
}

export const CALL_STATUS_META: Record<string, { label: string; tone: string }> = {
  DA_CONTATTARE: { label: 'Da contattare', tone: 'bg-white/15 text-white' },
  CONTATTATO: { label: 'Contattato', tone: 'bg-sky-400 text-sky-950' },
  INTERESSATO: { label: 'Interessato', tone: 'bg-emerald-400 text-emerald-950' },
  APPUNTAMENTO: { label: 'Appuntamento fissato', tone: 'bg-emerald-400 text-emerald-950' },
  RICHIAMARE: { label: 'Da richiamare', tone: 'bg-amber-400 text-amber-950' },
  NON_RISPONDE: { label: 'Non risponde', tone: 'bg-orange-400 text-orange-950' },
  NON_INTERESSATO: { label: 'Non interessato', tone: 'bg-rose-400 text-rose-950' },
  NUMERO_ERRATO: { label: 'Numero errato', tone: 'bg-slate-400 text-slate-950' },
};

const OUTCOMES: [string, string][] = [
  ['NON_RISPONDE', 'Non risponde'],
  ['CONTATTATO', 'Contattato'],
  ['INTERESSATO', 'Interessato'],
  ['APPUNTAMENTO', 'Appuntamento'],
  ['RICHIAMARE', 'Da richiamare'],
  ['NON_INTERESSATO', 'Non interessato'],
  ['NUMERO_ERRATO', 'Numero errato'],
];

export const RATING_INFO: Record<string, { label: string; freq: string; tone: string }> = {
  A: { label: 'Caldo', freq: 'richiamo ogni settimana', tone: 'bg-rose-500 text-white' },
  B: { label: 'Tiepido', freq: 'richiamo ogni mese', tone: 'bg-amber-500 text-white' },
  C: { label: 'Indeciso', freq: 'richiamo ogni 2 mesi', tone: 'bg-sky-500 text-white' },
  D: { label: 'Freddo', freq: 'richiamo ogni 3 mesi', tone: 'bg-slate-500 text-white' },
};

const MOTIVATION_LABEL: Record<string, string> = { FORTE: 'Motivazione forte', MEDIA: 'Motivazione media', DEBOLE: 'Motivazione debole', NESSUNA: 'Nessuna motivazione' };

const fmt = (s: string) => new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' });
const fmtTime = (s: string) => new Date(s).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const digits = (p: string | null | undefined) => (p || '').replace(/\D/g, '').slice(-9);
const pretty = (p: string) => p.replace(/^\+39/, '');

/** Telefoni dell'immobile: tel 1 = numero principale, poi gli altri (prima i privati). */
export function phonesOf(advertiserPhone: string | null, otherPhones: string | null, owner: OwnerContactInfo | null): string[] {
  const others = (otherPhones || '')
    .split(/[,;]\s*/)
    .map((x) => x.trim())
    .filter(Boolean)
    .sort((a, b) => Number(/\(A\)/i.test(a)) - Number(/\(A\)/i.test(b)))
    .map((x) => x.replace(/\(.*?\)/g, '').trim());
  const all = [advertiserPhone, owner?.phone, owner?.phone2, ...others].filter(Boolean) as string[];
  const seen = new Set<string>();
  return all.filter((p) => {
    const k = digits(p);
    if (k.length < 6 || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Testata "stato contatto" della scheda: esito dell'ultima chiamata con la data, tentativi per ogni numero
 * (tel 1, tel 2…), classe A–D con la frequenza dei richiami, motivazione e prossimo richiamo. Da qui si registra una chiamata.
 */
export default function OwnerCallPanel({
  propertyId,
  advertiserName,
  advertiserPhone,
  otherPhones,
  owner,
  onUpdated,
}: {
  propertyId: string;
  advertiserName: string | null;
  advertiserPhone: string | null;
  otherPhones: string | null;
  owner: OwnerContactInfo | null;
  onUpdated: (owner: OwnerContactInfo) => void;
}) {
  const phones = phonesOf(advertiserPhone, otherPhones, owner);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(phones[0] || '');
  const [outcome, setOutcome] = useState('');
  const [note, setNote] = useState('');
  const [rating, setRating] = useState(owner?.rating || '');
  const [motivation, setMotivation] = useState(owner?.motivation || '');
  const [nextAt, setNextAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [form, setForm] = useState({
    firstName: owner?.firstName || advertiserName?.split(' ')[0] || '',
    lastName: owner?.lastName || advertiserName?.split(' ').slice(1).join(' ') || '',
    phone: owner?.phone || advertiserPhone || '',
    phone2: owner?.phone2 || '',
    email: owner?.email || '',
    linkedin: owner?.linkedin || '',
    facebook: owner?.facebook || '',
    instagram: owner?.instagram || '',
  });

  async function saveData() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/properties/${propertyId}/owner`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || 'Salvataggio non riuscito');
    onUpdated(d.owner);
    setDataOpen(false);
  }

  const social = [
    owner?.email ? { href: `mailto:${owner.email}`, label: owner.email, icon: AtSign } : null,
    owner?.linkedin ? { href: socialUrl(owner.linkedin, 'linkedin'), label: 'LinkedIn', icon: Link2 } : null,
    owner?.facebook ? { href: socialUrl(owner.facebook, 'facebook'), label: 'Facebook', icon: Link2 } : null,
    owner?.instagram ? { href: socialUrl(owner.instagram, 'instagram'), label: 'Instagram', icon: Link2 } : null,
  ].filter(Boolean) as { href: string; label: string; icon: typeof AtSign }[];

  const calls = (owner?.interactions || []).filter((i) => i.channel === 'TELEFONO');
  const status = CALL_STATUS_META[owner?.callStatus || 'DA_CONTATTARE'] || CALL_STATUS_META.DA_CONTATTARE;
  const r = owner?.rating ? RATING_INFO[owner.rating] : null;

  async function save(extra?: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = extra || {
      outcome: outcome || undefined,
      phone: phone || undefined,
      note: note.trim() || undefined,
      rating: rating || null,
      motivation: motivation || null,
      ...(nextAt ? { nextAt: new Date(`${nextAt}T09:00:00`).toISOString() } : {}),
    };
    const res = await fetch(`/api/properties/${propertyId}/calls`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || 'Salvataggio non riuscito');
    onUpdated(d.owner);
    setOpen(false);
    setOutcome('');
    setNote('');
    setNextAt('');
  }

  return (
    <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Stato contatto</span>
        <span className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${status.tone}`}>
          {status.label}
          {owner?.lastContactedAt ? ` · ${fmt(owner.lastContactedAt)}` : ''}
        </span>
        {r ? (
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${r.tone}`} title={r.freq}>
            Classe {owner!.rating} · {r.label} · {r.freq}
          </span>
        ) : (
          <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-300">Classe non assegnata</span>
        )}
        {owner?.motivation && <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-200">{MOTIVATION_LABEL[owner.motivation]}</span>}
        {owner?.nextActivityAt && <span className="rounded-md bg-teal-400/20 px-2 py-0.5 text-[11px] font-bold text-teal-100">Prossimo richiamo {fmt(owner.nextActivityAt)}</span>}
        <span className="ml-auto flex items-center gap-1.5">
          {owner && (
            <Link href={`/contatti/${owner.id}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white">
              <UserRound className="h-3.5 w-3.5" /> {`${owner.firstName} ${owner.lastName}`.trim() || advertiserName || 'Scheda contatto'}
            </Link>
          )}
          <button onClick={() => setDataOpen((o) => !o)} className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/10">
            <IdCard className="h-3.5 w-3.5" /> Dati
          </button>
          <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-[#0B192C] hover:bg-teal-50">
            <Plus className="h-3.5 w-3.5" /> Registra chiamata
          </button>
        </span>
      </div>

      {social.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {social.map((x) => (
            <a key={x.label} href={x.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-100 hover:bg-white/20">
              <x.icon className="h-3 w-3" /> {x.label}
            </a>
          ))}
        </div>
      )}
      {phones.length === 0 && !dataOpen && (
        <p className="mt-2 text-[11px] text-amber-200">Nessun telefono nell’annuncio: aggiungilo da “Dati”.</p>
      )}
      {dataOpen && (
        <div className="mt-3 space-y-2 rounded-xl bg-white p-3 text-[#0B192C]">
          {error && <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">{error}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['firstName', 'Nome'],
                ['lastName', 'Cognome'],
                ['phone', 'Telefono (Tel 1)'],
                ['phone2', 'Secondo telefono (Tel 2)'],
                ['email', 'Email'],
                ['linkedin', 'LinkedIn (link o nome utente)'],
                ['facebook', 'Facebook (link o nome utente)'],
                ['instagram', 'Instagram (link o @nome)'],
              ] as [keyof typeof form, string][]
            ).map(([k, label]) => (
              <label key={k} className="text-[11px] font-bold text-slate-600">
                {label}
                <input
                  value={form[k]}
                  type={k === 'email' ? 'email' : k.startsWith('phone') ? 'tel' : 'text'}
                  onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                  className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-sm font-normal"
                />
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDataOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600">
              Annulla
            </button>
            <button onClick={saveData} disabled={busy} className="rounded-lg bg-teal-600 px-3 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50">
              {busy ? 'Salvataggio…' : 'Salva dati'}
            </button>
          </div>
        </div>
      )}

      {/* tentativi per numero */}
      {phones.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {phones.map((p, i) => {
            const mine = calls.filter((c) => digits(c.phoneNumber) === digits(p));
            const last = mine[0];
            const lastMeta = last?.outcome ? CALL_STATUS_META[last.outcome] : null;
            return (
              <span key={p} className="flex gap-1">
              <a href={`tel:${p}`} className="group flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B192C]/40 px-2.5 py-1.5 hover:border-white/30" title="Chiama">
                {last?.outcome === 'NON_RISPONDE' ? (
                  <PhoneMissed className="h-3.5 w-3.5 text-orange-300" />
                ) : last?.outcome === 'NUMERO_ERRATO' ? (
                  <PhoneOff className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <PhoneCall className="h-3.5 w-3.5 text-teal-300" />
                )}
                <span className="text-[11px] leading-tight">
                  <b className="text-white">Tel {i + 1}</b> <span className="tabular-nums text-slate-200">{pretty(p)}</span>
                  <span className="block text-[10px] text-slate-400">
                    {mine.length ? `${mine.length} ${mine.length === 1 ? 'chiamata' : 'chiamate'} · ultima ${fmt(last.occurredAt)}${lastMeta ? ` · ${lastMeta.label.toLowerCase()}` : ''}` : 'mai chiamato'}
                  </span>
                </span>
              </a>
              {isMobilePhone(p) && (
                <a
                  href={waHref(p)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center rounded-xl border border-white/10 bg-emerald-500/15 px-2 text-[11px] font-bold text-emerald-200 hover:border-white/30"
                  title="Scrivi su WhatsApp (anche se non è nella tua rubrica)"
                >
                  WhatsApp
                </a>
              )}
              </span>
            );
          })}
        </div>
      )}

      {open && (
        <div className="mt-3 space-y-3 rounded-xl bg-white p-3 text-[#0B192C]">
          {error && <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">{error}</p>}
          <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
            <label className="text-xs font-bold text-slate-600">
              Numero chiamato
              <select value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-sm">
                {phones.map((p, i) => (
                  <option key={p} value={p}>
                    Tel {i + 1} · {pretty(p)}
                  </option>
                ))}
                {!phones.length && <option value="">Nessun numero</option>}
              </select>
            </label>
            <div>
              <p className="text-xs font-bold text-slate-600">Esito</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {OUTCOMES.map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setOutcome(v)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${outcome === v ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs font-bold text-slate-600">
              Classe
              <select value={rating} onChange={(e) => setRating(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-sm">
                <option value="">—</option>
                {Object.entries(RATING_INFO).map(([k, v]) => (
                  <option key={k} value={k}>
                    {k} · {v.label} ({v.freq})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Motivazione
              <select value={motivation} onChange={(e) => setMotivation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-sm">
                <option value="">—</option>
                {Object.entries(MOTIVATION_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Prossimo richiamo (facoltativo)
              <input type="date" value={nextAt} onChange={(e) => setNextAt(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-sm" />
            </label>
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Note: cosa ha detto, quando richiamare, motivazione…"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm"
          />
          <p className="text-[11px] text-slate-500">
            Senza data, il prossimo richiamo si calcola dalla classe; se non risponde si riprova domani.
          </p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600">
              Annulla
            </button>
            <button
              onClick={() => save()}
              disabled={busy || (!outcome && rating === (owner?.rating || '') && motivation === (owner?.motivation || '') && !nextAt)}
              className="rounded-lg bg-teal-600 px-3 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {busy ? 'Salvataggio…' : outcome ? 'Salva chiamata' : 'Salva'}
            </button>
          </div>
        </div>
      )}

      {calls.length > 0 && (
        <div className="mt-2">
          <button onClick={() => setShowHistory((s) => !s)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white">
            <History className="h-3 w-3" /> {showHistory ? 'Nascondi' : 'Mostra'} lo storico ({calls.length})
          </button>
          {showHistory && (
            <ul className="mt-1.5 space-y-1">
              {calls.map((c) => {
                const idx = phones.findIndex((p) => digits(p) === digits(c.phoneNumber));
                return (
                  <li key={c.id} className="flex flex-wrap gap-x-2 text-[11px] text-slate-300">
                    <span className="tabular-nums text-slate-400">{fmtTime(c.occurredAt)}</span>
                    {idx >= 0 && <span className="font-bold text-white">Tel {idx + 1}</span>}
                    <span className="font-semibold">{CALL_STATUS_META[c.outcome || '']?.label || c.outcome}</span>
                    {c.summary && c.summary !== CALL_STATUS_META[c.outcome || '']?.label && <span className="text-slate-400">— {c.summary}</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Link al profilo social da un link completo o da un nome utente (@nome). */
export function socialUrl(v: string, kind: 'linkedin' | 'facebook' | 'instagram'): string {
  const t = v.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(www\.|[a-z]+\.com\/)/i.test(t)) return `https://${t}`;
  const user = t.replace(/^@/, '');
  if (kind === 'linkedin') return `https://www.linkedin.com/in/${encodeURIComponent(user)}`;
  if (kind === 'facebook') return `https://www.facebook.com/${encodeURIComponent(user)}`;
  return `https://www.instagram.com/${encodeURIComponent(user)}`;
}
