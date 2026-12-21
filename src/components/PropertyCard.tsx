'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Bookmark, Building2, Clock, FileText, Phone, Sparkles, Store, TrendingDown } from 'lucide-react';
import { isJunkAdvertiserName } from '@/lib/connectors/advertiser-name';
import { AuctionBadge } from '@/components/PropertyTitle';
import { TYPE_ICON, TYPE_LABEL } from '@/components/PropertyFilters';
import PropertyPhoto from '@/components/PropertyPhoto';
import { isBareOwnership } from '@/lib/bare-ownership';
import { DeviationBadge, KeyFacts, PriceTag, ZoneLine } from '@/components/PropertyFacts';

const CALL_LABEL: Record<string, string> = {
  DA_CONTATTARE: 'Da contattare',
  CONTATTATO: 'Contattato',
  INTERESSATO: 'Interessato',
  APPUNTAMENTO: 'Appuntamento',
  RICHIAMARE: 'Da richiamare',
  NON_RISPONDE: 'Non risponde',
  NON_INTERESSATO: 'Non interessato',
  NUMERO_ERRATO: 'Numero errato',
};
const CALL_TONE: Record<string, string> = {
  DA_CONTATTARE: 'bg-slate-100 text-slate-600',
  CONTATTATO: 'bg-sky-50 text-sky-700',
  INTERESSATO: 'bg-emerald-50 text-emerald-700',
  APPUNTAMENTO: 'bg-emerald-50 text-emerald-700',
  RICHIAMARE: 'bg-amber-50 text-amber-800',
  NON_RISPONDE: 'bg-orange-50 text-orange-700',
  NON_INTERESSATO: 'bg-rose-50 text-rose-700',
  NUMERO_ERRATO: 'bg-slate-100 text-slate-500',
};

export interface PropertyItem {
  id: string;
  title: string;
  description?: string | null;
  propertyType: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm?: number | null;
  rooms: number | null;
  bathrooms?: number | null;
  bedrooms?: number | null;
  floor?: string | null;
  condition?: string;
  comune: string;
  municipio?: string | null;
  omiZone?: string | null;
  quartiere: string | null;
  status?: string;
  daysOnMarket?: number;
  images?: string[];
  contractType?: 'VENDITA' | 'AFFITTO';
  advertiserType?: 'AGENZIA' | 'PRIVATO';
  advertiserName?: string | null;
  advertiserPhone?: string | null;
  portal?: string | null;
  createdAt?: string;
  isDemoData?: boolean;
  latestScore?: number | null;
  zoneDeviationPct?: number | null;
  soldAt?: string | null;
  auctionDate?: string | null;
  auctionRounds?: number | null;
  auctionReductionPct?: number | null;
  occupancy?: string | null;
  ownerContact?: { rating: string | null; callStatus: string | null; lastContactedAt: string | null; nextActivityAt: string | null } | null;
  zoneAvgSqm?: number | null;
  /** con il filtro "Possibili B&B": giudizio sull'affitto breve */
  bnb?: { verdict: 'ADATTO' | 'DA_VALUTARE' | 'NON_ADATTO'; premiumPct: number | null; netYear: number; nightly: number } | null;
  aiAnalyses?: Array<{ opportunityScore: number; deviationPct: number }>;
  favorites?: Array<{ id: string }>;
  listings?: Array<{ originalUrl?: string | null; source?: { name: string }; contacts?: unknown[] | null; documents?: unknown[] | null }>;
}

/** Nome leggibile della fonte: il sito dell'annuncio, se c'è. */
function sourceName(l?: { originalUrl?: string | null; source?: { name: string } }): string {
  if (!l) return 'Inserimento manuale';
  try {
    if (l.originalUrl) return new URL(l.originalUrl).hostname.replace(/^www\./, '');
  } catch {
    // URL non valido: si usa il nome della fonte
  }
  return l.source?.name || 'Annuncio';
}

/** Anello con l'Opportunity Score. */
export function ScoreRing({ score, title }: { score: number; title?: string }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const color = score >= 75 ? '#0d9488' : score >= 60 ? '#2dd4bf' : score >= 45 ? '#94a3b8' : '#cbd5e1';
  return (
    <div className="relative h-12 w-12 shrink-0" title={title || `Opportunity Score ${score}/100`}>
      <svg viewBox="0 0 40 40" className="h-12 w-12 -rotate-90">
        <circle cx="20" cy="20" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3.5" />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * c} ${c}`}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[13px] font-extrabold tabular-nums text-[#0B192C]">{score}</span>
    </div>
  );
}

export default function PropertyCard({
  p,
  now,
  onToggleFavorite,
  hideFavorite = false,
  extra,
  scoreOverride,
}: {
  p: PropertyItem;
  now: number;
  onToggleFavorite?: (id: string) => void;
  hideFavorite?: boolean;
  /** indicatori in più della pagina (es. motivi di compatibilità nella ricerca a parole) */
  extra?: ReactNode;
  /** punteggio da mostrare nell'anello al posto dell'Opportunity Score (es. compatibilità) */
  scoreOverride?: { value: number; title: string };
}) {
  const aiAnalyses = p.aiAnalyses ?? [];
  const listings = p.listings ?? [];
  const score = scoreOverride?.value ?? p.latestScore ?? aiAnalyses[0]?.opportunityScore ?? 0;
  // media della zona quando c'è un riferimento di zona affidabile, altrimenti gli immobili simili del comune
  const zoneRef = p.zoneDeviationPct != null;
  const dev = Math.round(zoneRef ? p.zoneDeviationPct! : (aiAnalyses[0]?.deviationPct ?? 0));
  const isFav = (p.favorites?.length ?? 0) > 0;
  const isAuction = p.title.startsWith('[ASTA]');
  const isPreAuction = p.title.startsWith('[PREASTA]');
  const isBare = isBareOwnership(p.title, p.description);
  const title = p.title.replace(/^\[(PRE)?ASTA\]\s*/, '');
  const isNew = now > 0 && !!p.createdAt && now - new Date(p.createdAt).getTime() < 7 * 86400000;
  const docs = listings.reduce((n, l) => n + (l.documents?.length || 0), 0);
  const hasContacts = listings.some((l) => (l.contacts?.length || 0) > 0);
  const TypeIcon = TYPE_ICON[p.propertyType] || Building2;
  const sourceLabel = p.portal ? `${p.portal} · privato` : sourceName(listings[0]);
  const isRent = p.contractType === 'AFFITTO';
  const isPrivate = p.advertiserType === 'PRIVATO';

  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-white transition hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-16px_rgba(11,25,44,0.25)] ${
        score >= 75 ? 'border-teal-300' : 'border-slate-200'
      }`}
    >
      <div className="relative h-40 w-full overflow-hidden bg-slate-100">
        <PropertyPhoto src={p.images?.[0]} alt={title} icon={TypeIcon} className="h-full w-full transition duration-300 group-hover:scale-[1.03]" />
        {(p.images?.length || 0) > 1 && (
          <span className="absolute bottom-2 right-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur">
            {p.images!.length} foto
          </span>
        )}
      </div>
      <div className={`h-1 w-full ${isAuction ? 'bg-amber-400' : isPreAuction ? 'bg-orange-400' : score >= 75 ? 'bg-teal-500' : 'bg-slate-200'}`} />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-1">
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700">
                <TypeIcon className="h-3 w-3" />
                {TYPE_LABEL[p.propertyType] || p.propertyType}
              </span>
              {p.soldAt && (
                <span className="rounded-md bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Venduto</span>
              )}
              {p.bnb && p.bnb.verdict !== 'NON_ADATTO' && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${p.bnb.verdict === 'ADATTO' ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-800'}`}
                  title={`Affitto breve: ~€${p.bnb.nightly}/notte, netto ~€${p.bnb.netYear.toLocaleString('it-IT')}/anno${p.bnb.premiumPct !== null ? `, ${p.bnb.premiumPct >= 0 ? '+' : ''}${p.bnb.premiumPct}% sull'affitto lungo` : ''}`}
                >
                  B&amp;B{p.bnb.premiumPct !== null ? ` ${p.bnb.premiumPct >= 0 ? '+' : ''}${p.bnb.premiumPct}%` : ''}
                </span>
              )}
              {isRent && (
                <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700">Locazione</span>
              )}
              {isPrivate && (
                <span className="rounded-md bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Privato</span>
              )}
              {isPreAuction && (
                <AuctionBadge kind="PREASTA" className="mr-0" />
              )}
              {isBare && (
                <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-800" title="Nuda proprietà: c'è un usufrutto, il prezzo non è confrontabile con il mercato">
                  Nuda proprietà
                </span>
              )}
              {isAuction && (
                <AuctionBadge kind="ASTA" className="mr-0" />
              )}
              {isAuction && p.occupancy && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    p.occupancy === 'LIBERO' ? 'bg-emerald-50 text-emerald-700' : p.occupancy === 'OCCUPATO_TERZI' ? 'bg-rose-50 text-rose-700' : 'bg-orange-50 text-orange-700'
                  }`}
                >
                  {p.occupancy === 'LIBERO' ? 'Libero' : p.occupancy === 'OCCUPATO_DEBITORE' ? 'Occ. debitore' : p.occupancy === 'OCCUPATO_TERZI' ? 'Occ. terzi' : 'Occupato'}
                </span>
              )}
              {isAuction && (p.auctionRounds ?? 0) > 0 && (
                <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-rose-700">
                  {p.auctionRounds} {p.auctionRounds === 1 ? 'ribasso' : 'ribassi'}
                  {p.auctionReductionPct ? ` −${Math.round(p.auctionReductionPct)}%` : ''}
                </span>
              )}
              {isAuction && p.auctionDate && (
                <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-800">
                  Asta {new Date(p.auctionDate).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })}
                </span>
              )}
              {p.status === 'PRICE_REDUCED' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700">
                  <TrendingDown className="h-3 w-3" /> Ribassato
                </span>
              )}
              {isNew && (
                <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700">
                  <Sparkles className="h-3 w-3" /> Nuovo
                </span>
              )}
              {p.isDemoData && (
                <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">Demo</span>
              )}
            </div>
            <Link
              href={`/immobili/${p.id}`}
              className="line-clamp-2 text-[15px] font-bold leading-snug text-[#0B192C] after:absolute after:inset-0 group-hover:text-teal-700"
            >
              {title}
            </Link>
            <ZoneLine quartiere={p.quartiere} comune={p.comune} municipio={p.municipio} omiZone={p.omiZone} className="mt-1" />
          </div>
          <ScoreRing score={score} title={scoreOverride?.title} />
        </div>

        <div className="mt-4 flex items-end justify-between gap-2">
          <PriceTag price={p.price} contractType={p.contractType} auction={isAuction} />
          <DeviationBadge
            pct={dev}
            reference={zoneRef ? 'media zona' : 'vs simili'}
            title={
              zoneRef
                ? `Prezzo al mq rispetto alla media della zona${p.zoneAvgSqm ? ` (€${p.zoneAvgSqm.toLocaleString('it-IT')}/mq)` : ''}`
                : 'Prezzo al mq rispetto agli immobili simili del comune (la zona non ha abbastanza dati)'
            }
          />
        </div>

        <div className="mt-3">
          <KeyFacts surfaceSqm={p.surfaceSqm} price={p.price} pricePerSqm={p.pricePerSqm} rooms={p.rooms} contractType={p.contractType} />
        </div>

        {(p.bedrooms || p.bathrooms || p.floor) && (
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
            {p.bedrooms ? <span>{p.bedrooms} {p.bedrooms === 1 ? 'camera' : 'camere'}</span> : null}
            {p.bathrooms ? <span>{p.bathrooms} {p.bathrooms === 1 ? 'bagno' : 'bagni'}</span> : null}
            {p.floor ? <span>piano {p.floor.toLowerCase()}</span> : null}
          </p>
        )}

        {extra && <div className="relative z-10 mt-2">{extra}</div>}

        {(isPrivate || p.ownerContact) && (
          <div className="relative z-10 mt-3 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span className={`rounded-md px-1.5 py-0.5 ${CALL_TONE[p.ownerContact?.callStatus || 'DA_CONTATTARE'] || CALL_TONE.DA_CONTATTARE}`}>
              {CALL_LABEL[p.ownerContact?.callStatus || 'DA_CONTATTARE'] || p.ownerContact?.callStatus}
              {p.ownerContact?.lastContactedAt ? ` · ${new Date(p.ownerContact.lastContactedAt).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })}` : ''}
            </span>
            {p.ownerContact?.rating && <span className="rounded-md bg-[#0B192C] px-1.5 py-0.5 text-white">Classe {p.ownerContact.rating}</span>}
            {p.ownerContact?.nextActivityAt && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">
                richiamo {new Date(p.ownerContact.nextActivityAt).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })}
              </span>
            )}
          </div>
        )}
        {isPrivate && p.advertiserPhone && (
          <a
            href={`tel:${p.advertiserPhone}`}
            className="relative z-10 mt-3 flex items-center justify-between gap-2 rounded-xl bg-violet-600 px-3 py-2 text-white transition hover:bg-violet-700"
            title="Chiama il proprietario"
          >
            <span className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-violet-200">Telefono del privato</span>
              <span className="block truncate text-sm font-extrabold tabular-nums">{p.advertiserPhone.replace(/^\+39/, '')}</span>
            </span>
            <span className="truncate text-[11px] font-semibold text-violet-100">{p.advertiserName || 'Chiama'}</span>
          </a>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="truncate font-semibold text-slate-600">{sourceLabel}</span>
            {!isPrivate && !isJunkAdvertiserName(p.advertiserName) && (
              <Link
                href={`/ricerca?agenzia=${encodeURIComponent(p.advertiserName!)}&contract=ALL`}
                className="relative z-10 inline-flex max-w-[12rem] items-center gap-1 truncate font-semibold text-teal-700 hover:underline"
                title="Tutti gli annunci di questa agenzia"
              >
                <Store className="h-3 w-3 shrink-0" /> <span className="truncate">{p.advertiserName}</span>
              </Link>
            )}
            {(p.daysOnMarket ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> {p.daysOnMarket} gg
              </span>
            )}
            {docs > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                <FileText className="h-3 w-3" /> {docs} doc
              </span>
            )}
            {hasContacts && (
              <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                <Phone className="h-3 w-3" /> contatti
              </span>
            )}
          </div>
          {!hideFavorite && onToggleFavorite && (
          <button
            onClick={() => onToggleFavorite(p.id)}
            className={`relative z-10 rounded-lg p-1.5 transition ${
              isFav ? 'bg-teal-50 text-teal-600' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
            title={isFav ? 'Rimuovi dai salvati' : 'Salva nei preferiti'}
          >
            <Bookmark className="h-4 w-4" fill={isFav ? 'currentColor' : 'none'} />
          </button>
          )}
        </div>
      </div>
    </article>
  );
}
