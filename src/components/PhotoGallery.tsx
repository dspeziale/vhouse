'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, ExternalLink, Image as ImageIcon, ImageOff, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import PropertyPhoto from '@/components/PropertyPhoto';
import { isUploadedPhoto } from '@/lib/property-photos';

/** Riduce le foto grandi (lato lungo 1600 px, JPEG) prima dell'invio: le foto del telefono pesano diversi MB. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size < 1_500_000) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b || file), 'image/jpeg', 0.85));
}

/** Galleria della scheda immobile: foto principale, miniature e visualizzazione a schermo intero. */
export default function PhotoGallery({
  images,
  title,
  sourceUrl,
  propertyId,
  onChanged,
}: {
  images: string[];
  title: string;
  sourceUrl?: string | null;
  /** con propertyId e onChanged: si possono aggiungere foto (e togliere quelle caricate) */
  propertyId?: string;
  onChanged?: (images: string[]) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const canEdit = Boolean(propertyId && onChanged);

  const [drag, setDrag] = useState(false);
  const imagesRef = useRef(images);
  imagesRef.current = images;

  const upload = async (files: FileList | File[] | null) => {
    if (!files?.length || !propertyId || !onChanged || busy) return;
    setBusy(true);
    setErr('');
    const added: string[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      const fd = new FormData();
      const blob = await shrink(file);
      fd.append('file', blob, file.name.replace(/\.[^.]+$/, '') + (blob.type === 'image/jpeg' ? '.jpg' : ''));
      const r = await fetch(`/api/properties/${propertyId}/foto`, { method: 'POST', body: fd }).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : {};
      if (r?.ok && d.url) added.push(d.url);
      else {
        setErr(d.error || 'Caricamento non riuscito');
        break;
      }
    }
    if (added.length) onChanged([...imagesRef.current, ...added]);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const remove = async (src: string) => {
    if (!propertyId || !onChanged || !confirm('Togliere questa foto?')) return;
    const r = await fetch(src, { method: 'DELETE' }).catch(() => null);
    if (!r?.ok) return setErr('Non sono riuscito a togliere la foto');
    const next = images.filter((u) => u !== src);
    setOpen(next.length ? 0 : null);
    onChanged(next);
  };

  const addButton = canEdit ? (
    <>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white transition hover:-translate-y-px hover:bg-teal-700 active:translate-y-0 disabled:opacity-60"
        title="Carica foto dal computer o dal telefono (anche più di una)"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />} {busy ? 'Caricamento…' : 'Aggiungi foto'}
      </button>
      {err && <span className="text-xs font-semibold text-rose-600">{err}</span>}
    </>
  ) : null;

  // Ctrl+V di un'immagine copiata (es. dal portale: tasto destro sulla foto → "Copia immagine")
  const uploadRef = useRef(upload);
  uploadRef.current = upload;
  useEffect(() => {
    if (!canEdit) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      uploadRef.current(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [canEdit]);

  const dropProps = canEdit
    ? {
        onDragOver: (e: React.DragEvent) => {
          if (!Array.from(e.dataTransfer.types).includes('Files')) return;
          e.preventDefault();
          setDrag(true);
        },
        onDragLeave: () => setDrag(false),
        onDrop: (e: React.DragEvent) => {
          setDrag(false);
          const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
          if (!files.length) return;
          e.preventDefault();
          upload(files);
        },
      }
    : {};
  const hint = canEdit ? <span className="text-[11px] text-slate-500">oppure incolla (Ctrl+V) o trascina qui le foto</span> : null;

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
    if (!sourceUrl && !canEdit) return null;
    let host = 'portale';
    try {
      if (sourceUrl) host = new URL(sourceUrl).hostname.replace(/^www\./, '');
    } catch {}
    // gli elenchi importati (export BetterPlace) non contengono le foto e i grandi portali non si leggono in automatico
    return (
      <section {...dropProps} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-3 ${drag ? 'border-teal-500 bg-teal-50' : 'border-slate-300 bg-slate-50'}`}>
        <div className="flex items-center gap-3">
          <ImageOff className="h-5 w-5 shrink-0 text-slate-400" />
          <div>
            <p className="text-sm font-bold text-slate-800">{sourceUrl ? 'Le foto sono sull’annuncio originale' : 'Nessuna foto'}</p>
            <p className="text-xs text-slate-500">
              {sourceUrl
                ? `L’elenco da cui è stato caricato questo immobile non contiene le foto, e ${host} non si legge in automatico.`
                : 'L’elenco da cui è stato caricato questo immobile non contiene le foto.'}
              {canEdit
                ? sourceUrl
                  ? ' Puoi aggiungerle tu: apri l’annuncio, tasto destro sulla foto → “Copia immagine”, poi Ctrl+V qui. Oppure trascinale qui o usa “Aggiungi foto”.'
                  : ' Puoi aggiungerle tu: “Aggiungi foto”, oppure incollale (Ctrl+V) o trascinale qui.'
                : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {addButton}
        {sourceUrl && (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:-translate-y-px hover:bg-slate-800 active:translate-y-0"
        >
          <ImageIcon className="h-3.5 w-3.5" /> Vedi le foto su {host} <ExternalLink className="h-3 w-3" />
        </a>
        )}
        </div>
      </section>
    );
  }
  const thumbs = images.slice(1, 5);
  const more = images.length - 5;

  return (
    <section {...dropProps} className={drag ? 'rounded-2xl ring-2 ring-teal-500 ring-offset-2' : undefined}>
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
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        {sourceUrl ? (
          <p className="text-[10px] text-slate-400">
            Foto pubblicate dall’annuncio originale ·{' '}
            <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-teal-700 hover:underline">
              vedi la fonte <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </p>
        ) : (
          <span />
        )}
        {addButton && <div className="flex flex-wrap items-center gap-2">{hint}{addButton}</div>}
      </div>

      {open !== null && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95" onClick={() => setOpen(null)}>
          <div className="flex items-center justify-between px-4 py-3 text-sm text-slate-300">
            <span className="tabular-nums">
              {open + 1} / {images.length}
              {isUploadedPhoto(images[open]) ? ' · foto caricata' : ''}
            </span>
            {canEdit && isUploadedPhoto(images[open]) && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  remove(images[open]);
                }}
                className="ml-auto mr-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-rose-300 hover:bg-white/10"
              >
                <Trash2 className="h-4 w-4" /> Togli
              </button>
            )}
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
