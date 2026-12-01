'use client';

import { useState } from 'react';
import { Building2, type LucideIcon } from 'lucide-react';

/**
 * Foto dell'annuncio caricata dal sito d'origine (non copiata). Se l'immagine non è disponibile
 * (rimossa, protetta dal sito) si mostra un segnaposto con l'icona della tipologia.
 */
export default function PropertyPhoto({
  src,
  alt,
  className = '',
  icon: Icon = Building2,
  eager = false,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  icon?: LucideIcon;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={`grid place-items-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400 ${className}`}>
        <Icon className="h-8 w-8" />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- immagini di siti esterni, non ottimizzabili da next/image
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
