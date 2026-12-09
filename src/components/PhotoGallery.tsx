'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, ExternalLink, Image as ImageIcon, ImageOff, X } from 'lucide-react';
import PropertyPhoto from '@/components/PropertyPhoto';

/** Galleria della scheda immobile: foto principale, miniature e visualizzazione a schermo intero. */
export default function PhotoGallery({ images, title, sourceUrl }: { images: string[]; title: string; sourceUrl?: string | null }) {
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : (i + 1) % images.length));
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : (i - 1 + images.length) % images.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, images.length]);

  if (images.length === 0) {
    if (!sourceUrl) return null;
    let host = 'portale';
    try {
      host = new URL(sourceUrl).hostname.replace(/^www\./, '');
    } catch {}
    // gli elenchi importati (export BetterPlace) non contengono le foto e i grandi portali non si leggono in automatico
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3">
        <div className="flex items-center gap-3">
          <ImageOff className="h-5 w-5 shrink-0 text-slate-400" />
          <div>
            <p className="text-sm font-bold text-slate-800">Le foto sono sull’annuncio originale</p>
            <p className="text-xs text-slate-500">L’elenco da cui è stato caricato questo immobile non contiene le foto, e {host} non si legge in automatico.</p>
          </div>
        </div>
        <a
          href={sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:-translate-y-px hover:bg-slate-800 active:translate-y-0"
        >
          <ImageIcon className="h-3.5 w-3.5" /> Vedi le foto su {host} <ExternalLink className="h-3 w-3" />
        </a>
      </section>
    );
  }
  const thumbs = images.slice(1, 5);
  const more = images.length - 5;

  return (
    <section>
      <div className={`grid h-64 gap-2 overflow-hidden rounded-2xl sm:h-80 ${thumbs.length ? 'grid-cols-4 grid-rows-2' : 'grid-cols-1'}`}>
        <button onClick={() => setOpen(0)} className={`group relative overflow-hidden bg-slate-100 ${thumbs.length ? 'col-span-4 row-span-2 sm:col-span-2' : ''}`}>
          <PropertyPhoto src={images[0]} alt={title} eager className="h-full w-full transition duration-300 group-hover:scale-[1.02]" />
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
            <Expand className="h-3.5 w-3.5" /> {images.length} foto
          </span>
        </button>
        {thumbs.map((src, i) => (
          <button key={src} onClick={() => setOpen(i + 1)} className="group relative hidden overflow-hidden bg-slate-100 sm:block">
            <PropertyPhoto src={src} alt={`${title} – foto ${i + 2}`} className="h-full w-full transition duration-300 group-hover:scale-[1.04]" />
            {i === thumbs.length - 1 && more > 0 && (
              <span className="absolute inset-0 grid place-items-center bg-black/45 text-lg font-extrabold text-white">+{more}</span>
            )}
          </button>
        ))}
      </div>
      {sourceUrl && (
        <p className="mt-1.5 text-[10px] text-slate-400">
          Foto pubblicate dall’annuncio originale ·{' '}
          <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-teal-700 hover:underline">
            vedi la fonte <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </p>
      )}

      {open !== null && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95" onClick={() => setOpen(null)}>
          <div className="flex items-center justify-between px-4 py-3 text-sm text-slate-300">
            <span className="tabular-nums">
              {open + 1} / {images.length}
            </span>
            <button onClick={() => setOpen(null)} className="rounded-lg p-2 hover:bg-white/10" title="Chiudi (Esc)">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-12 pb-4" onClick={(e) => e.stopPropagation()}>
            <PropertyPhoto key={images[open]} src={images[open]} alt={`${title} – foto ${open + 1}`} eager className="max-h-full max-w-full rounded-lg object-contain" />
            {images.length > 1 && (
              <>
                <button
                  onClick={() => setOpen((open - 1 + images.length) % images.length)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20"
                  title="Precedente"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  onClick={() => setOpen((open + 1) % images.length)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20"
                  title="Successiva"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>
          <div className="flex justify-center gap-1.5 overflow-x-auto px-4 pb-4" onClick={(e) => e.stopPropagation()}>
            {images.map((src, i) => (
              <button key={src} onClick={() => setOpen(i)} className={`h-14 w-20 shrink-0 overflow-hidden rounded-md ring-2 ${i === open ? 'ring-teal-400' : 'ring-transparent opacity-60 hover:opacity-100'}`}>
                <PropertyPhoto src={src} alt="" className="h-full w-full" />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
