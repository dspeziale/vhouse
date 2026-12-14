'use client';

import { useState } from 'react';
import { AtSign, Link2, Mail, MapPin, MessageCircle, Pencil, Phone, ShieldCheck } from 'lucide-react';
import { Panel, inputCls, phoneDigits } from '@/components/crm/ui';
import { isMobilePhone, waHref } from '@/lib/phone-links';
import { socialUrl } from '@/components/OwnerCallPanel';

export interface ContactInfo {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  phone2?: string | null;
  email: string | null;
  address: string | null;
  linkedin?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  contractIntent?: string | null;
  legalBasis: string;
  createdAt: string;
}

const FIELDS: [keyof ContactInfo, string, string][] = [
  ['firstName', 'Nome', 'text'],
  ['lastName', 'Cognome', 'text'],
  ['phone', 'Telefono', 'tel'],
  ['phone2', 'Secondo telefono', 'tel'],
  ['email', 'Email', 'email'],
  ['address', 'Indirizzo', 'text'],
  ['linkedin', 'LinkedIn (link o nome utente)', 'text'],
  ['facebook', 'Facebook (link o nome utente)', 'text'],
  ['instagram', 'Instagram (link o @nome)', 'text'],
];

/** Recapiti del contatto, modificabili: telefoni, email, indirizzo, profili social e vendita/affitto. */
export default function ContactInfoPanel({ contact, onSaved }: { contact: ContactInfo; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function start() {
    setForm(Object.fromEntries([...FIELDS.map(([k]) => [k, String(contact[k] ?? '')]), ['contractIntent', contact.contractIntent || '']]));
    setError(null);
    setEditing(true);
  }

  async function save() {
    if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) return setError('Email non valida');
    setBusy(true);
    const res = await fetch(`/api/contacts/${contact.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    setBusy(false);
    if (!res.ok) return setError('Salvataggio non riuscito');
    setEditing(false);
    onSaved();
  }

  const phones = [contact.phone, contact.phone2].filter(Boolean) as string[];
  const social = [
    contact.linkedin ? ['LinkedIn', socialUrl(contact.linkedin, 'linkedin')] : null,
    contact.facebook ? ['Facebook', socialUrl(contact.facebook, 'facebook')] : null,
    contact.instagram ? ['Instagram', socialUrl(contact.instagram, 'instagram')] : null,
  ].filter(Boolean) as [string, string][];

  return (
    <Panel
      title="Recapiti"
      icon={Phone}
      action={
        !editing ? (
          <button onClick={start} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50">
            <Pencil className="h-3.5 w-3.5" /> Modifica
          </button>
        ) : null
      }
    >
      {!editing ? (
        <>
          <div className="space-y-2">
            {phones.length ? (
              phones.map((p, i) => (
                <div key={p} className="flex gap-2">
                  <a href={`tel:${phoneDigits(p)}`} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm font-bold text-teal-700 hover:bg-teal-50">
                    <Phone className="h-4 w-4" /> {p}
                    {phones.length > 1 && <span className="text-[10px] font-semibold text-slate-400">Tel {i + 1}</span>}
                  </a>
                  {isMobilePhone(p) && (
                    <a
                      href={waHref(p)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                      title="Scrivi su WhatsApp (anche se non è nella tua rubrica)"
                    >
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </a>
                  )}
                </div>
              ))
            ) : (
              <button onClick={start} className="w-full rounded-xl border border-dashed border-amber-300 bg-amber-50 px-3 py-2.5 text-left text-xs font-semibold text-amber-800">
                Telefono non indicato: aggiungilo
              </button>
            )}
            {contact.email ? (
              <a href={`mailto:${contact.email}`} className="flex items-center gap-2 break-all rounded-xl bg-slate-50 px-3 py-2.5 text-sm font-bold text-teal-700 hover:bg-teal-50">
                <Mail className="h-4 w-4 shrink-0" /> {contact.email}
              </a>
            ) : (
              <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-400">Email non indicata</p>
            )}
            {social.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {social.map(([label, href]) => (
                  <a key={label} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-teal-50 hover:text-teal-700">
                    <Link2 className="h-3.5 w-3.5" /> {label}
                  </a>
                ))}
              </div>
            )}
          </div>
          {contact.address && (
            <p className="mt-2 flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" /> {contact.address}
            </p>
          )}
          {contact.contractIntent && (
            <p className="mt-2 text-xs text-slate-500">
              Interesse: <b className="text-[#0B192C]">{contact.contractIntent === 'LOCAZIONE' ? 'affitto' : 'vendita'}</b>
            </p>
          )}
          <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-teal-50 p-2.5 text-[11px] text-teal-900">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Base giuridica: <strong>{contact.legalBasis}</strong> · in rubrica dal {new Date(contact.createdAt).toLocaleDateString('it-IT')}
            </span>
          </p>
        </>
      ) : (
        <div className="space-y-2">
          {error && <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">{error}</p>}
          {FIELDS.map(([k, label, type]) => (
            <label key={k} className="block text-[11px] font-bold text-slate-600">
              {label}
              <input type={type} value={form[k] || ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className={`${inputCls} mt-0.5 py-2`} />
            </label>
          ))}
          <label className="block text-[11px] font-bold text-slate-600">
            Vendita o affitto
            <select value={form.contractIntent || ''} onChange={(e) => setForm({ ...form, contractIntent: e.target.value })} className={`${inputCls} mt-0.5 py-2`}>
              <option value="">Non indicato</option>
              <option value="VENDITA">Vendita</option>
              <option value="LOCAZIONE">Locazione</option>
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button onClick={() => setEditing(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600">
              Annulla
            </button>
            <button onClick={save} disabled={busy} className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50">
              <AtSign className="h-3.5 w-3.5" /> {busy ? 'Salvataggio…' : 'Salva'}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}
