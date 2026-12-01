/** Classi dei contatti e frequenza dei richiami (giorni). */
export const RATINGS = ['A', 'B', 'C', 'D'] as const;
export type Rating = (typeof RATINGS)[number];

// A caldo, B tiepido, C indeciso, D freddo
export const RECALL_DAYS: Record<Rating, number> = { A: 7, B: 30, C: 60, D: 90 };

export const RATING_LABEL: Record<Rating, string> = {
  A: 'ogni settimana',
  B: 'ogni mese',
  C: 'ogni 2 mesi',
  D: 'ogni 3 mesi',
};

export function isRating(v: unknown): v is Rating {
  return typeof v === 'string' && (RATINGS as readonly string[]).includes(v.toUpperCase());
}

/** Prossimo richiamo: dall'ultimo contatto (o da oggi) + la frequenza della classe. */
export function nextRecall(rating: string | null | undefined, from: Date = new Date()): Date | null {
  if (!rating || !isRating(rating)) return null;
  const d = new Date(from);
  d.setDate(d.getDate() + RECALL_DAYS[rating.toUpperCase() as Rating]);
  d.setHours(9, 0, 0, 0);
  return d;
}

/** Gruppi di categorie usati nelle pagine (venditori, acquirenti, segnalatori…). */
export const CATEGORY_GROUPS: Record<string, string[]> = {
  venditori: ['PROPRIETARIO', 'POTENZIALE_VENDITORE'],
  acquirenti: ['ACQUIRENTE', 'INVESTITORE'],
  segnalatori: ['SEGNALATORE'],
  altri: ['COLLABORATORE', 'AGENZIA'],
};

/** Telefono normalizzato per riconoscere i doppioni (solo cifre, senza prefisso italiano). */
export function phoneKey(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('0039')) d = d.slice(4);
  else if (d.startsWith('39') && d.length >= 11) d = d.slice(2);
  return d.length >= 6 ? d : null;
}
