'use client';

import { ClipboardList, Download, FileImage, FileText, Gavel, Map as MapIcon, Receipt, ScrollText, Zap, type LucideIcon } from 'lucide-react';

export interface ListingDocument {
  type: string;
  label: string;
  fileName?: string;
  url: string;
}

const TYPE_STYLE: Record<string, { icon: LucideIcon; tone: string; hint: string }> = {
  PERIZIA: { icon: ClipboardList, tone: 'bg-teal-600 text-white', hint: 'Stima del perito: stato, abusi, occupazione, valore' },
  AVVISO: { icon: Gavel, tone: 'bg-amber-500 text-white', hint: 'Data, prezzo base, offerta minima, modalità' },
  ORDINANZA: { icon: ScrollText, tone: 'bg-indigo-500 text-white', hint: 'Provvedimento del giudice che dispone la vendita' },
  PLANIMETRIA: { icon: MapIcon, tone: 'bg-sky-500 text-white', hint: 'Pianta dell’immobile' },
  FOTO: { icon: FileImage, tone: 'bg-slate-500 text-white', hint: 'Documentazione fotografica' },
  APE: { icon: Zap, tone: 'bg-lime-600 text-white', hint: 'Prestazione energetica' },
  SPESE: { icon: Receipt, tone: 'bg-rose-500 text-white', hint: 'Oneri e arretrati condominiali' },
  RELAZIONE: { icon: FileText, tone: 'bg-violet-500 text-white', hint: 'Relazioni, visure e atti' },
  ALTRO: { icon: FileText, tone: 'bg-slate-400 text-white', hint: 'Altro allegato' },
};

function siteOf(url?: string | null): string {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

export default function ListingDocumentsCard({
  listings,
}: {
  listings: Array<{ id: string; originalUrl?: string | null; documents?: ListingDocument[] | null; source: { name: string } }>;
}) {
  const seen = new Set<string>();
  const docs = listings
    .flatMap((l) => (l.documents || []).map((d) => ({ ...d, source: siteOf(l.originalUrl) || l.source.name })))
    .filter((d) => (seen.has(d.url) ? false : (seen.add(d.url), true)));
  if (docs.length === 0) return null;

  return (
    <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0B192C]">
          <FileText className="h-4 w-4 text-amber-600" />
          Documenti dell’asta
        </h3>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">{docs.length}</span>
      </div>

      <div className="space-y-1.5">
        {docs.map((d) => {
          const style = TYPE_STYLE[d.type] || TYPE_STYLE.ALTRO;
          return (
            <a
              key={d.url}
              href={d.url}
              target="_blank"
              rel="noreferrer"
              className="group flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 transition hover:border-teal-500 hover:bg-white"
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${style.tone}`}>
                <style.icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold text-slate-800 group-hover:text-teal-700">{d.label}</span>
                <span className="block truncate text-[11px] text-slate-500">{style.hint}</span>
              </span>
              <Download className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-teal-600" />
            </a>
          );
        })}
      </div>
      <p className="text-[10px] leading-snug text-slate-400">
        I file si aprono dal sito che li pubblica ({Array.from(new Set(docs.map((d) => d.source))).join(', ')}): sono sempre la versione ufficiale.
      </p>
    </div>
  );
}
