'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Plus, Search, Phone, Mail, X, ArrowUpRight } from 'lucide-react';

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
  _count: { deals: number; appointments: number; interactions: number };
}

export default function ContattiPage() {
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    category: 'POTENZIALE_VENDITORE',
    zoneOfInterest: '',
    budgetOrPrice: '',
    leadSource: '',
    notes: '',
  });

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (q.trim()) params.set('q', q.trim());
    const res = await fetch(`/api/contacts?${params.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setContacts(d.contacts || []);
    }
  }, [category, q]);

  useEffect(() => {
    load();
  }, [load]);

  async function createContact(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        budgetOrPrice: form.budgetOrPrice ? Number(form.budgetOrPrice) : undefined,
      }),
    });
    if (res.ok) {
      setShowNew(false);
      setForm({
        firstName: '',
        lastName: '',
        phone: '',
        email: '',
        category: 'POTENZIALE_VENDITORE',
        zoneOfInterest: '',
        budgetOrPrice: '',
        leadSource: '',
        notes: '',
      });
      load();
    }
  }

  return (
    <AppShell
      title="Database Contatti CRM"
      subtitle="Proprietari, potenziali venditori, acquirenti, investitori, collaboratori e agenzie"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cerca nome, zona, email..."
                className="rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="">Tutte le categorie</option>
              <option value="PROPRIETARIO">Proprietario</option>
              <option value="POTENZIALE_VENDITORE">Potenziale venditore</option>
              <option value="ACQUIRENTE">Acquirente</option>
              <option value="INVESTITORE">Investitore</option>
              <option value="COLLABORATORE">Collaboratore</option>
              <option value="AGENZIA">Agenzia</option>
            </select>
          </div>

          <button
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132844]"
          >
            <Plus className="h-4 w-4" /> Nuovo Contatto
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <tr>
                  <th className="px-4 py-3">Nominativo</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Recapiti</th>
                  <th className="px-4 py-3">Zona</th>
                  <th className="px-4 py-3">Budget / Valore</th>
                  <th className="px-4 py-3">Attività</th>
                  <th className="px-4 py-3 text-right">Scheda</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contacts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-[#0B192C]">
                      {c.firstName} {c.lastName}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[10px] font-bold text-teal-800">
                        {c.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 space-y-0.5 text-slate-600">
                      {c.phone && (
                        <p className="flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {c.phone}
                        </p>
                      )}
                      {c.email && (
                        <p className="flex items-center gap-1">
                          <Mail className="h-3 w-3" /> {c.email}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{c.zoneOfInterest || '—'}</td>
                    <td className="px-4 py-3 font-semibold">
                      {c.budgetOrPrice ? `€${c.budgetOrPrice.toLocaleString('it-IT')}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {c._count.deals} tratt. • {c._count.appointments} app.
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/contatti/${c.id}`}
                        className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                      >
                        Apri <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#0B192C]">Nuovo Contatto CRM</h3>
              <button onClick={() => setShowNew(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={createContact} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Nome"
                  value={form.firstName}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Cognome"
                  value={form.lastName}
                  onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  placeholder="Telefono"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="POTENZIALE_VENDITORE">Potenziale venditore</option>
                  <option value="PROPRIETARIO">Proprietario</option>
                  <option value="ACQUIRENTE">Acquirente</option>
                  <option value="INVESTITORE">Investitore</option>
                  <option value="COLLABORATORE">Collaboratore</option>
                  <option value="AGENZIA">Agenzia</option>
                </select>
                <input
                  type="number"
                  placeholder="Budget / Prezzo €"
                  value={form.budgetOrPrice}
                  onChange={(e) => setForm({ ...form, budgetOrPrice: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <input
                placeholder="Zona di interesse (es. Monteverde, Prati)"
                value={form.zoneOfInterest}
                onChange={(e) => setForm({ ...form, zoneOfInterest: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                placeholder="Note e preferenze di contatto..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
                  Salva Contatto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
