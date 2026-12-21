'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import ListingContactsCard, { type ListingContact } from '@/components/ListingContactsCard';
import ListingDocumentsCard, { type ListingDocument } from '@/components/ListingDocumentsCard';
import AuctionDetailsCard from '@/components/AuctionDetailsCard';
import PropertyNav from '@/components/PropertyNav';
import ValuationStrip from '@/components/ValuationStrip';
import StrCard from '@/components/StrCard';
import ExitOutcomeCard from '@/components/ExitOutcomeCard';
import RentReferenceCard from '@/components/RentReferenceCard';
import type { RentReference } from '@/lib/rent-reference';
import type { ExitOutcome, ExitReason } from '@/lib/exit-labels';
import { STR_VERDICT, type StrPotential } from '@/lib/str-labels';
import SendPropertyEmail from '@/components/SendPropertyEmail';
import CustomFieldsPanel, { type CustomField } from '@/components/CustomFieldsPanel';
import ZonePicker from '@/components/ZonePicker';
import OwnerCallPanel, { type OwnerContactInfo } from '@/components/OwnerCallPanel';
import type { Valuation } from '@/lib/valuation';
import type { BaitRisk } from '@/lib/bait';
import { LIQUIDITY_LABEL, ROTATION_LABEL, type ZoneLiquidity } from '@/lib/liquidity-labels';
import { isBareOwnership } from '@/lib/bare-ownership';
import type { AuctionDetails } from '@/lib/connectors/auction-extract';
import { TYPE_ICON, TYPE_LABEL } from '@/components/PropertyFilters';
import PhotoGallery from '@/components/PhotoGallery';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpFromLine,
  FileDown,
  Bath,
  BedDouble,
  Bookmark,
  Building2,
  CalendarDays,
  Car,
  CheckCircle2,
  Clock,
  ExternalLink,
  Fence,
  Flower2,
  Gavel,
  Layers,
  MapPin,
  PhoneCall,
  Radar,
  RefreshCw,
  Repeat,
  Ruler,
  Save,
  Sparkles,
  Store,
  Sun,
  ThumbsDown,
  TrendingDown,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import PropertyTitle, { AuctionBadge } from '@/components/PropertyTitle';
import { plainTitle } from '@/lib/auction-title';
import { offScale } from '@/lib/off-scale';
import { waHref } from '@/lib/phone-links';
import { isJunkAdvertiserName } from '@/lib/connectors/advertiser-name';

const RomeMap = dynamic(() => import('@/components/RomeMap'), {
  ssr: false,
  loading: () => <div className="h-56 w-full animate-pulse rounded-xl bg-slate-200" />,
});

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
  geoPrecision?: string | null;
  comune: string;
  municipio: string | null;
  quartiere: string | null;
  latitude: number | null;
  longitude: number | null;
  description: string;
  status: string;
  publishedAt: string;
  lastVerifiedAt: string;
  daysOnMarket: number;
  privateNotes: string | null;
  isDemoData: boolean;
  latestScore: number | null;
  soldPrice?: number | null;
  soldAt?: string | null;
  auctionDetails?: AuctionDetails | null;
  auctionMatches?: { id: string; score: number; reasons: string[]; title: string; price: number; url?: string | null }[] | null;
  ownerContact?: OwnerContactInfo | null;
  customFields?: CustomField[] | null;
  quartiereSource?: string | null;
  listingExtras?: { areas?: Record<string, number>; condoFees?: { monthly: number; text: string }; amenities?: string[]; labels?: string[] } | null;
  removedAt?: string | null;
  exitOutcome?: ExitOutcome | null;
  exitScore?: number | null;
  exitReasons?: ExitReason[] | null;
  relistCount?: number;
  lastRelistedAt?: string | null;
  omiZone?: string | null;
  omiZoneSource?: string | null;
  images: string[];
  contractType: 'VENDITA' | 'AFFITTO';
  advertiserType: 'AGENZIA' | 'PRIVATO';
  advertiserName: string | null;
  advertiserPhone: string | null;
  otherPhones: string | null;
  portal: string | null;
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
    lastSeenAt?: string;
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

interface Comparable {
  id: string;
  title: string;
  price: number;
  pricePerSqm: number;
  surfaceSqm: number;
  quartiere: string | null;
  latestScore?: number | null;
}

const CONDITION_LABEL: Record<string, string> = {
  NUOVA_COSTRUZIONE: 'Nuova costruzione',
  RISTRUTTURATO: 'Ristrutturato',
  OTTIMO: 'Ottimo',
  BUONO: 'Buono',
  ABITABILE: 'Abitabile',
  DA_RISTRUTTURARE: 'Da ristrutturare',
};
const STATUS_LABEL: Record<string, { label: string; tone: string }> = {
  ACTIVE: { label: 'Sul mercato', tone: 'bg-emerald-400/15 text-emerald-200' },
  PRICE_REDUCED: { label: 'Prezzo ribassato', tone: 'bg-rose-400/20 text-rose-200' },
  UNDER_OFFER: { label: 'In trattativa', tone: 'bg-amber-400/20 text-amber-200' },
  REMOVED: { label: 'Ritirato dal mercato', tone: 'bg-violet-400/20 text-violet-200' },
  ARCHIVED: { label: 'Archiviato', tone: 'bg-white/10 text-slate-300' },
};
const OPPORTUNITY_LABEL: Record<string, string> = {
  NEW: 'In osservazione',
  ANALYZING: 'In Opportunità',
  CONTACTED: 'Contattato',
  DISCARDED: 'Scartato',
};
const CONFIDENCE_LABEL: Record<string, string> = { ALTA: 'alta', MEDIA: 'media', BASSA: 'bassa' };

const eur = (n: number) => `€${n.toLocaleString('it-IT')}`;

/** Dati dell'asta scritti dall'importatore in testa alla descrizione ("ASTA GIUDIZIARIA · prezzo base … . "). */
function splitDescription(description: string) {
  let text = description;
  let auction: { label: string; value: string }[] | null = null;
  const m = text.match(/^ASTA GIUDIZIARIA((?: · [^·\n]+?)+)\.\s/);
  if (m) {
    auction = m[1]
      .split(' · ')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((part) => {
        const known: [RegExp, string][] = [
          [/^prezzo base\s+/i, 'Prezzo base'],
          [/^offerta minima\s+/i, 'Offerta minima'],
          [/^tribunale di\s+/i, 'Tribunale'],
          [/^proc\.\s*/i, 'Procedura'],
          [/^data asta\s+/i, 'Data asta'],
        ];
        for (const [re, label] of known) if (re.test(part)) return { label, value: part.replace(re, '') };
        return { label: 'Info', value: part };
      });
    text = text.slice(m[0].length);
  }
  // i contatti hanno la loro scheda: la riga "Contatti:" non si ripete nel testo
  text = text.replace(/\n?Contatti:[\s\S]*$/, '').trim();
  return { auction, text };
}

function BigScore({ score }: { score: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const color = score >= 75 ? '#2dd4bf' : score >= 60 ? '#5eead4' : '#94a3b8';
  return (
    <div className="relative h-24 w-24 shrink-0" title={`Opportunity Score ${score}/100`}>
      <svg viewBox="0 0 60 60" className="h-24 w-24 -rotate-90">
        <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * c} ${c}`}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-center">
        <span>
          <span className="block text-[26px] font-extrabold leading-none tabular-nums text-white">{score}</span>
          <span className="block text-[9px] font-bold uppercase tracking-widest text-teal-200">score</span>
        </span>
      </span>
    </div>
  );
}

function Card({ title, icon: Icon, action, children, tone = 'default' }: { title: string; icon: LucideIcon; action?: ReactNode; children: ReactNode; tone?: 'default' | 'teal' }) {
  return (
    <section className={`rounded-2xl border bg-white p-5 shadow-xs ${tone === 'teal' ? 'border-teal-200' : 'border-slate-200'}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B192C]">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal-50 text-teal-700">
            <Icon className="h-3.5 w-3.5" />
          </span>
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function HeroFact({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5">
      <Icon className="h-4 w-4 shrink-0 text-teal-300" />
      <span className="min-w-0">
        <span className="block text-[10px] leading-tight text-slate-400">{label}</span>
        <span className="block truncate text-[13px] font-bold text-white">{value}</span>
      </span>
    </div>
  );
}

/** €/mq: vendite in euro interi, locazioni con un decimale */
function sqmText(n: number, rent: boolean) {
  return rent ? `€${n.toLocaleString('it-IT', { maximumFractionDigits: 1 })}/mq` : `€${Math.round(n).toLocaleString('it-IT')}/mq`;
}

/** I €/mq dei tre riquadri di valutazione, da mettere accanto al €/mq richiesto. */
function sqmRefs(v: Valuation) {
  const out: { label: string; sqm: number; tone: string; title: string }[] = [];
  if (v.omi) out.push({ label: v.omi.source === 'ANNUNCI' ? 'Stima annunci' : 'OMI', sqm: v.omi.estimateSqm, tone: 'text-teal-300', title: 'Stima OMI al mq per le caratteristiche dell’immobile' });
  if (v.accordo) out.push({ label: 'Accordo', sqm: v.accordo.estimateSqm, tone: 'text-amber-300', title: 'Canone concordato al mq (accordo territoriale)' });
  if (v.sold) out.push({ label: 'Prezzi reali', sqm: v.sold.medianSqm, tone: 'text-amber-300', title: 'Mediana al mq degli atti della zona' });
  if (v.asking) out.push({ label: 'Annunci', sqm: v.asking.realSqm, tone: 'text-sky-300', title: 'Quotazione da annunci al mq' });
  return out;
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
  const [comparables, setComparables] = useState<Comparable[]>([]);
  const [valuation, setValuation] = useState<Valuation | null>(null);
  const [bait, setBait] = useState<BaitRisk | null>(null);
  const [liquidity, setLiquidity] = useState<ZoneLiquidity | null>(null);
  const [str, setStr] = useState<StrPotential | null>(null);
  const [rent, setRent] = useState<RentReference | null>(null);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [omiZoneName, setOmiZoneName] = useState<string | null>(null);
  const [baitOpen, setBaitOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!params.id) return;
    let cancelled = false;
    fetch(`/api/properties/${params.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data) {
          setProperty(data.property);
          setComparables(data.comparables || []);
          setValuation(data.valuation || null);
          setBait(data.bait || null);
          setLiquidity(data.liquidity || null);
          setStr(data.str || null);
          setRent(data.rent || null);
          setOmiZoneName(data.omiZoneName || null);
          setNotes(data.property?.privateNotes || '');
        }
        setLoading(false);
      })
      .catch(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [params.id, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  async function toggleFavorite() {
    await fetch(`/api/properties/${params.id}/favorite`, { method: 'POST' });
    reload();
  }

  async function saveOpportunity(status = 'NEW') {
    const res = await fetch(`/api/properties/${params.id}/opportunity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setMsg(`Stato aggiornato: ${OPPORTUNITY_LABEL[status] || status}.`);
      reload();
    }
  }

  async function rerunAi() {
    const res = await fetch(`/api/properties/${params.id}/analyze`, { method: 'POST' });
    if (res.ok) {
      setMsg('Opportunity Score ricalcolato.');
      reload();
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
      <AppShell title="Scheda immobile" subtitle="Caricamento…">
        <div className="space-y-5 animate-pulse">
          <div className="h-64 rounded-3xl bg-slate-200" />
          <div className="h-24 rounded-2xl bg-slate-200" />
        </div>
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
  const score = property.latestScore ?? ai?.opportunityScore ?? 0;
  const isFav = property.favorites.length > 0;
  const isAuction = property.title.startsWith('[ASTA]');
  const isPreAuction = property.title.startsWith('[PREASTA]');
  const title = property.title.replace(/^\[(PRE)?ASTA\]\s*/, '');
  const { auction, text } = splitDescription(property.description);
  const TypeIcon = TYPE_ICON[property.propertyType] || Building2;
  const status = STATUS_LABEL[property.status] || STATUS_LABEL.ACTIVE;
  const oppStatus = property.opportunities[0]?.status;
  const place = property.quartiere ? `${property.quartiere}, ${property.comune}` : property.comune;
  const features = [
    property.features?.hasElevator && { icon: ArrowUpFromLine, label: 'Ascensore' },
    property.features?.hasBalcony && { icon: Fence, label: 'Balcone' },
    property.features?.hasTerrace && { icon: Sun, label: 'Terrazzo' },
    property.features?.hasGarden && { icon: Flower2, label: 'Giardino' },
    property.features?.hasGarage && { icon: Car, label: 'Box auto' },
    property.features?.hasParking && { icon: Car, label: 'Posto auto' },
  ].filter(Boolean) as { icon: LucideIcon; label: string }[];
  const maxSqm = ai ? Math.max(property.pricePerSqm, ai.zoneAvgAskingSqm, 1) : 1;
  const history = [...property.priceHistory].sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());

  return (
    <AppShell title={title} subtitle={`${place} · ${TYPE_LABEL[property.propertyType] || property.propertyType} · ${property.surfaceSqm} mq`}>
      <div className="space-y-6">
        {/* Hero */}
        <section className="vh-hero relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 shadow-lg sm:p-7">
          <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-teal-500/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />

          <div className="relative">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link href="/ricerca" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white">
                <ArrowLeft className="h-4 w-4" /> Torna alla ricerca
              </Link>
              <PropertyNav id={property.id} contract={property.contractType} />
            </div>

            <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-100">
                    <TypeIcon className="h-3 w-3" /> {TYPE_LABEL[property.propertyType] || property.propertyType}
                  </span>
                  {property.contractType === 'AFFITTO' && (
                    <span className="rounded-md bg-indigo-400/25 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-indigo-100">Locazione</span>
                  )}
                  {property.advertiserType === 'PRIVATO' && (
                    <span className="rounded-md bg-violet-500 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                      Privato{property.portal ? ` · ${property.portal}` : ''}
                    </span>
                  )}
                  {property.soldAt && (
                    <span className="rounded-md bg-rose-500 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">Venduto</span>
                  )}
                  {isPreAuction && (
                    <AuctionBadge kind="PREASTA" className="mr-0 px-2 py-1" />
                  )}
                  {isBareOwnership(property.title, property.description) && (
                    <span className="rounded-md bg-sky-300 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-sky-950" title="C'è un usufrutto: chi compra ottiene la piena proprietà solo alla fine dell'usufrutto. Il prezzo non è confrontabile con il mercato.">
                      Nuda proprietà · con usufrutto
                    </span>
                  )}
                  {isAuction && (
                    <AuctionBadge kind="ASTA" className="mr-0 px-2 py-1" />
                  )}
                  <span className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${status.tone}`}>{status.label}</span>
                  {/* possibile specchietto per le allodole: etichetta piccola, il dettaglio si apre al clic */}
                  {bait && bait.level !== 'BASSO' && (
                    <button
                      type="button"
                      onClick={() => setBaitOpen((o) => !o)}
                      className={`vh-keep inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${bait.level === 'ALTO' ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-700'}`}
                      title="Clicca per vedere i segnali trovati"
                    >
                      <AlertTriangle className="h-3 w-3" /> {bait.level === 'ALTO' ? 'Possibile specchietto' : 'Da verificare'} · {bait.points}/100
                    </button>
                  )}
                  {/* locazioni: canone sopra il massimo dell'accordo territoriale */}
                  {valuation?.accordo?.overMaxPct != null && (
                    <span
                      className="vh-keep inline-flex items-center gap-1 rounded-md bg-orange-500 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white"
                      title={`Il canone richiesto supera del ${valuation.accordo.overMaxPct}% il massimo dell’accordo territoriale (zona ${valuation.accordo.zone})`}
                    >
                      <AlertTriangle className="h-3 w-3" /> Sopra l’accordo +{valuation.accordo.overMaxPct}%
                    </span>
                  )}
                  {/* prezzo al limite alto, o oltre, di tutte le scale di valutazione */}
                  {(() => {
                    const off = offScale(valuation);
                    return off ? (
                      <span
                        className="vh-keep inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-white"
                        title={`Il prezzo al m² è al limite alto o oltre il massimo di tutte le ${off.scales} scale di valutazione (${off.overPct >= 0 ? '+' : ''}${off.overPct}% in media sui massimi)`}
                      >
                        <AlertTriangle className="h-3 w-3" /> Off scale{off.overPct > 0 ? ` +${off.overPct}%` : ''}
                      </span>
                    ) : null;
                  })()}
                  {oppStatus && (
                    <span className="rounded-md bg-teal-400/20 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-teal-100">
                      {OPPORTUNITY_LABEL[oppStatus] || oppStatus}
                    </span>
                  )}
                  {property.isDemoData && (
                    <span className="rounded-md bg-white/10 px-2 py-1 text-[10px] font-bold uppercase text-slate-300">Dati demo</span>
                  )}
                </div>
                <h1 className="text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl">{title}</h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-slate-300">
                  <MapPin className="h-4 w-4 shrink-0 text-teal-300" />
                  {place}
                  {property.municipio ? ` · ${property.municipio}` : ''}
                  {property.comune === 'Roma' && !property.quartiere && (
                    <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950">Quartiere da assegnare</span>
                  )}
                  {property.quartiereSource === 'STRADA' && <span className="text-[11px] text-slate-400">(ricavato dalla via)</span>}
                  {property.quartiereSource === 'ZONA_OMI' && <span className="text-[11px] text-slate-400">(ricavato dalla zona OMI)</span>}
                  {property.omiZone && (
                    <span
                      className="rounded-md bg-teal-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-teal-200"
                      title={
                        property.omiZoneSource === 'COORDINATE'
                          ? 'Zona OMI dalla posizione dell’immobile'
                          : property.omiZoneSource === 'LOCALITA'
                            ? 'Zona OMI indicativa, dalla località citata nell’annuncio'
                            : property.omiZoneSource === 'RICERCA'
                              ? 'Zona OMI indicativa, dalla zona della ricerca da cui è stato esportato l’elenco'
                            : 'Zona OMI ricavata dalla via'
                      }
                    >
                      Zona OMI {property.omiZone}
                      {omiZoneName ? ` · ${omiZoneName}` : ''}
                    </span>
                  )}
                  {property.comune === 'Roma' && (
                    <button onClick={() => setZoneOpen((o) => !o)} className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-teal-200 underline-offset-2 hover:underline">
                      {property.quartiere ? 'cambia quartiere' : 'assegna'}
                    </button>
                  )}
                </div>
                {property.advertiserType === 'AGENZIA' && !isJunkAdvertiserName(property.advertiserName) && (
                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-slate-300">
                    <Store className="h-4 w-4 shrink-0 text-teal-300" />
                    Agenzia
                    <Link
                      href={`/ricerca?agenzia=${encodeURIComponent(property.advertiserName!)}&contract=ALL`}
                      className="font-bold text-white underline decoration-teal-300/60 underline-offset-2 hover:text-teal-200"
                      title="Tutti gli annunci di questa agenzia, in vendita e in locazione"
                    >
                      {property.advertiserName}
                    </Link>
                  </p>
                )}
                {zoneOpen && (
                  <div className="mt-2 inline-block rounded-xl bg-white p-2.5">
                    <ZonePicker
                      propertyId={property.id}
                      initial={property.quartiere || ''}
                      sameStreet={-1}
                      onSaved={(q, others) => {
                        setZoneOpen(false);
                        setMsg(`Quartiere “${q}” assegnato${others ? ` (anche ad altri ${others} immobili sulla stessa via)` : ''}.`);
                        reload();
                      }}
                    />
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{isAuction ? 'Prezzo base' : property.contractType === 'AFFITTO' ? 'Canone mensile' : 'Prezzo richiesto'}</p>
                    <p className="text-4xl font-extrabold tabular-nums tracking-tight text-white">{eur(property.price)}</p>
                  </div>
                  {property.soldPrice && property.soldAt && (
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-rose-300">
                        Venduto il {new Date(property.soldAt).toLocaleDateString('it-IT', { timeZone: 'UTC' })}
                      </p>
                      <p className="text-2xl font-extrabold tabular-nums tracking-tight text-white">
                        {eur(property.soldPrice)}
                        {property.price > 0 && (
                          <span className="ml-2 text-sm font-bold text-rose-200">
                            {Math.round(((property.soldPrice - property.price) / property.price) * 100)}% sul richiesto
                          </span>
                        )}
                      </p>
                    </div>
                  )}
                  <div className="pb-1">
                    <p className="text-sm font-bold tabular-nums text-slate-200">{sqmText(property.price / property.surfaceSqm, property.contractType === 'AFFITTO')}{property.contractType === 'AFFITTO' ? ' al mese' : ''}</p>
                    {ai && ai.deviationPct !== 0 && (
                      <p className={`text-xs font-bold tabular-nums ${ai.deviationPct < 0 ? 'text-emerald-300' : 'text-slate-400'}`}>
                        {ai.deviationPct > 0 ? '+' : ''}
                        {ai.deviationPct}% rispetto alla zona
                      </p>
                    )}
                  </div>
                  {/* €/mq di confronto: OMI, prezzi reali (o accordo per le locazioni), annunci */}
                  {valuation && (
                    <div className="flex flex-wrap gap-1.5 pb-1">
                      {sqmRefs(valuation).map((r) => (
                        <span key={r.label} className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-center" title={r.title}>
                          <span className={`block text-[9px] font-bold uppercase tracking-wider ${r.tone}`}>{r.label}</span>
                          <span className="block text-sm font-extrabold tabular-nums text-white">{sqmText(r.sqm, valuation.kind === 'AFFITTO')}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* caratteristiche principali, subito sotto il prezzo */}
                <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4 xl:grid-cols-8">
                  <HeroFact icon={Ruler} label="Superficie" value={`${property.surfaceSqm} mq`} />
                  <HeroFact icon={Layers} label="Locali" value={property.rooms ?? '—'} />
                  <HeroFact icon={BedDouble} label="Camere" value={property.bedrooms ?? '—'} />
                  <HeroFact icon={Bath} label="Bagni" value={property.bathrooms ?? '—'} />
                  <HeroFact icon={Building2} label="Piano" value={property.floor ?? '—'} />
                  <HeroFact icon={Wrench} label="Stato" value={CONDITION_LABEL[property.condition] || property.condition} />
                  <HeroFact icon={Zap} label="Classe energetica" value={property.energyClass ?? '—'} />
                  <HeroFact
                    icon={CalendarDays}
                    label={`Pubblicato · ${property.daysOnMarket} gg`}
                    value={new Date(property.publishedAt).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                  />
                  {/* esce e rientra: ritirato e ripubblicato (spesso per tornare in cima alle liste) */}
                  {(property.relistCount ?? 0) > 0 && (
                    <div className="vh-keep col-span-2 flex items-center gap-2 rounded-xl bg-orange-500 px-3 py-2 text-white sm:col-span-4 xl:col-span-8">
                      <Repeat className="h-4 w-4 shrink-0" />
                      <span className="text-[13px] font-bold">
                        Esce e rientra: ritirato e ripubblicato {property.relistCount === 1 ? 'una volta' : `${property.relistCount} volte`}
                        {property.lastRelistedAt ? `, l’ultima il ${new Date(property.lastRelistedAt).toLocaleDateString('it-IT')}` : ''}
                      </span>
                      <span className="hidden text-[11px] text-orange-50 sm:inline">· spesso serve a tornare in cima alle liste</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-4 lg:flex-col lg:items-end">
                <BigScore score={score} />
                {ai?.estimatedNegotiation && (
                  <p className="max-w-[220px] text-xs text-slate-300 lg:text-right">
                    Margine di trattativa stimato <strong className="text-white">{ai.estimatedNegotiation.replace(/\s*\(.*\)$/, '')}</strong>
                  </p>
                )}
              </div>
            </div>

            {valuation && <ValuationStrip valuation={valuation} />}

            {/* liquidità della zona OMI e scheda di valutazione stampabile */}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
              {str && (
                <a href="#b-and-b" className="rounded-full border border-white/15 bg-white/5 px-3 py-1 hover:bg-white/10" title="Analisi B&B / affitto breve più sotto">
                  {STR_VERDICT[str.verdict].label}
                  {str.premiumPct !== null ? ` · ${str.premiumPct >= 0 ? '+' : ''}${str.premiumPct}% sull’affitto lungo` : ''}
                </a>
              )}
              {liquidity && (
                <Link href="/analisi/liquidita" className="rounded-full border border-sky-300/30 bg-sky-500/10 px-3 py-1 hover:bg-sky-500/20" title={liquidity.note}>
                  {LIQUIDITY_LABEL[liquidity.level]}
                  {liquidity.indexPct !== null && liquidity.level !== 'DATI_INSUFFICIENTI' && (
                    <> · indice {liquidity.indexPct}% ({liquidity.sold12m} venduti in 12 mesi su {liquidity.forSale} in vendita)</>
                  )}
                </Link>
              )}
              {liquidity?.rotation && liquidity.rotation.level !== 'DATI_INSUFFICIENTI' && (
                <Link href="/analisi/liquidita" className="rounded-full border border-emerald-300/30 bg-emerald-500/10 px-3 py-1 hover:bg-emerald-500/20" title="Quanto si vende nella zona rispetto alle altre">
                  {ROTATION_LABEL[liquidity.rotation.level]} · {liquidity.rotation.score}/100
                  {liquidity.rotation.salesRank ? ` (${liquidity.rotation.salesRank}ª zona per vendite su ${liquidity.rotation.zonesRanked})` : ''}
                </Link>
              )}
              <Link href={`/immobili/${params.id}/valutazione`} className="rounded-full border border-white/20 px-3 py-1 hover:bg-white/10">
                Scheda di valutazione passo passo
              </Link>
            </div>

            {/* possibile specchietto per le allodole: motivi e cosa fare */}
            {bait && bait.level !== 'BASSO' && baitOpen && (
              <div className={`mt-4 rounded-2xl border p-4 ${bait.level === 'ALTO' ? 'border-rose-400/40 bg-rose-500/15' : 'border-rose-300/20 bg-rose-500/5'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-rose-200">
                    {bait.level === 'ALTO' ? 'Possibile specchietto per le allodole' : 'Annuncio da verificare'}
                  </p>
                  <span className="rounded-lg bg-rose-500/25 px-2 py-0.5 text-[11px] font-bold tabular-nums text-rose-100">rischio {bait.points}/100</span>
                </div>
                <p className="mt-1 text-[12px] leading-snug text-rose-100/90">
                  Un annuncio con un prezzo troppo bello per essere vero, messo per far chiamare: l’immobile “è appena stato venduto”, non è quello delle foto o il prezzo è un altro.
                  Questi i segnali trovati:
                </p>
                <ul className="mt-1.5 space-y-0.5">
                  {bait.reasons.map((r, i) => (
                    <li key={i} className="flex gap-1.5 text-[12.5px] leading-snug text-white">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-rose-300" />
                      {r}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] leading-snug text-rose-100/80">
                  Prima di proporlo: chiama e chiedi indirizzo esatto, foto recenti e una visita a breve. Se “è appena stato venduto” ma te ne propongono altri, era uno specchietto.
                </p>
              </div>
            )}

            {property.advertiserType === 'PRIVATO' && property.advertiserPhone && (
              <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl bg-violet-600/90 p-3 sm:p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-violet-200">Proprietario privato</p>
                  <p className="truncate text-lg font-extrabold text-white">
                    {property.advertiserName || 'Privato'} · <span className="tabular-nums">{property.advertiserPhone.replace(/^\+39/, '')}</span>
                  </p>
                  {property.otherPhones && <p className="truncate text-[11px] text-violet-100">Altri numeri: {property.otherPhones}</p>}
                </div>
                <a href={`tel:${property.advertiserPhone}`} className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-violet-700 hover:bg-violet-50">
                  <PhoneCall className="h-4 w-4" /> Chiama
                </a>
                <a
                  href={waHref(property.advertiserPhone)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10"
                >
                  WhatsApp
                </a>
              </div>
            )}

            {(property.advertiserType === 'PRIVATO' || property.ownerContact || property.advertiserPhone) && (
              <OwnerCallPanel
                key={property.id}
                propertyId={property.id}
                advertiserName={property.advertiserName}
                advertiserPhone={property.advertiserPhone}
                otherPhones={property.otherPhones}
                owner={property.ownerContact ?? null}
                onUpdated={(owner) => setProperty((p) => (p ? { ...p, ownerContact: owner } : p))}
              />
            )}

            <div className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-5">
              <button
                onClick={toggleFavorite}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                  isFav ? 'bg-white text-teal-700' : 'border border-white/15 bg-white/5 text-white hover:bg-white/10'
                }`}
              >
                <Bookmark className="h-4 w-4" fill={isFav ? 'currentColor' : 'none'} />
                {isFav ? 'Salvato' : 'Salva'}
              </button>
              <button
                onClick={() => saveOpportunity('ANALYZING')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-teal-400"
              >
                <Radar className="h-4 w-4" /> Aggiungi a Opportunità
              </button>
              <button
                onClick={() => saveOpportunity('CONTACTED')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/10"
              >
                <PhoneCall className="h-4 w-4" /> Segna come contattato
              </button>
              <button
                onClick={() => saveOpportunity('DISCARDED')}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white"
              >
                <ThumbsDown className="h-4 w-4" /> Non interessante
              </button>
              <a
                href={`/api/properties/${property.id}/pdf`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/10"
                title="Scarica la scheda completa in PDF (documento interno, con contatti e note)"
              >
                <FileDown className="h-4 w-4" /> PDF completo
              </a>
              <a
                href={`/api/properties/${property.id}/pdf?cliente=1`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/10"
                title="Scheda da dare al cliente: senza contatti, score, note interne e link ai portali"
              >
                <FileDown className="h-4 w-4" /> PDF per il cliente
              </a>
              <SendPropertyEmail propertyId={property.id} title={plainTitle(property.title)} url={property.listings.find((l) => l.originalUrl)?.originalUrl} />
            </div>
          </div>
        </section>

        {msg && (
          <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{msg}</span>
            <button onClick={() => setMsg(null)} className="font-bold text-teal-700">
              ✕
            </button>
          </div>
        )}

        <PhotoGallery
          images={property.images || []}
          title={title}
          sourceUrl={property.listings.find((l) => l.originalUrl)?.originalUrl}
          propertyId={property.id}
          onChanged={(images) => setProperty((p) => (p ? { ...p, images } : p))}
        />


        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* Colonna principale */}
          <div className="min-w-0 space-y-6">
            {/* affitti: il canone di riferimento prima di tutto (concordato, OMI, annunci) */}
            {rent && property.contractType === 'AFFITTO' && <RentReferenceCard rent={rent} contractType={property.contractType} />}
            {property.status === 'REMOVED' && property.exitOutcome && (
              <ExitOutcomeCard
                outcome={property.exitOutcome}
                score={property.exitScore ?? null}
                reasons={property.exitReasons ?? []}
                removedAt={property.removedAt}
                days={property.daysOnMarket} contract={property.contractType}
              />
            )}
            {str && <StrCard str={str} contractType={property.contractType} />}
            {rent && property.contractType !== 'AFFITTO' && <RentReferenceCard rent={rent} contractType={property.contractType} />}
            {auction && (
              <Card title="Dati dell’asta" icon={Gavel}>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {auction.map((a, i) => (
                    <div
                      key={`${a.label}-${i}`}
                      className={`rounded-xl px-3 py-2.5 ${a.label === 'Data asta' ? 'bg-amber-50 ring-1 ring-amber-200' : 'bg-slate-50'}`}
                    >
                      <p className="text-[11px] text-slate-500">{a.label}</p>
                      <p className="text-sm font-extrabold tabular-nums text-[#0B192C]">{a.value}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[11px] text-slate-500">
                  Prima di offrire leggi perizia e avviso di vendita: stato di occupazione, abusi e oneri sono descritti lì.
                </p>
              </Card>
            )}

            {property.auctionMatches && property.auctionMatches.length > 0 && (
              <Card title={auction ? 'Lo stesso immobile in un annuncio normale?' : 'Questo annuncio sembra un’asta già caricata'} icon={Gavel}>
                <p className="mb-3 text-[12px] text-slate-500">
                  {auction
                    ? 'Annunci di agenzie o privati che parlano di un’asta e somigliano a questa: chi li pubblica può avere informazioni o un accordo con il creditore.'
                    : 'Il testo parla di un’asta e l’immobile somiglia a un’asta che abbiamo già: lì trovi base d’asta, data, perizia e delegato.'}
                </p>
                <ul className="space-y-2">
                  {property.auctionMatches.map((m) => (
                    <li key={m.id} className="rounded-xl bg-slate-50 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${m.score >= 80 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}
                        >
                          {m.score >= 80 ? 'Quasi certo' : 'Probabile'} · {m.score}
                        </span>
                        <Link href={`/immobili/${m.id}`} className="text-sm font-semibold text-[#0B192C] hover:underline">
                          <PropertyTitle title={m.title} max={90} />
                        </Link>
                        <span className="text-sm tabular-nums text-slate-600">{m.price.toLocaleString('it-IT')} €</span>
                        {m.url && (
                          <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline">
                            originale <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <p className="mt-1 text-[12px] text-slate-600">{m.reasons.join(' · ')}</p>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <Card title="Descrizione" icon={Sparkles}>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{text || '—'}</p>
              {features.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {features.map((f) => (
                    <span
                      key={f.label}
                      className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800"
                    >
                      <f.icon className="h-3.5 w-3.5" /> {f.label}
                    </span>
                  ))}
                </div>
              )}
            </Card>

            <Card
              title="Perché questo score"
              icon={Radar}
              tone="teal"
              action={
                <button onClick={rerunAi} className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline">
                  <RefreshCw className="h-3 w-3" /> Ricalcola
                </button>
              }
            >
              {ai ? (
                <div className="space-y-4">
                  <div className="space-y-2.5 rounded-xl bg-slate-50 p-4">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Questo immobile</span>
                        <span className="font-extrabold tabular-nums text-[#0B192C]">{eur(property.pricePerSqm)}/mq</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-200">
                        <div className="h-2.5 rounded-full bg-teal-600" style={{ width: `${(property.pricePerSqm / maxSqm) * 100}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Immobili simili in zona (mediana)</span>
                        <span className="font-extrabold tabular-nums text-[#0B192C]">{eur(ai.zoneAvgAskingSqm)}/mq</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-200">
                        <div className="h-2.5 rounded-full bg-slate-500" style={{ width: `${(ai.zoneAvgAskingSqm / maxSqm) * 100}%` }} />
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Attendibilità del confronto: <strong className="text-slate-700">{CONFIDENCE_LABEL[ai.confidenceLevel] || ai.confidenceLevel}</strong>
                      {' · '}aggiornato il {new Date(ai.analyzedAt).toLocaleDateString('it-IT')}
                    </p>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-700">{ai.summary}</p>

                  <div className="grid gap-4 md:grid-cols-2">
                    {ai.strengths.length > 0 && (
                      <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                        <p className="mb-2 text-xs font-extrabold text-emerald-800">Punti di forza</p>
                        <ul className="space-y-1.5">
                          {ai.strengths.map((s, i) => (
                            <li key={i} className="flex items-start gap-1.5 text-xs text-slate-700">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              {s}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {ai.risks.length > 0 && (
                      <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
                        <p className="mb-2 text-xs font-extrabold text-amber-800">Da verificare</p>
                        <ul className="space-y-1.5">
                          {ai.risks.map((r, i) => (
                            <li key={i} className="flex items-start gap-1.5 text-xs text-slate-700">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                              {r}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  <p className="border-t border-slate-100 pt-2 text-[10px] text-slate-400">{ai.disclaimer}</p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Nessuna analisi disponibile: premi “Ricalcola”.</p>
              )}
            </Card>

            {(property.listingExtras || (property.relistCount ?? 0) > 0) && (
              <Card title="Dall’annuncio" icon={Layers}>
                {property.listingExtras?.labels && property.listingExtras.labels.length > 0 && (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {property.listingExtras.labels.map((l) => (
                      <span
                        key={l}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          /VENDUTO|AFFITTATO$|TRATTATIVA|COMPROMESSO|RISERVATO/.test(l) ? 'bg-rose-100 text-rose-800' : 'bg-violet-100 text-violet-800'
                        }`}
                      >
                        {l}
                      </span>
                    ))}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  {property.listingExtras?.areas && Object.keys(property.listingExtras.areas).length > 0 && (
                    <div className="rounded-xl bg-slate-50 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Superfici accessorie</p>
                      <ul className="mt-1 space-y-0.5 text-sm text-slate-800">
                        {Object.entries(property.listingExtras.areas).map(([k, v]) => (
                          <li key={k} className="flex justify-between gap-3">
                            <span className="capitalize">{k}</span>
                            <span className="font-semibold tabular-nums">{v.toLocaleString('it-IT')} m²</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Spese condominiali</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">
                      {property.listingExtras?.condoFees
                        ? property.listingExtras.condoFees.monthly === 0
                          ? 'Nessuna'
                          : `${property.listingExtras.condoFees.monthly.toLocaleString('it-IT')} € al mese`
                        : 'Non indicate nell’annuncio'}
                    </p>
                    {property.listingExtras?.condoFees?.text && property.listingExtras.condoFees.monthly > 0 && (
                      <p className="text-[11px] text-slate-500">“{property.listingExtras.condoFees.text}”</p>
                    )}
                  </div>
                  {property.listingExtras?.amenities && property.listingExtras.amenities.length > 0 && (
                    <div className="rounded-xl bg-slate-50 p-3 sm:col-span-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Servizi e dotazioni</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {property.listingExtras.amenities.map((a) => (
                          <span key={a} className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
                            {a}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {(property.relistCount ?? 0) > 0 && (
                    <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">
                      <strong>Ripubblicato {property.relistCount === 1 ? 'una volta' : `${property.relistCount} volte`}</strong> dopo essere stato ritirato
                      {property.lastRelistedAt ? ` (ultima il ${new Date(property.lastRelistedAt).toLocaleDateString('it-IT')})` : ''}: spesso serve a tornare in cima alle liste.
                    </div>
                  )}
                </div>
              </Card>
            )}

            <Card title="Storia del prezzo" icon={TrendingDown}>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="h-3.5 w-3.5" /> Pubblicato il {new Date(property.publishedAt).toLocaleDateString('it-IT')}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> Online da {property.daysOnMarket} giorni
                </span>
                <span className="inline-flex items-center gap-1">
                  <RefreshCw className="h-3.5 w-3.5" /> Verificato il {new Date(property.lastVerifiedAt).toLocaleDateString('it-IT')}
                </span>
              </div>
              <ol className="mt-4 space-y-0">
                {history.map((h, i) => (
                  <li key={h.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < history.length - 1 && <span className="absolute left-[7px] top-4 h-full w-px bg-slate-200" />}
                    <span
                      className={`relative mt-1 h-[15px] w-[15px] shrink-0 rounded-full border-[3px] border-white ring-1 ${
                        h.changePct !== null && h.changePct < 0 ? 'bg-emerald-500 ring-emerald-200' : 'bg-slate-400 ring-slate-200'
                      }`}
                    />
                    <div className="flex flex-1 flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold tabular-nums text-[#0B192C]">
                          {eur(h.price)}{' '}
                          <span className="text-xs font-semibold text-slate-500">· {eur(h.pricePerSqm)}/mq</span>
                        </p>
                        <p className="text-[11px] text-slate-500">{h.note || '—'}</p>
                      </div>
                      <div className="text-right">
                        {h.changePct !== null && (
                          <p className={`text-xs font-extrabold tabular-nums ${h.changePct < 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {h.changePct > 0 ? '+' : ''}
                            {h.changePct}%
                          </p>
                        )}
                        <p className="text-[11px] tabular-nums text-slate-400">{new Date(h.recordedAt).toLocaleDateString('it-IT')}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>

            {comparables.length > 0 && (
              <Card title="Immobili simili nella stessa zona" icon={Building2}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {comparables.map((c) => {
                    const diff = Math.round(((c.pricePerSqm - property.pricePerSqm) / Math.max(property.pricePerSqm, 1)) * 100);
                    return (
                      <Link
                        key={c.id}
                        href={`/immobili/${c.id}`}
                        className="group rounded-xl border border-slate-100 bg-slate-50 p-3 transition hover:border-teal-500 hover:bg-white"
                      >
                        <p className="truncate text-xs font-bold text-slate-800 group-hover:text-teal-700"><PropertyTitle title={c.title} /></p>
                        <div className="mt-1 flex items-baseline justify-between gap-2">
                          <p className="text-sm font-extrabold tabular-nums text-[#0B192C]">{eur(c.price)}</p>
                          <p className="text-[11px] tabular-nums text-slate-500">
                            {c.surfaceSqm} mq · {eur(c.pricePerSqm)}/mq{' '}
                            <span className={`font-bold ${diff > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                              ({diff > 0 ? '+' : ''}
                              {diff}%)
                            </span>
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] text-slate-500">Tra parentesi: quanto costa in più (o in meno) al mq rispetto a questo immobile.</p>
              </Card>
            )}
          </div>

          {/* Colonna laterale */}
          <aside className="space-y-6 lg:sticky lg:top-20">
            {property.auctionDetails && <AuctionDetailsCard details={property.auctionDetails} />}

            <CustomFieldsPanel
              kind="property"
              fields={property.customFields}
              onSave={async (fields) => {
                const res = await fetch(`/api/properties/${property.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customFields: fields }) });
                if (!res.ok) return 'Salvataggio non riuscito';
                setProperty((p) => (p ? { ...p, customFields: fields } : p));
                return null;
              }}
            />

            <ListingDocumentsCard listings={property.listings} />

            <ListingContactsCard listings={property.listings} propertyTitle={plainTitle(property.title)} propertyId={property.id} />

            <Card title="Posizione" icon={MapPin}>
              {property.latitude && property.longitude ? (
                <RomeMap properties={[property]} fitToResults maxZoom={property.geoPrecision === 'CIVICO' || property.geoPrecision === 'CIVICO_VICINO' ? 17 : property.geoPrecision === 'VIA' ? 15 : 13} className="h-56" />
              ) : (
                <div className="grid h-24 place-items-center rounded-xl bg-slate-50 text-xs text-slate-400">Posizione non disponibile</div>
              )}
              <p className="mt-2 text-[11px] text-slate-500">
                {property.isAddressVerified && property.address
                  ? property.address
                  : property.geoPrecision === 'CIVICO'
                    ? `${property.address || 'Indirizzo dall’annuncio'}: posizione sul civico indicato dall’inserzionista (non verificato).`
                    : property.geoPrecision === 'CIVICO_VICINO'
                      ? `${property.address || 'Indirizzo dall’annuncio'}: civico non presente sulla mappa, posizione sul civico più vicino della stessa via.`
                      : property.geoPrecision === 'VIA'
                        ? `${property.address || 'Via dall’annuncio'}: posizione sulla via indicata (senza civico), nel tratto più vicino alla zona.`
                        : property.address
                          ? `${property.address} (via indicata dall’annuncio, non trovata sulla mappa: posizione indicativa della zona)`
                          : 'Posizione indicativa della zona: l’annuncio non indica la via.'}
              </p>
            </Card>

            <Card title="Note private" icon={Save}>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Valutazioni, contatti col proprietario, esito del sopralluogo… (visibili solo al team)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              <button
                onClick={saveNotes}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700"
              >
                <Save className="h-3.5 w-3.5" /> Salva note
              </button>
            </Card>

            <Card title="Fonti" icon={ExternalLink}>
              <div className="space-y-1.5">
                {property.listings.map((l) => {
                  let host = l.source.name;
                  try {
                    if (l.originalUrl) host = new URL(l.originalUrl).hostname.replace(/^www\./, '');
                  } catch {
                    // URL non valido
                  }
                  return (
                    <div key={l.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-slate-800">{host}</p>
                        <p className="text-[10px] text-slate-500">
                          {l.isActive === false ? 'Annuncio non più online' : 'Annuncio online'} · corrispondenza{' '}
                          {Math.round(l.dedupConfidence * 100)}%
                        </p>
                      </div>
                      {l.originalUrl && (
                        <a
                          href={l.originalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-bold text-teal-700 hover:underline"
                        >
                          Apri <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
