'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Avatar,
  Field,
  Modal,
  PageHero,
  daysSince,
  eur,
  heroGhostBtn,
  heroPrimaryBtn,
  inputCls,
  primaryBtn,
  secondaryBtn,
} from '@/components/crm/ui';
import { AlertTriangle, Building2, Clock, Coins, Handshake, ListChecks, Plus, Search, Target, UsersRound, X, type LucideIcon } from 'lucide-react';
import PropertyTitle from '@/components/PropertyTitle';
import { plainTitle } from '@/lib/auction-title';

interface Stage {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  color: string;
}

interface Deal {
  id: string;
  title: string;
  stageId: string;
  dealValue: number | null;
  estimatedFee: number | null;
  notes: string | null;
  lastActivity: string;
  contact: { id: string; firstName: string; lastName: string; phone: string | null; category: string };
  property: { id: string; title: string; quartiere: string | null } | null;
}

interface ContactOption {
  id: string;
  firstName: string;
  lastName: string;
  category: string;
}

const STALE_DAYS = 14;

const PIPELINE_COPY = {
  VENDITORI: {
    eyebrow: 'CRM venditori',
    title: 'Acquisizione incarichi',
    subtitle: 'Dai proprietari da contattare fino all’incarico firmato. Trascina le card per cambiare fase.',
    categories: ['PROPRIETARIO', 'POTENZIALE_VENDITORE'],
    other: { href: '/crm/acquirenti', label: 'Pipeline acquirenti' },
    list: { href: '/contatti?group=venditori', label: 'Elenco venditori, classi e import' },
  },
  ACQUIRENTI: {
    eyebrow: 'CRM acquirenti',
    title: 'Ricerca, visite e trattative',
    subtitle: 'Dalla richiesta dell’acquirente fino al rogito. Trascina le card per cambiare fase.',
    categories: ['ACQUIRENTE', 'INVESTITORE'],
    other: { href: '/crm/venditori', label: 'Pipeline venditori' },
    list: { href: '/contatti?group=acquirenti', label: 'Elenco acquirenti, classi e import' },
  },
} as const;

function Stat({ icon: Icon, label, value, warn = false }: { icon: LucideIcon; label: string; value: string; warn?: boolean }) {
  return (
    <div className={`rounded-2xl border px-4 py-3 ${warn ? 'border-amber-300/40 bg-amber-400/10' : 'border-white/10 bg-white/5'}`}>
      <p className={`flex items-center gap-1.5 text-[11px] font-semibold ${warn ? 'text-amber-200' : 'text-slate-300'}`}>
        <Icon className="h-3.5 w-3.5" /> {label}
      </p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight text-white">{value}</p>
    </div>
  );
}

export default function KanbanBoard({ pipelineType }: { pipelineType: 'VENDITORI' | 'ACQUIRENTI' }) {
  const copy = PIPELINE_COPY[pipelineType];
  const [stages, setStages] = useState<Stage[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [q, setQ] = useState('');
  const [onlyStale, setOnlyStale] = useState(false);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState('');
  const [newDeal, setNewDeal] = useState({ title: '', contactId: '', stageId: '', dealValue: '', estimatedFee: '', notes: '' });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`/api/deals?pipelineType=${pipelineType}`).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/contacts').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([d, c]) => {
        if (cancelled) return;
        setNow(Date.now());
        if (d) {
          setStages(d.stages || []);
          setDeals(d.deals || []);
        }
        if (c) setContacts(c.contacts || []);
        setLoading(false);
      })
      .catch(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [pipelineType, reloadKey]);

  const isStale = (d: Deal) => daysSince(d.lastActivity, now) >= STALE_DAYS;

  const visible = useMemo(() => {
    const t = q.trim().toLowerCase();
    return deals.filter(
      (d) =>
        (!onlyStale || isStale(d)) &&
        (!t ||
          d.title.toLowerCase().includes(t) ||
          `${d.contact.firstName} ${d.contact.lastName}`.toLowerCase().includes(t) ||
          (d.property?.quartiere || d.property?.title || '').toLowerCase().includes(t))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deals, q, onlyStale, now]);

  const totalValue = deals.reduce((s, d) => s + (d.dealValue || 0), 0);
  const totalFee = deals.reduce((s, d) => s + (d.estimatedFee || 0), 0);
  const staleCount = deals.filter(isStale).length;

  // contatti adatti alla pipeline per primi
  const contactOptions = useMemo(() => {
    const fit = contacts.filter((c) => (copy.categories as readonly string[]).includes(c.category));
    const rest = contacts.filter((c) => !(copy.categories as readonly string[]).includes(c.category));
    return { fit, rest };
  }, [contacts, copy.categories]);

  function openNew(stageId?: string) {
    setError('');
    setNewDeal((prev) => ({
      ...prev,
      stageId: stageId || prev.stageId || stages[0]?.id || '',
      contactId: prev.contactId || contactOptions.fit[0]?.id || contacts[0]?.id || '',
    }));
    setShowNew(true);
  }

  async function moveDeal(dealId: string, stageId: string) {
    setDeals((prev) => prev.map((d) => (d.id === dealId ? { ...d, stageId, lastActivity: new Date().toISOString() } : d)));
    await fetch(`/api/deals/${dealId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stageId }),
    });
  }

  async function createDeal(e?: FormEvent) {
    e?.preventDefault();
    if (newDeal.title.trim().length < 3 || !newDeal.contactId || !newDeal.stageId) {
      setError('Indica un titolo (almeno 3 caratteri), il contatto e la fase.');
      return;
    }
    const res = await fetch('/api/deals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newDeal.title.trim(),
        pipelineType,
        stageId: newDeal.stageId,
        contactId: newDeal.contactId,
        dealValue: newDeal.dealValue ? Number(newDeal.dealValue) : undefined,
        estimatedFee: newDeal.estimatedFee ? Number(newDeal.estimatedFee) : undefined,
        notes: newDeal.notes || undefined,
      }),
    });
    if (res.ok) {
      setShowNew(false);
      setNewDeal((prev) => ({ ...prev, title: '', dealValue: '', estimatedFee: '', notes: '' }));
      setReloadKey((k) => k + 1);
    } else {
      setError('Creazione non riuscita: controlla i dati.');
    }
  }

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-52 rounded-3xl bg-slate-200" />
        <div className="flex gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-96 w-72 shrink-0 rounded-2xl bg-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHero
        eyebrow={copy.eyebrow}
        title={copy.title}
        subtitle={copy.subtitle}
        actions={
          <>
            <button onClick={() => openNew()} className={heroPrimaryBtn}>
              <Plus className="h-4 w-4" /> Nuova trattativa
            </button>
            <Link href={copy.list.href} className={heroGhostBtn}>
              <ListChecks className="h-4 w-4" /> {copy.list.label}
            </Link>
            <Link href={copy.other.href} className={heroGhostBtn}>
              <UsersRound className="h-4 w-4" /> {copy.other.label}
            </Link>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat icon={Handshake} label="Trattative aperte" value={String(deals.length)} />
          <Stat icon={Target} label="Valore in pipeline" value={totalValue ? eur(totalValue) : '—'} />
          <Stat icon={Coins} label="Provvigioni stimate" value={totalFee ? eur(totalFee) : '—'} />
          <Stat icon={AlertTriangle} label={`Ferme da ${STALE_DAYS}+ giorni`} value={String(staleCount)} warn={staleCount > 0} />
        </div>
      </PageHero>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca trattativa, cliente o zona…" className={`${inputCls} bg-white pl-9 pr-9`} />
          {q && (
            <button onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100" title="Cancella">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          onClick={() => setOnlyStale(!onlyStale)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
            onlyStale ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-amber-400'
          }`}
        >
          <Clock className="h-3.5 w-3.5" /> Solo ferme da {STALE_DAYS}+ giorni
        </button>
        <p className="ml-auto text-xs text-slate-500">
          {visible.length} di {deals.length} trattative · {stages.length} fasi
        </p>
      </div>

      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 lg:-mx-8 lg:px-8">
        {stages.map((stage) => {
          const stageDeals = visible.filter((d) => d.stageId === stage.id);
          const stageValue = stageDeals.reduce((s, d) => s + (d.dealValue || 0), 0);
          const over = dragOver === stage.id;
          return (
            <div
              key={stage.id}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOver !== stage.id) setDragOver(stage.id);
              }}
              onDragLeave={() => setDragOver((s) => (s === stage.id ? null : s))}
              onDrop={(e) => {
                setDragOver(null);
                const dealId = e.dataTransfer.getData('text/plain');
                if (dealId) moveDeal(dealId, stage.id);
              }}
              className={`flex max-h-[70vh] w-[288px] shrink-0 flex-col overflow-hidden rounded-2xl border transition ${
                over ? 'border-teal-500 bg-teal-50/70' : 'border-slate-200 bg-slate-100/70'
              }`}
            >
              <div className="h-1 w-full" style={{ backgroundColor: stage.color }} />
              <div className="flex items-start justify-between gap-2 px-3 pb-2 pt-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Fase {stage.sortOrder}</p>
                  <h3 className="truncate text-sm font-extrabold text-[#0B192C]">{stage.name}</h3>
                  {stageValue > 0 && <p className="text-[11px] tabular-nums text-slate-500">{eur(stageValue)}</p>}
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-600 shadow-xs">{stageDeals.length}</span>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                {stageDeals.map((deal) => {
                  const days = daysSince(deal.lastActivity, now);
                  const stale = days >= STALE_DAYS;
                  return (
                    <div
                      key={deal.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', deal.id)}
                      className="group cursor-grab rounded-xl border border-slate-200 bg-white p-3 shadow-xs transition hover:border-teal-400 hover:shadow-md active:cursor-grabbing"
                    >
                      <div className="flex items-start gap-2.5">
                        <Avatar firstName={deal.contact.firstName} lastName={deal.contact.lastName} category={deal.contact.category} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-bold leading-snug text-[#0B192C]"><PropertyTitle title={deal.title} /></p>
                          <Link href={`/contatti/${deal.contact.id}`} className="text-[11px] font-semibold text-teal-700 hover:underline">
                            {deal.contact.firstName} {deal.contact.lastName}
                          </Link>
                        </div>
                      </div>

                      {deal.property && (
                        <Link
                          href={`/immobili/${deal.property.id}`}
                          className="mt-2 flex items-center gap-1.5 truncate rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600 hover:text-teal-700"
                        >
                          <Building2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">{deal.property.quartiere || plainTitle(deal.property.title)}</span>
                        </Link>
                      )}

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="text-[11px] tabular-nums">
                          {deal.dealValue ? <span className="font-extrabold text-[#0B192C]">{eur(deal.dealValue)}</span> : <span className="text-slate-400">Valore n.d.</span>}
                          {deal.estimatedFee ? <span className="text-slate-500"> · fee {eur(deal.estimatedFee)}</span> : null}
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            stale ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'
                          }`}
                          title="Giorni dall’ultima attività"
                        >
                          <Clock className="h-3 w-3" /> {days === 0 ? 'oggi' : `${days} gg`}
                        </span>
                      </div>

                      <select
                        value={deal.stageId}
                        onChange={(e) => moveDeal(deal.id, e.target.value)}
                        className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-600 focus:border-teal-500 focus:outline-none"
                        title="Sposta in un’altra fase"
                      >
                        {stages.map((s) => (
                          <option key={s.id} value={s.id}>
                            Sposta in: {s.sortOrder}. {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}

                {stageDeals.length === 0 && (
                  <button
                    onClick={() => openNew(stage.id)}
                    className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed py-6 text-[11px] font-semibold transition ${
                      over ? 'border-teal-400 text-teal-700' : 'border-slate-200 text-slate-400 hover:border-teal-300 hover:text-teal-700'
                    }`}
                  >
                    <Plus className="h-4 w-4" />
                    {over ? 'Rilascia qui' : 'Aggiungi o trascina qui'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showNew && (
        <Modal
          title="Nuova trattativa"
          subtitle={copy.title}
          onClose={() => setShowNew(false)}
          footer={
            <>
              <button type="button" onClick={() => setShowNew(false)} className={secondaryBtn}>
                Annulla
              </button>
              <button type="button" onClick={() => createDeal()} className={primaryBtn}>
                Crea trattativa
              </button>
            </>
          }
        >
          <form onSubmit={createDeal} className="space-y-4">
            <Field label="Titolo">
              <input
                required
                value={newDeal.title}
                onChange={(e) => setNewDeal({ ...newDeal, title: e.target.value })}
                className={inputCls}
                placeholder={pipelineType === 'VENDITORI' ? 'Es. Trilocale Monteverde – famiglia Rossi' : 'Es. Ricerca bilocale Prati per Bianchi'}
              />
            </Field>
            <Field label="Contatto" hint={contacts.length === 0 ? 'Prima aggiungi un contatto in rubrica.' : undefined}>
              <select required value={newDeal.contactId} onChange={(e) => setNewDeal({ ...newDeal, contactId: e.target.value })} className={inputCls}>
                {contactOptions.fit.length > 0 && (
                  <optgroup label={pipelineType === 'VENDITORI' ? 'Proprietari e venditori' : 'Acquirenti e investitori'}>
                    {contactOptions.fit.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.firstName} {c.lastName}
                      </option>
                    ))}
                  </optgroup>
                )}
                {contactOptions.rest.length > 0 && (
                  <optgroup label="Altri contatti">
                    {contactOptions.rest.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.firstName} {c.lastName}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </Field>
            <Field label="Fase">
              <select value={newDeal.stageId} onChange={(e) => setNewDeal({ ...newDeal, stageId: e.target.value })} className={inputCls}>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sortOrder}. {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Valore">
                <input
                  inputMode="numeric"
                  value={newDeal.dealValue ? Number(newDeal.dealValue).toLocaleString('it-IT') : ''}
                  onChange={(e) => setNewDeal({ ...newDeal, dealValue: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                  className={inputCls}
                  placeholder="€"
                />
              </Field>
              <Field label="Provvigione stimata">
                <input
                  inputMode="numeric"
                  value={newDeal.estimatedFee ? Number(newDeal.estimatedFee).toLocaleString('it-IT') : ''}
                  onChange={(e) => setNewDeal({ ...newDeal, estimatedFee: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                  className={inputCls}
                  placeholder="€"
                />
              </Field>
            </div>
            <Field label="Note">
              <textarea rows={2} value={newDeal.notes} onChange={(e) => setNewDeal({ ...newDeal, notes: e.target.value })} className={inputCls} />
            </Field>
            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
}
