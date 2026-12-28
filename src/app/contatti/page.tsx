'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { waHref } from '@/lib/phone-links';
import AppShell from '@/components/AppShell';
import { SELLER_TYPES, SELLER_TYPE_LABEL, type SellerType } from '@/lib/seller-type-labels';
import ContactImportModal from '@/components/crm/ContactImportModal';
import WhatsAppGroupModal from '@/components/crm/WhatsAppGroupModal';
import {
  Avatar,
  CATEGORY_ORDER,
  CategoryBadge,
  Field,
  Modal,
  PageHero,
  RatingBadge,
  categoryMeta,
  eur,
  recallLabel,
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
  Upload,
  Megaphone,
  Briefcase,
  UserRound,
  Users,
  BellRing,
  AlarmClock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface ContactItem {
  id: string;
  firstName: string;
  lastName: string;
  contractIntent?: string | null;
  sellerType?: string | null;
  phone: string | null;
  email: string | null;
  category: string;
  zoneOfInterest: string | null;
  budgetOrPrice: number | null;
  commercialStatus: string;
  leadSource: string | null;
  nextActivityAt: string | null;
  rating: string | null;
  address: string | null;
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
  rating: '',
  address: '',
};

const SORTS = [
  { value: 'nextActivityAt:asc', label: 'Prossimo richiamo' },
  { value: 'updatedAt:desc', label: 'Aggiornati di recente' },
  { value: 'name:asc', label: 'Nome A–Z' },
  { value: 'rating:asc', label: 'Classe A → D' },
  { value: 'budgetOrPrice:desc', label: 'Budget più alto' },
];

const PAGE_SIZE = 24;

const GROUPS = [
  { value: '', label: 'Tutti', icon: LayoutGrid, cats: [] as string[] },
  { value: 'venditori', label: 'Venditori', icon: Briefcase, cats: ['PROPRIETARIO', 'POTENZIALE_VENDITORE'] },
  { value: 'acquirenti', label: 'Acquirenti', icon: UserRound, cats: ['ACQUIRENTE', 'INVESTITORE'] },
  { value: 'segnalatori', label: 'Segnalatori', icon: Megaphone, cats: ['SEGNALATORE'] },
  { value: 'altri', label: 'Agenzie e collaboratori', icon: Users, cats: ['COLLABORATORE', 'AGENZIA'] },
];

const IMPORT_DEFAULT: Record<string, string> = { venditori: 'POTENZIALE_VENDITORE', acquirenti: 'ACQUIRENTE', segnalatori: 'SEGNALATORE' };

const isBuyer = (c: string) => c === 'ACQUIRENTE' || c === 'INVESTITORE';

function ContactCard({ c, now, onRate }: { c: ContactItem; now: number; onRate: (id: string, rating: string | null) => void }) {
  const recall = recallLabel(c.nextActivityAt, now);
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
            <RatingBadge rating={c.rating} />
            <CategoryBadge category={c.category} />
            {c.contractIntent && (
              <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${c.contractIntent === 'LOCAZIONE' ? 'bg-indigo-50 text-indigo-700' : 'bg-teal-50 text-teal-700'}`}>
                {c.contractIntent === 'LOCAZIONE' ? 'Locazione' : 'Vendita'}
              </span>
            )}
            {c.sellerType && c.sellerType in SELLER_TYPE_LABEL && (
              <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-700">{SELLER_TYPE_LABEL[c.sellerType as SellerType]}</span>
            )}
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
      </div>

      {recall && (
        <p className={`mt-2 inline-flex w-fit items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold ${recall.tone}`}>
          <CalendarClock className="h-3 w-3" /> {recall.text}
        </p>
      )}
      {c.address && <p className="mt-1.5 truncate text-[11px] text-slate-500" title={c.address}>{c.address}</p>}

      {/* classe: un clic per cambiarla (si ricalcola il prossimo richiamo) */}
      <div className="relative z-10 mt-3 flex items-center gap-1">
        <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Classe</span>
        {['A', 'B', 'C', 'D'].map((r) => (
          <button
            key={r}
            onClick={() => onRate(c.id, c.rating === r ? null : r)}
            className={`h-6 w-6 rounded-md text-[11px] font-extrabold transition ${
              c.rating === r ? 'bg-[#0B192C] text-white' : 'border border-slate-200 text-slate-500 hover:border-teal-500 hover:text-teal-700'
            }`}
            title={`Classe ${r}`}
          >
            {r}
          </button>
        ))}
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
              href={waHref(c.phone)}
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
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<{ category: Record<string, number>; rating: Record<string, number>; dueToday: number; overdue: number }>({
    category: {},
    rating: {},
    dueToday: 0,
    overdue: 0,
  });
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState('');
  const [rating, setRating] = useState('');
  const [due, setDue] = useState('');
  const [intent, setIntent] = useState('');
  const [sellerType, setSellerType] = useState('');
  const [fromListings, setFromListings] = useState(false);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('nextActivityAt:asc');
  const [page, setPage] = useState(1);
  const [now, setNow] = useState(0);
  const [showNew, setShowNew] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showWaGroup, setShowWaGroup] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [reloadKey, setReloadKey] = useState(0);

  // filtri passati nell'indirizzo (es. /contatti?group=venditori&due=today)
  useEffect(() => {
    const t = setTimeout(() => {
      const u = new URLSearchParams(window.location.search);
      if (u.get('group')) setGroup(u.get('group')!);
      if (u.get('due')) setDue(u.get('due')!);
      if (u.get('rating')) setRating(u.get('rating')!);
      if (u.get('sellerType')) setSellerType(u.get('sellerType')!);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const filterKey = `${q}|${group}|${rating}|${due}|${intent}|${sellerType}|${fromListings}|${sort}`;
  const [lastKey, setLastKey] = useState(filterKey);
  if (lastKey !== filterKey) {
    setLastKey(filterKey);
    setPage(1);
  }

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      const [sortKey, dir] = sort.split(':');
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), sort: sortKey, dir });
      if (q.trim()) params.set('q', q.trim());
      if (group) params.set('group', group);
      if (rating) params.set('rating', rating);
      if (due) params.set('due', due);
      if (intent) params.set('intent', intent);
      if (sellerType) params.set('sellerType', sellerType);
      if (fromListings) params.set('source', 'annunci');
      fetch(`/api/contacts?${params.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (cancelled) return;
          setNow(Date.now());
          if (d) {
            setContacts(d.contacts || []);
            setTotal(d.total || 0);
            if (d.counts) setCounts(d.counts);
          }
          setLoading(false);
        })
        .catch(() => !cancelled && setLoading(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, group, rating, due, intent, sellerType, fromListings, sort, page, reloadKey]);

  async function setContactRating(id: string, r: string | null) {
    setContacts((list) => list.map((c) => (c.id === id ? { ...c, rating: r } : c)));
    await fetch(`/api/contacts/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rating: r }) });
    setReloadKey((k) => k + 1);
  }

  const groupCount = (g: (typeof GROUPS)[number]) =>
    g.cats.length ? g.cats.reduce((n, c) => n + (counts.category[c] || 0), 0) : Object.values(counts.category).reduce((n, v) => n + v, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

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
      body: JSON.stringify({ ...form, rating: form.rating || undefined, address: form.address || undefined, budgetOrPrice: form.budgetOrPrice ? Number(form.budgetOrPrice) : undefined }),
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

  return (
    <AppShell title="Contatti" subtitle="Proprietari, venditori, acquirenti, investitori, collaboratori e agenzie">
      <div className="space-y-5">
        <PageHero
          eyebrow="Rubrica"
          title={`${groupCount(GROUPS[0]).toLocaleString('it-IT')} contatti`}
          subtitle="Classifica i contatti A–D: ti ricordiamo quando richiamarli (A caldo ogni settimana, B tiepido ogni mese, C indeciso ogni 2 mesi, D freddo ogni 3 mesi)."
          actions={
            <>
              <button onClick={() => setShowImport(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/10">
                <Upload className="h-4 w-4" /> Importa Excel / Sheets
              </button>
              <button
                onClick={() => setShowWaGroup(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/10"
                title="Stesso messaggio WhatsApp ai contatti dei filtri attuali"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp al gruppo
              </button>
              <button onClick={() => setShowNew(true)} className={heroPrimaryBtn}>
                <Plus className="h-4 w-4" /> Nuovo contatto
              </button>
            </>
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
            {GROUPS.map((v) => {
              const active = group === v.value;
              return (
                <button
                  key={v.value || 'all'}
                  onClick={() => setGroup(v.value)}
                  className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2 text-sm font-bold transition ${
                    active
                      ? 'border-teal-400 bg-teal-500 text-white shadow-[0_8px_24px_-8px_rgba(20,184,166,0.8)]'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:border-white/25 hover:bg-white/10'
                  }`}
                >
                  <v.icon className={`h-4 w-4 ${active ? '' : 'text-teal-300'}`} />
                  {v.label}
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${active ? 'bg-white text-teal-700' : 'bg-white/15 text-white'}`}>
                    {groupCount(v)}
                  </span>
                </button>
              );
            })}
          </div>
        </PageHero>

        {feedback && (
          <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{feedback}</span>
            <button onClick={() => setFeedback(null)} className="font-bold text-teal-700">
              ✕
            </button>
          </div>
        )}

        {/* richiami e classi */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setDue(due === 'today' ? '' : 'today')}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
              due === 'today' ? 'border-amber-500 bg-amber-500 text-white' : 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" /> Da richiamare oggi <span className="tabular-nums">{counts.dueToday}</span>
          </button>
          <button
            onClick={() => setDue(due === 'overdue' ? '' : 'overdue')}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
              due === 'overdue' ? 'border-rose-600 bg-rose-600 text-white' : 'border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400'
            }`}
          >
            <AlarmClock className="h-3.5 w-3.5" /> In ritardo <span className="tabular-nums">{counts.overdue}</span>
          </button>
          <span className="mx-1 h-5 w-px bg-slate-200" />
          {['A', 'B', 'C', 'D', 'none'].map((r) => (
            <button
              key={r}
              onClick={() => setRating(rating === r ? '' : r)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                rating === r ? 'border-[#0B192C] bg-[#0B192C] text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-teal-500'
              }`}
            >
              {r === 'none' ? 'Senza classe' : <><RatingBadge rating={r} /> Classe {r}</>}
              <span className={`tabular-nums ${rating === r ? 'text-slate-300' : 'text-slate-400'}`}>{counts.rating[r] || 0}</span>
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-slate-200" />
          {(
            [
              ['VENDITA', 'Vendita'],
              ['LOCAZIONE', 'Locazione'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              onClick={() => setIntent(intent === v ? '' : v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                intent === v ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            onClick={() => setFromListings(!fromListings)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
              fromListings ? 'border-violet-600 bg-violet-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-violet-400'
            }`}
          >
            Privati da annunci
          </button>
          {(group === 'venditori' || sellerType) && (
            <select
              value={sellerType}
              onChange={(e) => setSellerType(e.target.value)}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold ${sellerType ? 'border-violet-600 bg-violet-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}
            >
              <option value="">Tutti i tipi di venditore</option>
              {SELLER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SELLER_TYPE_LABEL[t]}
                </option>
              ))}
              <option value="COMPETITOR">Competitor (esclusiva e semi)</option>
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500">
            <span className="text-2xl font-extrabold tabular-nums tracking-tight text-[#0B192C]">{loading ? '…' : total.toLocaleString('it-IT')}</span>{' '}
            {group ? GROUPS.find((g) => g.value === group)?.label.toLowerCase() : 'contatti'}
            {total > PAGE_SIZE ? ` · pagina ${page} di ${pages}` : ''}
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
        ) : contacts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <SearchX className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-3 text-sm font-bold text-[#0B192C]">{total === 0 && !q && !group && !rating && !due ? 'La rubrica è vuota' : 'Nessun contatto trovato'}</p>
            <p className="mt-1 text-xs text-slate-500">
              {total === 0 && !q && !group && !rating && !due
                ? 'Aggiungi il primo contatto, importa un elenco da Excel o salvalo dalla scheda di un immobile con “Salva in rubrica”.'
                : 'Prova un’altra ricerca o un’altra categoria.'}
            </p>
            <button onClick={() => setShowNew(true)} className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-bold text-white hover:bg-teal-700">
              <Plus className="h-3.5 w-3.5" /> Nuovo contatto
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {contacts.map((c) => (
              <ContactCard key={c.id} c={c} now={now} onRate={setContactRating} />
            ))}
          </div>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-center gap-2 text-xs">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="rounded-lg border border-slate-200 bg-white p-2 hover:border-teal-500 disabled:opacity-40" title="Pagina precedente">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="tabular-nums text-slate-600">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(total, page * PAGE_SIZE)} di <strong className="text-slate-800">{total}</strong>
            </span>
            <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page === pages} className="rounded-lg border border-slate-200 bg-white p-2 hover:border-teal-500 disabled:opacity-40" title="Pagina successiva">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {showWaGroup && (
        <WhatsAppGroupModal
          filterParams={(() => {
            const [sortKey, dir] = sort.split(':');
            const params = new URLSearchParams({ sort: sortKey, dir });
            if (q.trim()) params.set('q', q.trim());
            if (group) params.set('group', group);
            if (rating) params.set('rating', rating);
            if (due) params.set('due', due);
            if (intent) params.set('intent', intent);
            if (sellerType) params.set('sellerType', sellerType);
            if (fromListings) params.set('source', 'annunci');
            return params.toString();
          })()}
          onClose={() => setShowWaGroup(false)}
        />
      )}

      {showImport && (
        <ContactImportModal
          defaultCategory={IMPORT_DEFAULT[group] || 'POTENZIALE_VENDITORE'}
          onClose={() => setShowImport(false)}
          onDone={(msg) => {
            setFeedback(msg);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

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
            <div className="grid grid-cols-2 gap-3">
              <Field label="Classe" hint="Frequenza dei richiami">
                <select value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} className={inputCls}>
                  <option value="">Nessuna</option>
                  <option value="A">A · ogni settimana</option>
                  <option value="B">B · ogni mese</option>
                  <option value="C">C · ogni 2 mesi</option>
                  <option value="D">D · ogni 3 mesi</option>
                </select>
              </Field>
              <Field label="Indirizzo">
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} placeholder="Via, civico" />
              </Field>
            </div>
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
