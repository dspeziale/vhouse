'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import ListingContactsCard, { type ListingContact } from '@/components/ListingContactsCard';
import ListingDocumentsCard, { type ListingDocument } from '@/components/ListingDocumentsCard';
import {
  ArrowLeft,
  Bookmark,
  Radar,
  RefreshCw,
  ExternalLink,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Save,
} from 'lucide-react';

interface PropertyDetail {
  id: string;
  title: string;
  propertyType: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number;
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  floor: string | null;
  condition: string;
  energyClass: string | null;
  address: string | null;
  isAddressVerified: boolean;
  comune: string;
  municipio: string | null;
  quartiere: string | null;
  description: string;
  status: string;
  publishedAt: string;
  lastVerifiedAt: string;
  daysOnMarket: number;
  privateNotes: string | null;
  isDemoData: boolean;
  features: {
    hasElevator: boolean;
    hasBalcony: boolean;
    hasTerrace: boolean;
    hasGarden: boolean;
    hasGarage: boolean;
    hasParking: boolean;
  } | null;
  listings: Array<{
    id: string;
    originalUrl: string | null;
    rawPrice: number;
    dedupConfidence: number;
    isActive?: boolean;
    contacts?: ListingContact[] | null;
    documents?: ListingDocument[] | null;
    source: { name: string; type: string };
  }>;
  priceHistory: Array<{
    id: string;
    price: number;
    pricePerSqm: number;
    changePct: number | null;
    recordedAt: string;
    note: string | null;
  }>;
  aiAnalyses: Array<{
    id: string;
    opportunityScore: number;
    zoneAvgAskingSqm: number;
    deviationPct: number;
    estimatedNegotiation: string | null;
    strengths: string[];
    risks: string[];
    summary: string;
    confidenceLevel: string;
    modelUsed: string;
    disclaimer: string;
    analyzedAt: string;
  }>;
  favorites: Array<{ id: string }>;
  opportunities: Array<{ id: string; status: string }>;
}

export default function PropertyDetailPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Caricamento...</div>}>
      <PropertyDetailContent />
    </Suspense>
  );
}

function PropertyDetailContent() {
  const params = useParams<{ id: string }>();
  const [property, setProperty] = useState<PropertyDetail | null>(null);
  const [comparables, setComparables] = useState<Array<{
    id: string;
    title: string;
    price: number;
    pricePerSqm: number;
    surfaceSqm: number;
    quartiere: string | null;
  }>>([]);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch(`/api/properties/${params.id}`);
    if (res.ok) {
      const data = await res.json();
      setProperty(data.property);
      setComparables(data.comparables || []);
      setNotes(data.property?.privateNotes || '');
    }
    setLoading(false);
  }

  useEffect(() => {
    if (params.id) load();
  }, [params.id]);

  async function toggleFavorite() {
    await fetch(`/api/properties/${params.id}/favorite`, { method: 'POST' });
    load();
  }

  async function saveOpportunity(status = 'NEW') {
    const res = await fetch(`/api/properties/${params.id}/opportunity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setMsg(`Immobile salvato in Opportunity Radar (${status}).`);
      load();
    }
  }

  async function rerunAi() {
    const res = await fetch(`/api/properties/${params.id}/analyze`, { method: 'POST' });
    if (res.ok) {
      setMsg('Analisi AI e Opportunity Score aggiornati.');
      load();
    }
  }

  async function saveNotes() {
    const res = await fetch(`/api/properties/${params.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ privateNotes: notes }),
    });
    if (res.ok) setMsg('Note private salvate.');
  }

  if (loading) {
    return (
      <AppShell title="Scheda Immobile" subtitle="Caricamento dettagli...">
        <div className="h-64 rounded-2xl bg-slate-200 animate-pulse" />
      </AppShell>
    );
  }

  if (!property) {
    return (
      <AppShell title="Immobile non trovato">
        <Link href="/ricerca" className="text-sm text-teal-700 hover:underline">
          ← Torna alla ricerca
        </Link>
      </AppShell>
    );
  }

  const ai = property.aiAnalyses[0];
  const isFav = property.favorites.length > 0;

  return (
    <AppShell
      title={property.title}
      subtitle={`${property.quartiere || property.comune} • ${property.propertyType} • ${property.surfaceSqm} mq`}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/ricerca"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#0B192C]"
          >
            <ArrowLeft className="h-4 w-4" /> Torna alla ricerca
          </Link>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={toggleFavorite}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                isFav
                  ? 'border-teal-600 bg-teal-50 text-teal-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Bookmark className="h-4 w-4" fill={isFav ? 'currentColor' : 'none'} />
              {isFav ? 'Salvato' : 'Salva nei preferiti'}
            </button>
            <button
              onClick={() => saveOpportunity('ANALYZING')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Radar className="h-4 w-4" /> Aggiungi a Opportunità
            </button>
            <button
              onClick={() => saveOpportunity('CONTACTED')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132844]"
            >
              Segna come contattato
            </button>
            <button
              onClick={() => saveOpportunity('DISCARDED')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Non interessante
            </button>
          </div>
        </div>

        {msg && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Column */}
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    {property.isDemoData && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        DATI DEMO
                      </span>
                    )}
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {property.status}
                    </span>
                    <span className="text-xs text-slate-500">
                      Online da {property.daysOnMarket} giorni
                    </span>
                  </div>
                  <p className="text-3xl font-bold text-[#0B192C]">
                    €{property.price.toLocaleString('it-IT')}
                    <span className="ml-2 text-sm font-medium text-slate-500">
                      (prezzo richiesto • €{property.pricePerSqm.toLocaleString('it-IT')}/mq)
                    </span>
                  </p>
                </div>

                <div className="text-right text-xs text-slate-500">
                  <p className="flex items-center justify-end gap-1 font-medium text-slate-700">
                    <MapPin className="h-3.5 w-3.5 text-teal-600" />
                    {property.quartiere || property.comune}
                    {property.municipio ? `, ${property.municipio}` : ''}
                  </p>
                  <p>
                    {property.isAddressVerified && property.address
                      ? property.address
                      : 'Indirizzo esatto non pubblico (posizione approssimativa)'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-xl bg-slate-50 p-4 text-center">
                <div>
                  <p className="text-[11px] text-slate-500">Superficie</p>
                  <p className="text-sm font-bold">{property.surfaceSqm} mq</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Locali</p>
                  <p className="text-sm font-bold">{property.rooms ?? '—'}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Piano</p>
                  <p className="text-sm font-bold">{property.floor ?? '—'}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Stato</p>
                  <p className="text-sm font-bold">{property.condition}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Classe Energ.</p>
                  <p className="text-sm font-bold">{property.energyClass ?? '—'}</p>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-[#0B192C] mb-1.5">Descrizione</h3>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {property.description}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {property.features?.hasElevator && <FeatureBadge label="Ascensore" />}
                {property.features?.hasBalcony && <FeatureBadge label="Balcone" />}
                {property.features?.hasTerrace && <FeatureBadge label="Terrazzo" />}
                {property.features?.hasGarden && <FeatureBadge label="Giardino" />}
                {property.features?.hasGarage && <FeatureBadge label="Box auto" />}
                {property.features?.hasParking && <FeatureBadge label="Posto auto" />}
              </div>
            </div>

            {/* Price History */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h3 className="text-sm font-bold text-[#0B192C] mb-3">
                Storico variazioni prezzo richiesto
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="py-2">Data</th>
                      <th className="py-2">Prezzo</th>
                      <th className="py-2">€/mq</th>
                      <th className="py-2">Variazione</th>
                      <th className="py-2">Nota</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {property.priceHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2.5">
                          {new Date(h.recordedAt).toLocaleDateString('it-IT')}
                        </td>
                        <td className="py-2.5 font-semibold">
                          €{h.price.toLocaleString('it-IT')}
                        </td>
                        <td className="py-2.5">€{h.pricePerSqm.toLocaleString('it-IT')}</td>
                        <td className="py-2.5">
                          {h.changePct !== null ? (
                            <span
                              className={`font-bold ${
                                h.changePct < 0 ? 'text-teal-700' : 'text-rose-600'
                              }`}
                            >
                              {h.changePct > 0 ? '+' : ''}
                              {h.changePct}%
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 text-slate-500">{h.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Private Notes */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h3 className="text-sm font-bold text-[#0B192C] mb-2">
                Note private dell&apos;agente (non pubbliche)
              </h3>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Inserisci valutazioni personali, contatti proprietario, esiti sopralluogo..."
                className="w-full rounded-lg border border-slate-300 p-3 text-sm mb-2"
              />
              <button
                onClick={saveNotes}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132844]"
              >
                <Save className="h-3.5 w-3.5" /> Salva note
              </button>
            </div>
          </div>

          {/* Right Column: AI Opportunity Radar & Sources */}
          <div className="space-y-6">
            <ListingDocumentsCard listings={property.listings} />

            <ListingContactsCard listings={property.listings} propertyTitle={property.title} propertyId={property.id} />

            <div className="rounded-2xl border border-teal-200 bg-white p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B192C] flex items-center gap-1.5">
                  <Radar className="h-4 w-4 text-teal-600" /> Opportunity Score AI
                </h3>
                <button
                  onClick={rerunAi}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                >
                  <RefreshCw className="h-3 w-3" /> Ricalcola
                </button>
              </div>

              {ai ? (
                <>
                  <div className="flex items-center gap-4">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0B192C] text-2xl font-bold text-teal-400">
                      {ai.opportunityScore}
                    </div>
                    <div className="text-xs space-y-0.5">
                      <p className="font-semibold text-slate-900">
                        Media richiesta zona: €{ai.zoneAvgAskingSqm.toLocaleString('it-IT')}/mq
                      </p>
                      <p
                        className={`font-bold ${
                          ai.deviationPct < 0 ? 'text-teal-700' : 'text-amber-700'
                        }`}
                      >
                        Scostamento: {ai.deviationPct > 0 ? '+' : ''}
                        {ai.deviationPct}%
                      </p>
                      <p className="text-slate-500">
                        Attendibilità: <strong>{ai.confidenceLevel}</strong>
                      </p>
                    </div>
                  </div>

                  {ai.estimatedNegotiation && (
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <span className="text-slate-500">Margine trattativa stimato: </span>
                      <strong className="text-[#0B192C]">{ai.estimatedNegotiation}</strong>
                    </div>
                  )}

                  <p className="text-xs text-slate-700 leading-relaxed">{ai.summary}</p>

                  {ai.strengths.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold text-teal-800">Punti di forza</p>
                      {ai.strengths.map((s, i) => (
                        <p key={i} className="flex items-start gap-1.5 text-xs text-slate-700">
                          <CheckCircle2 className="h-3.5 w-3.5 text-teal-600 shrink-0 mt-0.5" />
                          {s}
                        </p>
                      ))}
                    </div>
                  )}

                  {ai.risks.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold text-amber-800">Criticità / Verifiche</p>
                      {ai.risks.map((r, i) => (
                        <p key={i} className="flex items-start gap-1.5 text-xs text-slate-700">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                          {r}
                        </p>
                      ))}
                    </div>
                  )}

                  <p className="border-t border-slate-100 pt-2 text-[10px] text-slate-400">
                    {ai.disclaimer}
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-500">Nessuna analisi disponibile.</p>
              )}
            </div>

            {/* Sources & Deduplication */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-[#0B192C]">Fonti collegate</h3>
              {property.listings.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{l.source.name}</p>
                    <p className="text-[10px] text-slate-500">
                      Affidabilità deduplica: {Math.round(l.dedupConfidence * 100)}%
                    </p>
                  </div>
                  {l.originalUrl && (
                    <a
                      href={l.originalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-teal-700 hover:underline flex items-center gap-1"
                    >
                      Link <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>

            {/* Similar properties */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-[#0B192C]">Comparabili nella stessa zona</h3>
              {comparables.length === 0 ? (
                <p className="text-xs text-slate-500">Nessun comparabile in zona.</p>
              ) : (
                comparables.map((c) => (
                  <Link
                    key={c.id}
                    href={`/immobili/${c.id}`}
                    className="block rounded-lg border border-slate-100 p-2.5 hover:border-teal-500 transition"
                  >
                    <p className="text-xs font-semibold text-slate-900 truncate">{c.title}</p>
                    <p className="text-[11px] text-slate-500">
                      €{c.price.toLocaleString('it-IT')} • {c.surfaceSqm} mq • €
                      {c.pricePerSqm.toLocaleString('it-IT')}/mq
                    </p>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function FeatureBadge({ label }: { label: string }) {
  return (
    <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
      {label}
    </span>
  );
}
