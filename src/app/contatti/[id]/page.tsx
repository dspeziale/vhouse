'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { SELLER_TYPES, SELLER_TYPE_LABEL } from '@/lib/seller-type-labels';
import { waHref } from '@/lib/phone-links';
import AppShell from '@/components/AppShell';
import ContactInfoPanel from '@/components/crm/ContactInfoPanel';
import CustomFieldsPanel, { type CustomField } from '@/components/CustomFieldsPanel';
import {
  Avatar,
  CategoryBadge,
  PageHero,
  Panel,
  daysSince,
  eur,
  heroGhostBtn,
  heroPrimaryBtn,
  inputCls,
  phoneDigits,
  RatingBadge,
  recallLabel,
} from '@/components/crm/ui';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  Handshake,
  Home,
  Mail,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Phone,
  Plus,
  Save,
  Search,
  StickyNote,
  Target,
  Trash2,
  Users,
  BellRing,
  type LucideIcon,
} from 'lucide-react';
import PropertyTitle from '@/components/PropertyTitle';

interface ContactDetail {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  category: string;
  zoneOfInterest: string | null;
  budgetOrPrice: number | null;
  legalBasis: string;
  leadSource: string | null;
  commercialStatus: string;
  notes: string | null;
  createdAt: string;
  rating: string | null;
  address: string | null;
  nextActivityAt: string | null;
  lastContactedAt: string | null;
  phone2?: string | null;
  linkedin?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  contractIntent?: string | null;
  sellerType?: string | null;
  sellerTypeManual?: boolean;
  customFields?: CustomField[] | null;
  ownedProperties?: Array<{ id: string; title: string; price: number; surfaceSqm: number; quartiere: string | null; comune: string; contractType: string; status: string; images: string[]; latestScore: number | null }>;
  buyerProfile: {
    id: string;
    minBudget: number | null;
    maxBudget: number | null;
    minSurfaceSqm: number | null;
    minRooms: number | null;
    preferredZones: string[];
    mustHave: string[];
    isInvestor: boolean;
    proposals: Array<{
      id: string;
      status: string;
      proposedAt: string;
      property: { id: string; title: string; price: number; surfaceSqm: number; quartiere: string | null; comune: string; latestScore: number | null };
    }>;
  } | null;
  sellerProfile: {
    propertyAddress: string | null;
    propertyZone: string | null;
    estimatedValue: number | null;
    askingExpectation: number | null;
    mandateType: string | null;
    motivation: string | null;
  } | null;
  interactions: Array<{ id: string; channel: string; summary: string; occurredAt: string; user: { name: string } }>;
  deals: Array<{ id: string; title: string; pipelineType: string; dealValue: number | null; stage: { name: string; color: string } }>;
  appointments: Array<{ id: string; title: string; type: string; startsAt: string; status: string; location: string | null }>;
  tasks: Array<{ id: string; title: string; dueDate: string | null; isCompleted: boolean }>;
}

interface PropertyOption {
  id: string;
  title: string;
  price: number;
  surfaceSqm: number;
  quartiere: string | null;
  comune: string;
  latestScore: number | null;
}

const CHANNELS: { value: string; label: string; icon: LucideIcon }[] = [
  { value: 'TELEFONO', label: 'Telefonata', icon: Phone },
  { value: 'WHATSAPP', label: 'WhatsApp', icon: MessageCircle },
  { value: 'EMAIL', label: 'Email', icon: Mail },
  { value: 'INCONTRO', label: 'Incontro', icon: Users },
  { value: 'SOPRALLUOGO', label: 'Sopralluogo', icon: Home },
];
const CHANNEL_META: Record<string, { label: string; icon: LucideIcon }> = Object.fromEntries(CHANNELS.map((c) => [c.value, c]));

const PROPOSAL_STATUS: Record<string, string> = {
  PROPOSTO: 'bg-slate-100 text-slate-700',
  VISITATO: 'bg-sky-50 text-sky-700',
  INTERESSATO: 'bg-emerald-50 text-emerald-700',
  SCARTATO: 'bg-rose-50 text-rose-700',
};
const MANDATE_LABEL: Record<string, string> = { ESCLUSIVA: 'In esclusiva', NON_ESCLUSIVA: 'Non in esclusiva', IN_VALUTAZIONE: 'In valutazione' };

function Fact({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string | number }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-teal-700">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] text-slate-500">{label}</span>
        <span className="block truncate text-sm font-bold text-[#0B192C]">{value}</span>
      </span>
    </div>
  );
}

function ProfileRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="text-sm font-extrabold tabular-nums text-[#0B192C]">{value}</p>
    </div>
  );
}

export default function ContactDetailPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Caricamento...</div>}>
      <ContactDetailContent />
    </Suspense>
  );
}

function ContactDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [contact, setContact] = useState<ContactDetail | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [channel, setChannel] = useState('TELEFONO');
  const [summary, setSummary] = useState('');
  const [propQuery, setPropQuery] = useState('');
  const [propOptions, setPropOptions] = useState<PropertyOption[]>([]);

  useEffect(() => {
    if (!params.id) return;
    let cancelled = false;
    fetch(`/api/contacts/${params.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        setNow(Date.now());
        if (d?.contact) {
          setContact(d.contact);
          setNotes(d.contact.notes || '');
        }
        setLoaded(true);
      })
      .catch(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [params.id, reloadKey]);

  // immobili da proporre: ricerca testuale, prima i migliori per score
  useEffect(() => {
    if (!contact?.buyerProfile) return;
    let cancelled = false;
    const t = setTimeout(() => {
      const p = new URLSearchParams({ sortBy: 'score_desc', limit: '8' });
      if (propQuery.trim()) p.set('q', propQuery.trim());
      if (!propQuery.trim() && contact.buyerProfile?.maxBudget) p.set('maxPrice', String(Math.round(contact.buyerProfile.maxBudget * 1.05)));
      fetch(`/api/properties?${p.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !cancelled && d && setPropOptions(d.properties || []))
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [propQuery, contact?.buyerProfile]);

  const reload = () => setReloadKey((k) => k + 1);

  async function addInteraction(e: FormEvent) {
    e.preventDefault();
    if (!summary.trim()) return;
    await fetch(`/api/contacts/${params.id}/interactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, summary }),
    });
    setSummary('');
    reload();
  }

  async function proposeProperty(id: string) {
    const res = await fetch(`/api/contacts/${params.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposePropertyId: id }),
    });
    if (res.ok) {
      setMsg('Immobile aggiunto alle proposte.');
      reload();
    }
  }

  async function patchContact(data: Record<string, unknown>, okMsg: string) {
    const res = await fetch(`/api/contacts/${params.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (res.ok) {
      setMsg(okMsg);
      reload();
    }
  }

  async function saveNotes() {
    const res = await fetch(`/api/contacts/${params.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes }),
    });
    if (res.ok) setMsg('Note salvate.');
  }

  async function gdprDelete() {
    if (!window.confirm('Confermi la cancellazione definitiva GDPR di questo contatto? L’operazione non si può annullare.')) return;
    const res = await fetch(`/api/contacts/${params.id}`, { method: 'DELETE' });
    if (res.ok) router.push('/contatti');
  }

  if (!loaded) {
    return (
      <AppShell title="Scheda contatto" subtitle="Caricamento…">
        <div className="space-y-5 animate-pulse">
          <div className="h-48 rounded-3xl bg-slate-200" />
          <div className="h-20 rounded-2xl bg-slate-200" />
        </div>
      </AppShell>
    );
  }

  if (!contact) {
    return (
      <AppShell title="Contatto non trovato">
        <Link href="/contatti" className="text-sm text-teal-700 hover:underline">
          ← Torna ai contatti
        </Link>
      </AppShell>
    );
  }

  const name = `${contact.firstName} ${contact.lastName}`;
  const buyer = contact.buyerProfile;
  const seller = contact.sellerProfile;
  const proposedIds = new Set(buyer?.proposals.map((p) => p.property.id) || []);
  const lastInteraction = contact.interactions[0];
  const upcoming = contact.appointments.filter((a) => now && new Date(a.startsAt).getTime() >= now && a.status === 'PROGRAMMATO');
  const openTasks = contact.tasks.filter((t) => !t.isCompleted);

  return (
    <AppShell title={name} subtitle="Scheda contatto">
      <div className="space-y-6">
        <PageHero
          title={
            <span className="flex items-center gap-4">
              <Avatar firstName={contact.firstName} lastName={contact.lastName} category={contact.category} size="lg" />
              <span className="min-w-0">
                <span className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  {contact.rating && <RatingBadge rating={contact.rating} size="md" />}
                  <CategoryBadge category={contact.category} dark />
                  {buyer?.isInvestor && <span className="rounded-md bg-violet-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-100">Investitore</span>}
                  {contact.commercialStatus && (
                    <span className="rounded-md bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-200">{contact.commercialStatus}</span>
                  )}
                </span>
                <span className="block truncate">{name}</span>
              </span>
            </span>
          }
          subtitle={
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {contact.zoneOfInterest && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-teal-300" /> {contact.zoneOfInterest}
                </span>
              )}
              {lastInteraction ? (
                <span>Ultimo contatto {daysSince(lastInteraction.occurredAt, now) === 0 ? 'oggi' : `${daysSince(lastInteraction.occurredAt, now)} giorni fa`}</span>
              ) : (
                <span>Mai contattato</span>
              )}
            </span>
          }
          actions={
            <>
              {contact.phone && (
                <a href={`tel:${phoneDigits(contact.phone)}`} className={heroPrimaryBtn}>
                  <Phone className="h-4 w-4" /> Chiama
                </a>
              )}
              {contact.phone && (
                <a href={waHref(contact.phone)} target="_blank" rel="noreferrer" className={heroGhostBtn}>
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
              )}
              {contact.email && (
                <a href={`mailto:${contact.email}`} className={heroGhostBtn}>
                  <Mail className="h-4 w-4" /> Email
                </a>
              )}
            </>
          }
        >
          <Link href="/contatti" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Torna ai contatti
          </Link>
        </PageHero>

        {msg && (
          <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{msg}</span>
            <button onClick={() => setMsg(null)} className="font-bold text-teal-700">
              ✕
            </button>
          </div>
        )}

        <section className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100/80 p-2 sm:grid-cols-3 xl:grid-cols-6">
          <Fact icon={Target} label={buyer ? 'Budget' : 'Valore'} value={contact.budgetOrPrice ? eur(contact.budgetOrPrice) : buyer?.maxBudget ? eur(buyer.maxBudget) : '—'} />
          <Fact icon={Handshake} label="Trattative" value={contact.deals.length} />
          <Fact icon={CalendarDays} label="Appuntamenti" value={contact.appointments.length} />
          <Fact icon={MessagesSquare} label="Interazioni" value={contact.interactions.length} />
          <Fact icon={CheckSquare} label="Attività aperte" value={openTasks.length} />
          <Fact icon={Users} label="Provenienza" value={contact.leadSource || '—'} />
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-6">
            {buyer && (
              <Panel title="Cosa sta cercando" icon={Target}>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <ProfileRow
                    label="Budget"
                    value={
                      buyer.minBudget && buyer.maxBudget
                        ? `${eur(buyer.minBudget)} – ${eur(buyer.maxBudget)}`
                        : buyer.maxBudget
                          ? `fino a ${eur(buyer.maxBudget)}`
                          : '—'
                    }
                  />
                  <ProfileRow label="Superficie minima" value={buyer.minSurfaceSqm ? `${buyer.minSurfaceSqm} mq` : '—'} />
                  <ProfileRow label="Locali minimi" value={buyer.minRooms ? String(buyer.minRooms) : '—'} />
                  <ProfileRow label="Proposte inviate" value={String(buyer.proposals.length)} />
                </div>
                {(buyer.preferredZones.length > 0 || buyer.mustHave.length > 0) && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {buyer.preferredZones.map((z) => (
                      <span key={z} className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
                        <MapPin className="h-3 w-3" /> {z}
                      </span>
                    ))}
                    {buyer.mustHave.map((m) => (
                      <span key={m} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                        {m}
                      </span>
                    ))}
                  </div>
                )}
              </Panel>
            )}

            {(contact.ownedProperties?.length ?? 0) > 0 && (
              <Panel title={`Immobili di sua proprietà (${contact.ownedProperties!.length})`} icon={Home}>
                <div className="space-y-2">
                  {contact.ownedProperties!.map((p) => (
                    <Link key={p.id} href={`/immobili/${p.id}`} className="flex items-center gap-3 rounded-xl border border-slate-100 p-2 hover:border-teal-400 hover:bg-teal-50/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.images?.[0] ? <img src={p.images[0]} alt="" className="h-12 w-16 shrink-0 rounded-lg object-cover" /> : <div className="h-12 w-16 shrink-0 rounded-lg bg-slate-100" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-[#0B192C]"><PropertyTitle title={p.title} /></p>
                        <p className="truncate text-[11px] text-slate-500">
                          {p.contractType === 'AFFITTO' ? 'Locazione' : 'Vendita'} · €{p.price.toLocaleString('it-IT')} · {p.surfaceSqm} mq · {p.quartiere || p.comune}
                          {p.status === 'REMOVED' ? ' · ritirato' : ''}
                        </p>
                      </div>
                      {p.latestScore != null && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700">{p.latestScore}</span>}
                    </Link>
                  ))}
                </div>
              </Panel>
            )}

            {seller && (
              <Panel title="Immobile da vendere" icon={Home}>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <ProfileRow label="Zona" value={seller.propertyZone || contact.zoneOfInterest || '—'} />
                  <ProfileRow label="Valore stimato" value={seller.estimatedValue ? eur(seller.estimatedValue) : '—'} />
                  <ProfileRow label="Prezzo atteso" value={seller.askingExpectation ? eur(seller.askingExpectation) : '—'} />
                  <ProfileRow label="Incarico" value={seller.mandateType ? MANDATE_LABEL[seller.mandateType] || seller.mandateType : '—'} />
                </div>
                {(seller.propertyAddress || seller.motivation) && (
                  <div className="mt-3 space-y-1 text-sm text-slate-700">
                    {seller.propertyAddress && (
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-teal-600" /> {seller.propertyAddress}
                      </p>
                    )}
                    {seller.motivation && (
                      <p>
                        <span className="font-bold">Motivazione:</span> {seller.motivation}
                      </p>
                    )}
                  </div>
                )}
              </Panel>
            )}

            {buyer && (
              <Panel title="Immobili proposti" icon={Building2}>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={propQuery}
                    onChange={(e) => setPropQuery(e.target.value)}
                    placeholder="Cerca un immobile da proporre: zona, via, tipologia…"
                    className={`${inputCls} pl-9`}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {propQuery.trim() ? 'Risultati della ricerca' : buyer.maxBudget ? `Suggeriti: i migliori per score entro ${eur(Math.round(buyer.maxBudget * 1.05))}` : 'Suggeriti: i migliori per score'}
                </p>
                <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100">
                  {propOptions.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-slate-500">Nessun immobile trovato.</p>
                  ) : (
                    propOptions.map((p) => {
                      const already = proposedIds.has(p.id);
                      return (
                        <div key={p.id} className="flex items-center gap-3 px-3 py-2">
                          <span
                            className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-extrabold tabular-nums ${
                              (p.latestScore ?? 0) >= 75 ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-700'
                            }`}
                            title="Opportunity Score"
                          >
                            {p.latestScore ?? '—'}
                          </span>
                          <Link href={`/immobili/${p.id}`} className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-bold text-[#0B192C] hover:text-teal-700"><PropertyTitle title={p.title} /></span>
                            <span className="block truncate text-[11px] text-slate-500">
                              {p.quartiere || p.comune} · {p.surfaceSqm} mq · {eur(p.price)}
                            </span>
                          </Link>
                          <button
                            onClick={() => proposeProperty(p.id)}
                            disabled={already}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700 disabled:bg-slate-100 disabled:text-slate-400"
                          >
                            {already ? 'Proposto' : (
                              <>
                                <Plus className="h-3 w-3" /> Proponi
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                {buyer.proposals.length > 0 && (
                  <>
                    <p className="mb-2 mt-5 text-xs font-extrabold text-[#0B192C]">Già proposti ({buyer.proposals.length})</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {buyer.proposals.map((pr) => (
                        <Link
                          key={pr.id}
                          href={`/immobili/${pr.property.id}`}
                          className="group rounded-xl border border-slate-100 bg-slate-50 p-3 transition hover:border-teal-500 hover:bg-white"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate text-xs font-bold text-slate-800 group-hover:text-teal-700"><PropertyTitle title={pr.property.title} /></p>
                            <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${PROPOSAL_STATUS[pr.status] || PROPOSAL_STATUS.PROPOSTO}`}>
                              {pr.status.toLowerCase()}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] tabular-nums text-slate-500">
                            {pr.property.quartiere || pr.property.comune} · {eur(pr.property.price)} · proposto il {new Date(pr.proposedAt).toLocaleDateString('it-IT')}
                          </p>
                        </Link>
                      ))}
                    </div>
                  </>
                )}
              </Panel>
            )}

            <Panel title="Storico dei contatti" icon={MessagesSquare}>
              <form onSubmit={addInteraction} className="rounded-xl bg-slate-50 p-3">
                <div className="flex flex-wrap gap-1.5">
                  {CHANNELS.map((c) => {
                    const active = channel === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setChannel(c.value)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          active ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-teal-500'
                        }`}
                      >
                        <c.icon className="h-3.5 w-3.5" /> {c.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Com’è andata? Es. “Interessato, richiamare giovedì per fissare la visita”"
                    className={`${inputCls} bg-white`}
                  />
                  <button type="submit" className="shrink-0 rounded-xl bg-[#0B192C] px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700">
                    Registra
                  </button>
                </div>
              </form>

              {contact.interactions.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">Nessun contatto registrato.</p>
              ) : (
                <ol className="mt-4">
                  {contact.interactions.map((i, idx) => {
                    const meta = CHANNEL_META[i.channel] || { label: i.channel, icon: MessagesSquare };
                    return (
                      <li key={i.id} className="relative flex gap-3 pb-4 last:pb-0">
                        {idx < contact.interactions.length - 1 && <span className="absolute left-4 top-9 h-[calc(100%-2rem)] w-px bg-slate-200" />}
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700">
                          <meta.icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-[11px] text-slate-500">
                            <span className="font-bold text-slate-700">{meta.label}</span>
                            <span>
                              {new Date(i.occurredAt).toLocaleString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · {i.user.name}
                            </span>
                          </p>
                          <p className="mt-0.5 text-sm text-slate-700">{i.summary}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Panel>
          </div>

          <aside className="space-y-6 lg:sticky lg:top-20">
            {(contact.category === 'PROPRIETARIO' || contact.category === 'POTENZIALE_VENDITORE') && (
              <Panel title="Tipo di venditore" icon={BellRing}>
                <select
                  value={contact.sellerTypeManual ? contact.sellerType || '' : ''}
                  onChange={(e) => patchContact({ sellerType: e.target.value }, e.target.value ? 'Tipo di venditore salvato.' : 'Tipo di venditore: torna automatico.')}
                  className={`${inputCls} py-2`}
                >
                  <option value="">
                    Automatico{contact.sellerType && !contact.sellerTypeManual ? ` (${SELLER_TYPE_LABEL[contact.sellerType as keyof typeof SELLER_TYPE_LABEL] || contact.sellerType})` : ''}
                  </option>
                  {SELLER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {SELLER_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-[11px] text-slate-500">
                  Automatico: cliente passato se una trattativa venditori è &quot;Concluso&quot;; privato o competitor se il suo immobile è in pubblicità (da solo,
                  con una agenzia o con più agenzie); altrimenti contatto passato.
                </p>
              </Panel>
            )}
            <Panel title="Classe e richiamo" icon={BellRing}>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  ['A', 'ogni 7 gg'],
                  ['B', 'ogni mese'],
                  ['C', 'ogni 2 mesi'],
                  ['D', 'ogni 3 mesi'],
                ].map(([r, hint]) => {
                  const active = contact.rating === r;
                  return (
                    <button
                      key={r}
                      onClick={() => patchContact({ rating: active ? null : r }, active ? 'Classe rimossa.' : `Classe ${r}: prossimo richiamo ricalcolato.`)}
                      className={`rounded-xl border px-1 py-2 text-center transition ${
                        active ? 'border-[#0B192C] bg-[#0B192C] text-white' : 'border-slate-200 text-slate-700 hover:border-teal-500'
                      }`}
                    >
                      <span className="block text-base font-extrabold">{r}</span>
                      <span className={`block text-[10px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>{hint}</span>
                    </button>
                  );
                })}
              </div>
              {(() => {
                const rl = recallLabel(contact.nextActivityAt, now);
                return rl ? <p className={`mt-3 rounded-lg px-2.5 py-1.5 text-xs font-bold ${rl.tone}`}>{rl.text}</p> : null;
              })()}
              <label className="mt-3 block text-[11px] text-slate-500">
                Prossimo richiamo
                <input
                  type="date"
                  value={contact.nextActivityAt ? contact.nextActivityAt.slice(0, 10) : ''}
                  onChange={(e) => patchContact({ nextActivityAt: e.target.value ? `${e.target.value}T09:00:00` : null }, 'Data del richiamo aggiornata.')}
                  className={`${inputCls} mt-1 py-2`}
                />
              </label>
              <p className="mt-2 text-[11px] text-slate-500">
                {contact.lastContactedAt
                  ? `Ultimo contatto registrato il ${new Date(contact.lastContactedAt).toLocaleDateString('it-IT')}. `
                  : 'Nessun contatto registrato. '}
                Registrando un contatto nello storico il richiamo si sposta in avanti secondo la classe.
              </p>
            </Panel>

            <ContactInfoPanel contact={contact} onSaved={reload} />

            <CustomFieldsPanel
              kind="contact"
              fields={contact.customFields}
              onSave={async (fields) => {
                const res = await fetch(`/api/contacts/${contact.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customFields: fields }) });
                if (!res.ok) return 'Salvataggio non riuscito';
                reload();
                return null;
              }}
            />

            <Panel title="Note" icon={StickyNote}>
              <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Esigenze, preferenze, cose da ricordare…" className={inputCls} />
              <button onClick={saveNotes} className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700">
                <Save className="h-3.5 w-3.5" /> Salva note
              </button>
            </Panel>

            <Panel title="Trattative" icon={Handshake} action={<Link href={contact.deals[0]?.pipelineType === 'ACQUIRENTI' ? '/crm/acquirenti' : '/crm/venditori'} className="text-xs font-bold text-teal-700 hover:underline">Pipeline</Link>}>
              {contact.deals.length === 0 ? (
                <p className="text-xs text-slate-500">Nessuna trattativa aperta.</p>
              ) : (
                <div className="space-y-1.5">
                  {contact.deals.map((d) => (
                    <div key={d.id} className="rounded-xl bg-slate-50 px-3 py-2">
                      <p className="truncate text-xs font-bold text-slate-800"><PropertyTitle title={d.title} /></p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="h-2 w-2 rounded-full" style={{ background: d.stage.color }} />
                        {d.stage.name}
                        {d.dealValue ? ` · ${eur(d.dealValue)}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="Agenda" icon={CalendarDays}>
              {upcoming.length === 0 && openTasks.length === 0 ? (
                <p className="text-xs text-slate-500">Nessun appuntamento o attività in programma.</p>
              ) : (
                <div className="space-y-1.5">
                  {upcoming.map((a) => (
                    <div key={a.id} className="flex items-center gap-2.5 rounded-xl bg-amber-50 px-3 py-2">
                      <CalendarDays className="h-4 w-4 shrink-0 text-amber-700" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-800">{a.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {new Date(a.startsAt).toLocaleString('it-IT', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          {a.location ? ` · ${a.location}` : ''}
                        </p>
                      </div>
                    </div>
                  ))}
                  {openTasks.map((t) => (
                    <div key={t.id} className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
                      <ClipboardCheck className="h-4 w-4 shrink-0 text-teal-700" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-800">{t.title}</p>
                        {t.dueDate && <p className="text-[11px] text-slate-500">entro il {new Date(t.dueDate).toLocaleDateString('it-IT')}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <button
              onClick={gdprDelete}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Cancella tutti i dati del contatto (GDPR)
            </button>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
