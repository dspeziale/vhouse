'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { ArrowLeft, Trash2, Plus, Phone, Mail, ShieldCheck } from 'lucide-react';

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
  notes: string | null;
  buyerProfile: {
    id: string;
    proposals: Array<{
      id: string;
      status: string;
      property: { id: string; title: string; price: number; quartiere: string | null };
    }>;
  } | null;
  interactions: Array<{
    id: string;
    channel: string;
    summary: string;
    occurredAt: string;
    user: { name: string };
  }>;
  deals: Array<{
    id: string;
    title: string;
    pipelineType: string;
    stage: { name: string };
  }>;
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
  const [properties, setProperties] = useState<Array<{ id: string; title: string; price: number }>>([]);
  const [selectedProp, setSelectedProp] = useState('');
  const [channel, setChannel] = useState('TELEFONO');
  const [summary, setSummary] = useState('');

  async function load() {
    const [cRes, pRes] = await Promise.all([
      fetch(`/api/contacts/${params.id}`),
      fetch('/api/properties?limit=1000'),
    ]);
    if (cRes.ok) {
      const d = await cRes.json();
      setContact(d.contact);
    }
    if (pRes.ok) {
      const p = await pRes.json();
      setProperties(p.properties || []);
      if (p.properties?.[0]?.id) setSelectedProp(p.properties[0].id);
    }
  }

  useEffect(() => {
    if (params.id) load();
  }, [params.id]);

  async function addInteraction(e: React.FormEvent) {
    e.preventDefault();
    if (!summary.trim()) return;
    await fetch(`/api/contacts/${params.id}/interactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, summary }),
    });
    setSummary('');
    load();
  }

  async function proposeProperty() {
    if (!selectedProp) return;
    await fetch(`/api/contacts/${params.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposePropertyId: selectedProp }),
    });
    load();
  }

  async function gdprDelete() {
    if (!window.confirm('Confermi la cancellazione definitiva GDPR di questo contatto?')) return;
    const res = await fetch(`/api/contacts/${params.id}`, { method: 'DELETE' });
    if (res.ok) router.push('/contatti');
  }

  if (!contact) {
    return (
      <AppShell title="Scheda Cliente">
        <div className="h-48 rounded-2xl bg-slate-200 animate-pulse" />
      </AppShell>
    );
  }

  return (
    <AppShell
      title={`${contact.firstName} ${contact.lastName}`}
      subtitle={`${contact.category} • ${contact.zoneOfInterest || 'Roma'}`}
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/contatti" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <ArrowLeft className="h-4 w-4" /> Torna ai contatti
          </Link>
          <button
            onClick={gdprDelete}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" /> Cancella dati (GDPR)
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0B192C]">Dati Cliente &amp; GDPR</h3>
            <p className="flex items-center gap-2 text-xs text-slate-700">
              <Phone className="h-3.5 w-3.5 text-teal-600" /> {contact.phone || '—'}
            </p>
            <p className="flex items-center gap-2 text-xs text-slate-700">
              <Mail className="h-3.5 w-3.5 text-teal-600" /> {contact.email || '—'}
            </p>
            <p className="text-xs text-slate-600">
              Budget / Valore: <strong>{contact.budgetOrPrice ? `€${contact.budgetOrPrice.toLocaleString('it-IT')}` : '—'}</strong>
            </p>
            <p className="flex items-center gap-1.5 text-[11px] text-teal-800 bg-teal-50 rounded-lg p-2">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Base giuridica: {contact.legalBasis}
            </p>
            {contact.notes && (
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                {contact.notes}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100">
              <h4 className="text-xs font-bold text-slate-700 mb-2">Trattative collegate</h4>
              {contact.deals.map((d) => (
                <div key={d.id} className="text-xs py-1">
                  <span className="font-semibold">{d.title}</span> — {d.stage.name}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-6">
            {contact.buyerProfile && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#0B192C]">
                  Lista Personalizzata Immobili Proposti all&apos;Acquirente
                </h3>
                <div className="flex gap-2">
                  <select
                    value={selectedProp}
                    onChange={(e) => setSelectedProp(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} (€{p.price.toLocaleString('it-IT')})
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={proposeProperty}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Plus className="h-3.5 w-3.5" /> Proponi
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {contact.buyerProfile.proposals.map((pr) => (
                    <div key={pr.id} className="flex items-center justify-between py-2.5 text-xs">
                      <Link href={`/immobili/${pr.property.id}`} className="font-semibold text-[#0B192C] hover:text-teal-700">
                        {pr.property.title} ({pr.property.quartiere || 'Roma'})
                      </Link>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
                        {pr.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0B192C]">Storico Interazioni</h3>
              <form onSubmit={addInteraction} className="flex flex-col sm:flex-row gap-2">
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="TELEFONO">Telefono</option>
                  <option value="EMAIL">Email</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="INCONTRO">Incontro</option>
                  <option value="SOPRALLUOGO">Sopralluogo</option>
                </select>
                <input
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Registra esito chiamata o incontro..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132844]"
                >
                  Registra
                </button>
              </form>

              <div className="divide-y divide-slate-100">
                {contact.interactions.map((i) => (
                  <div key={i.id} className="py-2.5 text-xs">
                    <div className="flex justify-between text-slate-400 mb-0.5">
                      <span className="font-bold text-teal-700">{i.channel}</span>
                      <span>
                        {new Date(i.occurredAt).toLocaleString('it-IT')} • {i.user.name}
                      </span>
                    </div>
                    <p className="text-slate-700">{i.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
