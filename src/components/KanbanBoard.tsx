'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Plus, User, Building2, X } from 'lucide-react';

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
  contact: { id: string; firstName: string; lastName: string; phone: string | null };
  property: { id: string; title: string; quartiere: string | null } | null;
}

interface ContactOption {
  id: string;
  firstName: string;
  lastName: string;
  category: string;
}

export default function KanbanBoard({
  pipelineType,
}: {
  pipelineType: 'VENDITORI' | 'ACQUIRENTI';
}) {
  const [stages, setStages] = useState<Stage[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [newDeal, setNewDeal] = useState({
    title: '',
    contactId: '',
    stageId: '',
    dealValue: '',
    estimatedFee: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    const [dRes, cRes] = await Promise.all([
      fetch(`/api/deals?pipelineType=${pipelineType}`),
      fetch('/api/contacts'),
    ]);
    if (dRes.ok) {
      const d = await dRes.json();
      setStages(d.stages || []);
      setDeals(d.deals || []);
      if (d.stages?.[0]?.id) {
        setNewDeal((prev) => ({ ...prev, stageId: prev.stageId || d.stages[0].id }));
      }
    }
    if (cRes.ok) {
      const c = await cRes.json();
      setContacts(c.contacts || []);
      if (c.contacts?.[0]?.id) {
        setNewDeal((prev) => ({ ...prev, contactId: prev.contactId || c.contacts[0].id }));
      }
    }
    setLoading(false);
  }, [pipelineType]);

  useEffect(() => {
    load();
  }, [load]);

  async function moveDeal(dealId: string, stageId: string) {
    setDeals((prev) => prev.map((d) => (d.id === dealId ? { ...d, stageId } : d)));
    await fetch(`/api/deals/${dealId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stageId }),
    });
  }

  async function createDeal(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/deals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newDeal.title,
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
      load();
    }
  }

  if (loading) {
    return <div className="h-96 rounded-2xl bg-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">
          {deals.length} trattative attive in {stages.length} fasi • Trascina o seleziona la fase per aggiornare
        </p>
        <button
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132844]"
        >
          <Plus className="h-4 w-4" /> Nuova Trattativa
        </button>
      </div>

      <div className="flex gap-4 overflow-x-auto pb-4">
        {stages.map((stage) => {
          const stageDeals = deals.filter((d) => d.stageId === stage.id);
          return (
            <div
              key={stage.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const dealId = e.dataTransfer.getData('text/plain');
                if (dealId) moveDeal(dealId, stage.id);
              }}
              className="w-72 shrink-0 rounded-2xl border border-slate-200 bg-slate-100/80 p-3 flex flex-col max-h-[72vh]"
            >
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: stage.color }}
                  />
                  <h3 className="text-xs font-bold text-[#0B192C] truncate">
                    {stage.sortOrder}. {stage.name}
                  </h3>
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200">
                  {stageDeals.length}
                </span>
              </div>

              <div className="space-y-2.5 overflow-y-auto flex-1 pr-0.5">
                {stageDeals.map((deal) => (
                  <div
                    key={deal.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', deal.id)}
                    className="cursor-grab rounded-xl border border-slate-200 bg-white p-3 shadow-xs space-y-2 hover:border-teal-500 transition"
                  >
                    <p className="text-xs font-bold text-[#0B192C]">{deal.title}</p>
                    <Link
                      href={`/contatti/${deal.contact.id}`}
                      className="flex items-center gap-1 text-[11px] text-teal-700 hover:underline"
                    >
                      <User className="h-3 w-3" />
                      {deal.contact.firstName} {deal.contact.lastName}
                    </Link>
                    {deal.property && (
                      <Link
                        href={`/immobili/${deal.property.id}`}
                        className="flex items-center gap-1 text-[11px] text-slate-500 hover:underline truncate"
                      >
                        <Building2 className="h-3 w-3 shrink-0" />
                        {deal.property.quartiere || deal.property.title}
                      </Link>
                    )}
                    {deal.dealValue && (
                      <p className="text-[11px] font-semibold text-slate-700">
                        Valore: €{deal.dealValue.toLocaleString('it-IT')}
                      </p>
                    )}
                    <select
                      value={deal.stageId}
                      onChange={(e) => moveDeal(deal.id, e.target.value)}
                      className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
                    >
                      {stages.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.sortOrder}. {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#0B192C]">
                Nuova trattativa ({pipelineType})
              </h3>
              <button onClick={() => setShowNew(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={createDeal} className="space-y-3">
              <input
                required
                placeholder="Titolo trattativa"
                value={newDeal.title}
                onChange={(e) => setNewDeal({ ...newDeal, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                required
                value={newDeal.contactId}
                onChange={(e) => setNewDeal({ ...newDeal, contactId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.firstName} {c.lastName} ({c.category})
                  </option>
                ))}
              </select>
              <select
                value={newDeal.stageId}
                onChange={(e) => setNewDeal({ ...newDeal, stageId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sortOrder}. {s.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  placeholder="Valore €"
                  value={newDeal.dealValue}
                  onChange={(e) => setNewDeal({ ...newDeal, dealValue: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  placeholder="Provvigione stimata €"
                  value={newDeal.estimatedFee}
                  onChange={(e) => setNewDeal({ ...newDeal, estimatedFee: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Note..."
                value={newDeal.notes}
                onChange={(e) => setNewDeal({ ...newDeal, notes: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNew(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  Crea
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
