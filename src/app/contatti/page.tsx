'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {
  Avatar,
  CATEGORY_ORDER,
  CategoryBadge,
  Field,
  Modal,
  PageHero,
  categoryMeta,
  eur,
  heroPrimaryBtn,
  inputCls,
  phoneDigits,
  primaryBtn,
  secondaryBtn,
} from '@/components/crm/ui';
import {
  CalendarClock,
  Check,
  Handshake,
  LayoutGrid,
  Mail,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Phone,
  Plus,
  Search,
  SearchX,
  X,
} from 'lucide-react';

interface ContactItem {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  category: string;
  zoneOfInterest: string | null;
  budgetOrPrice: number | null;
  commercialStatus: string;
  leadSource: string | null;
  nextActivityAt: string | null;
  updatedAt: string;
  _count: { deals: number; appointments: number; interactions: number };
}

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  category: 'POTENZIALE_VENDITORE',
  zoneOfInterest: '',
  budgetOrPrice: '',
  leadSource: '',
  notes: '',
};

const SORTS = [
  { value: 'recent', label: 'Aggiornati di recente' },
  { value: 'name', label: 'Nome A–Z' },
  { value: 'budget', label: 'Budget più alto' },
  { value: 'next', label: 'Prossima attività' },
];

const isBuyer = (c: string) => c === 'ACQUIRENTE' || c === 'INVESTITORE';

function ContactCard({ c }: { c: ContactItem }) {
  const next = c.nextActivityAt ? new Date(c.nextActivityAt) : null;
  return (
    <article className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-[0_16px_40px_-16px_rgba(11,25,44,0.25)]">
      <div className="flex items-start gap-3">
        <Avatar firstName={c.firstName} lastName={c.lastName} category={c.category} />
        <div className="min-w-0 flex-1">
          <Link
            href={`/contatti/${c.id}`}
            className="block truncate text-[15px] font-bold text-[#0B192C] after:absolute after:inset-0 group-hover:text-teal-700"
          >
            {c.firstName} {c.lastName}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <CategoryBadge category={c.category} />
            {c.commercialStatus && c.commercialStatus !== 'ATTIVO' && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">{c.commercialStatus}</span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5">
        <div className="min-w-0">
          <p className="text-[10px] text-slate-500">{isBuyer(c.category) ? 'Budget' : 'Valore'}</p>
          <p className="truncate text-sm font-extrabold tabular-nums text-[#0B192C]">{c.budgetOrPrice ? eur(c.budgetOrPrice) : '—'}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[10px] text-slate-500">Zona</p>
          <p className="flex items-center gap-1 truncate text-sm font-bold text-slate-800">
            {c.zoneOfInterest ? (
              <>
                <MapPin className="h-3 w-3 shrink-0 text-teal-600" />
                <span className="truncate">{c.zoneOfInterest}</span>
              </>
            ) : (
              '—'
            )}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Handshake className="h-3 w-3" /> {c._count.deals} {c._count.deals === 1 ? 'trattativa' : 'trattative'}
        </span>
        <span className="inline-flex items-center gap-1">
          <MessagesSquare className="h-3 w-3" /> {c._count.interactions} {c._count.interactions === 1 ? 'interazione' : 'interazioni'}
        </span>
        {next && (
          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
            <CalendarClock className="h-3 w-3" /> {next.toLocaleDateString('it-IT', { day: '2-digit', month: 'short' })}
          </span>
        )}
      </div>

      {/* azioni rapide: sopra il link della scheda */}
      <div className="relative z-10 mt-3 flex gap-1.5 border-t border-slate-100 pt-3">
        {c.phone ? (
          <>
            <a
              href={`tel:${phoneDigits(c.phone)}`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B192C] py-2 text-xs font-bold text-white hover:bg-teal-700"
            >
              <Phone className="h-3.5 w-3.5" /> Chiama
            </a>
            <a
              href={`https://wa.me/${phoneDigits(c.phone).replace('+', '')}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50"
              title="WhatsApp"
            >
              <MessageCircle className="h-4 w-4" />
            </a>
          </>
        ) : (
          <span className="inline-flex flex-1 items-center justify-center rounded-xl bg-slate-50 py-2 text-[11px] text-slate-400">Nessun telefono</span>
        )}
        {c.email && (
          <a
            href={`mailto:${c.email}`}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-teal-700 hover:border-teal-400 hover:bg-teal-50"
            title={c.email}
          >
            <Mail className="h-4 w-4" />
          </a>
        )}
      </div>
    </article>
  );
}

export default function ContattiPage() {
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('recent');
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [reloadKey, setReloadKey] = useState(0);

  // ricerca testuale sul server (250 ms dopo l'ultima battuta), categoria e ordinamento sul client
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      fetch(`/api/contacts?${params.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (cancelled) return;
          if (d) setContacts(d.contacts || []);
          setLoading(false);
        })
        .catch(() => !cancelled && setLoading(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, reloadKey]);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of contacts) m[c.category] = (m[c.category] || 0) + 1;
    return m;
  }, [contacts]);

  const shown = useMemo(() => {
    const list = category ? contacts.filter((c) => c.category === category) : [...contacts];
    if (sort === 'name') list.sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'it'));
    else if (sort === 'budget') list.sort((a, b) => (b.budgetOrPrice ?? -1) - (a.budgetOrPrice ?? -1));
    else if (sort === 'next')
      list.sort((a, b) => (a.nextActivityAt ? new Date(a.nextActivityAt).getTime() : Infinity) - (b.nextActivityAt ? new Date(b.nextActivityAt).getTime() : Infinity));
    return list;
  }, [contacts, category, sort]);

  async function createContact(e?: FormEvent) {
    e?.preventDefault();
    if (form.firstName.trim().length < 2 || form.lastName.trim().length < 2) {
      setError('Nome e cognome devono avere almeno 2 caratteri.');
      return;
    }
    setSaving(true);
    setError('');
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, budgetOrPrice: form.budgetOrPrice ? Number(form.budgetOrPrice) : undefined }),
    });
    setSaving(false);
    if (res.ok) {
      setShowNew(false);
      setForm(EMPTY_FORM);
      setReloadKey((k) => k + 1);
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || 'Salvataggio non riuscito: controlla i dati inseriti.');
    }
  }

  const views = [
    { value: '', label: 'Tutti', count: contacts.length, icon: LayoutGrid },
    ...CATEGORY_ORDER.map((c) => ({ value: c, label: categoryMeta(c).plural, count: counts[c] || 0, icon: categoryMeta(c).icon })),
  ];

  return (
    <AppShell title="Contatti" subtitle="Proprietari, venditori, acquirenti, investitori, collaboratori e agenzie">
      <div className="space-y-5">
        <PageHero
          eyebrow="Rubrica"
          title={`${contacts.length.toLocaleString('it-IT')} contatti`}
          subtitle="Chiama, scrivi o apri la scheda per proposte, trattative e storico."
          actions={
            <button onClick={() => setShowNew(true)} className={heroPrimaryBtn}>
              <Plus className="h-4 w-4" /> Nuovo contatto
            </button>
          }
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-teal-300" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cerca per nome, email o zona…"
              className="w-full rounded-2xl border border-white/10 bg-white/10 py-3.5 pl-12 pr-10 text-[15px] font-medium text-white placeholder:text-slate-400 backdrop-blur focus:border-teal-400 focus:bg-white/15 focus:outline-none"
            />
            {q && (
              <button onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-300 hover:bg-white/10" title="Cancella">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
            {views.map((v) => {
              const active = category === v.value;
              return (
                <button
                  key={v.value || 'all'}
                  onClick={() => setCategory(v.value)}
                  className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2 text-sm font-bold transition ${
                    active
                      ? 'border-teal-400 bg-teal-500 text-white shadow-[0_8px_24px_-8px_rgba(20,184,166,0.8)]'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:border-white/25 hover:bg-white/10'
                  }`}
                >
                  <v.icon className={`h-4 w-4 ${active ? '' : 'text-teal-300'}`} />
                  {v.label}
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${active ? 'bg-white text-teal-700' : 'bg-white/15 text-white'}`}>
                    {v.count}
                  </span>
                </button>
              );
            })}
          </div>
        </PageHero>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500">
            <span className="text-2xl font-extrabold tabular-nums tracking-tight text-[#0B192C]">{loading ? '…' : shown.length}</span>{' '}
            {category ? categoryMeta(category).plural.toLowerCase() : 'contatti'}
          </p>
          <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1.5 pl-3 pr-1.5 text-xs text-slate-500 shadow-xs">
            Ordina per
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-bold text-[#0B192C] focus:outline-none">
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-52 animate-pulse rounded-2xl bg-slate-200/80" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <SearchX className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-3 text-sm font-bold text-[#0B192C]">{contacts.length === 0 && !q ? 'La rubrica è vuota' : 'Nessun contatto trovato'}</p>
            <p className="mt-1 text-xs text-slate-500">
              {contacts.length === 0 && !q
                ? 'Aggiungi il primo contatto, oppure salvalo dalla scheda di un immobile con “Salva in rubrica”.'
                : 'Prova un’altra ricerca o un’altra categoria.'}
            </p>
            <button onClick={() => setShowNew(true)} className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-bold text-white hover:bg-teal-700">
              <Plus className="h-3.5 w-3.5" /> Nuovo contatto
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((c) => (
              <ContactCard key={c.id} c={c} />
            ))}
          </div>
        )}
      </div>

      {showNew && (
        <Modal
          title="Nuovo contatto"
          subtitle="Scegli la categoria: per acquirenti e investitori viene creato anche il profilo di ricerca."
          onClose={() => setShowNew(false)}
          footer={
            <>
              <button type="button" onClick={() => setShowNew(false)} className={secondaryBtn}>
                Annulla
              </button>
              <button type="button" onClick={() => createContact()} disabled={saving} className={primaryBtn}>
                {saving ? 'Salvataggio…' : 'Salva contatto'}
              </button>
            </>
          }
        >
          <form onSubmit={createContact} className="space-y-4">
            <div>
              <span className="mb-1.5 block text-xs font-bold text-slate-700">Categoria</span>
              <div className="grid grid-cols-2 gap-1.5">
                {CATEGORY_ORDER.map((c) => {
                  const m = categoryMeta(c);
                  const active = form.category === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setForm({ ...form, category: c })}
                      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition ${
                        active ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 text-slate-700 hover:border-teal-500'
                      }`}
                    >
                      {active ? <Check className="h-3.5 w-3.5 shrink-0" /> : <m.icon className="h-3.5 w-3.5 shrink-0 text-teal-600" />}
                      <span className="truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nome">
                <input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Cognome">
                <input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Telefono">
                <input inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} placeholder="333 123 4567" />
              </Field>
              <Field label="Email">
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={isBuyer(form.category) ? 'Budget massimo' : 'Valore / prezzo atteso'}>
                <input
                  inputMode="numeric"
                  value={form.budgetOrPrice ? Number(form.budgetOrPrice).toLocaleString('it-IT') : ''}
                  onChange={(e) => setForm({ ...form, budgetOrPrice: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                  className={inputCls}
                  placeholder="€"
                />
              </Field>
              <Field label="Come ci ha conosciuto">
                <input value={form.leadSource} onChange={(e) => setForm({ ...form, leadSource: e.target.value })} className={inputCls} placeholder="Passaparola, portale…" />
              </Field>
            </div>
            <Field label={isBuyer(form.category) ? 'Zone di interesse' : 'Zona dell’immobile'} hint={isBuyer(form.category) ? 'Separate da virgola: Prati, Monteverde' : undefined}>
              <input value={form.zoneOfInterest} onChange={(e) => setForm({ ...form, zoneOfInterest: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Note">
              <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} placeholder="Esigenze, orari preferiti per essere contattato…" />
            </Field>
            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
          </form>
        </Modal>
      )}
    </AppShell>
  );
}
