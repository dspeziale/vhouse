'use client';

import { useState } from 'react';
import { ExternalLink, Mail, MessageCircle, Phone, Smartphone, UserPlus, Users } from 'lucide-react';
import { isMobilePhone, waHref } from '@/lib/phone-links';

export interface ListingContact {
  role: string;
  name?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  whatsapp?: string;
  address?: string;
  url?: string;
}

interface ListingWithContacts {
  id: string;
  originalUrl: string | null;
  isActive?: boolean;
  contacts?: ListingContact[] | null;
  source: { name: string };
}

/** +390612345678 → 06 1234 5678 (solo visualizzazione) */
function formatPhone(p: string) {
  const d = p.replace(/^\+39/, '');
  if (d.startsWith('3')) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  if (d.startsWith('06') || d.startsWith('02')) return `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  return `${d.slice(0, 4)} ${d.slice(4)}`;
}

function hostOf(url: string | null | undefined, fallback: string): string {
  try {
    if (url) return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // URL non valido
  }
  return fallback;
}

const AUCTION_ROLE_RE = /delegat|custode|curatore|liquidatore|gestore|professionista|portale/i;

export default function ListingContactsCard({
  listings,
  propertyTitle,
  propertyId,
}: {
  listings: ListingWithContacts[];
  propertyTitle: string;
  propertyId: string;
}) {
  const [saved, setSaved] = useState<Record<string, string>>({});

  const entries = listings.flatMap((l) =>
    (l.contacts || []).map((c, i) => ({ key: `${l.id}-${i}`, contact: c, listing: l }))
  );

  async function saveToCrm(key: string, c: ListingContact, listing: ListingWithContacts) {
    const name = (c.name || c.role).trim();
    const parts = name.split(/\s+/);
    const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : name;
    const lastName = parts.length > 1 ? parts[parts.length - 1] : c.role;
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: firstName.padEnd(2, '.'),
        lastName: lastName.padEnd(2, '.'),
        phone: c.mobile || c.phone || undefined,
        email: c.email || '',
        category: AUCTION_ROLE_RE.test(c.role) ? 'COLLABORATORE' : 'AGENZIA',
        leadSource: `Annuncio ${hostOf(listing.originalUrl, listing.source.name)}`,
        legalBasis: 'Dati pubblicati nell’annuncio / Legittimo interesse',
        notes: [
          `${c.role} per l'immobile "${propertyTitle}" (/immobili/${propertyId})`,
          c.phone && c.mobile ? `Tel. ${c.phone} · Cell. ${c.mobile}` : null,
          c.whatsapp ? `WhatsApp ${c.whatsapp}` : null,
          c.address ? `Indirizzo: ${c.address}` : null,
          listing.originalUrl ? `Annuncio: ${listing.originalUrl}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
      }),
    });
    setSaved((s) => ({ ...s, [key]: res.ok ? 'Salvato in rubrica' : 'Salvataggio non riuscito' }));
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
      <h3 className="text-sm font-bold text-[#0B192C] flex items-center gap-1.5">
        <Users className="h-4 w-4 text-teal-600" />
        Contatti annuncio
      </h3>

      {entries.length === 0 ? (
        <p className="text-xs text-slate-500">
          Nessun contatto rilevato nella scheda: apri l&apos;annuncio originale per i recapiti.
        </p>
      ) : (
        entries.map(({ key, contact: c, listing }) => (
          <div key={key} className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-teal-700">{c.role}</p>
                <p className="font-bold text-slate-800 break-words">{c.name || listing.source.name}</p>
                {c.address && <p className="text-[11px] text-slate-500">{c.address}</p>}
              </div>
              <button
                onClick={() => saveToCrm(key, c, listing)}
                disabled={Boolean(saved[key])}
                title="Salva in rubrica contatti"
                className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-teal-700 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {c.phone && (
                <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline">
                  <Phone className="h-3 w-3" /> {formatPhone(c.phone)}
                </a>
              )}
              {c.mobile && (
                <a href={`tel:${c.mobile}`} className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline">
                  <Smartphone className="h-3 w-3" /> {formatPhone(c.mobile)}
                </a>
              )}
              {!c.whatsapp && c.mobile && isMobilePhone(c.mobile) && (
                <a href={waHref(c.mobile)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline">
                  <MessageCircle className="h-3 w-3" /> WhatsApp
                </a>
              )}
              {c.whatsapp && (
                <a
                  href={waHref(c.whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                >
                  <MessageCircle className="h-3 w-3" /> WhatsApp
                </a>
              )}
              {c.email && (
                <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline break-all">
                  <Mail className="h-3 w-3" /> {c.email}
                </a>
              )}
              {c.url && (
                <a href={c.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-600 hover:underline">
                  <ExternalLink className="h-3 w-3" /> Profilo
                </a>
              )}
            </div>
            {saved[key] && <p className="text-[10px] text-slate-500">{saved[key]}</p>}
          </div>
        ))
      )}

      {listings.some((l) => l.originalUrl) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {listings
            .filter((l) => l.originalUrl)
            .map((l) => (
              <a
                key={l.id}
                href={l.originalUrl!}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
              >
                Annuncio su {hostOf(l.originalUrl, l.source.name)} <ExternalLink className="h-3 w-3" />
              </a>
            ))}
        </div>
      )}
    </div>
  );
}
