import type { Prisma } from '@prisma/client';

/**
 * Tipo di atto, dalle unità vendute (valori dichiarati AdE: "2 unità: PER C06 22 mq + RES A02 91 mq").
 * - CASA: solo abitazioni (categoria A)
 * - CASA_PERTINENZE: abitazione con cantina (C02) o box/posto auto (C06) nello stesso atto e nello stesso prezzo
 * - PERTINENZA: solo cantina o box/posto auto, senza abitazione
 * Gli atti caricati da altri file senza categoria contano come case.
 */
export type DeedKind = 'CASA' | 'CASA_PERTINENZE' | 'PERTINENZA';

/** Atti di sole pertinenze: categoria catastale C (C02 cantina, C06 box/posto auto). */
export const PERTINENCE_DEED: Prisma.SaleDeedWhereInput = { cadastralCategory: { startsWith: 'C' } };

/** Atti con almeno un'abitazione: si contano nelle compravendite (liquidità, rotazione). */
export const HOUSE_DEED: Prisma.SaleDeedWhereInput = {
  OR: [{ cadastralCategory: null }, { NOT: { cadastralCategory: { startsWith: 'C' } } }],
};

const WITH_PERTINENCE: Prisma.SaleDeedWhereInput = { notes: { contains: 'PER C' } };

/**
 * Atti di sola abitazione: per il prezzo al m². Se nell'atto c'è anche un box o una cantina, il prezzo
 * dichiarato li comprende e diviso per i soli m² della casa gonfierebbe il €/m².
 */
export const HOUSE_ONLY_DEED: Prisma.SaleDeedWhereInput = {
  AND: [HOUSE_DEED, { OR: [{ notes: null }, { NOT: WITH_PERTINENCE }] }],
};

/** Atti di casa con pertinenze nello stesso prezzo. */
export const HOUSE_WITH_PERTINENCE_DEED: Prisma.SaleDeedWhereInput = { AND: [HOUSE_DEED, WITH_PERTINENCE] };

export function deedKind(d: { cadastralCategory: string | null; notes: string | null }): DeedKind {
  if (d.cadastralCategory?.toUpperCase().startsWith('C')) return 'PERTINENZA';
  return d.notes?.includes('PER C') ? 'CASA_PERTINENZE' : 'CASA';
}

/** Pertinenze dell'atto dalle note: [{ cat: 'C06', mq: 22 }]. */
export function deedPertinences(notes: string | null): { cat: string; mq: number | null }[] {
  return [...(notes || '').matchAll(/PER (C\d{2})(?: (\d+) mq)?/g)].map((m) => ({ cat: m[1], mq: m[2] ? Number(m[2]) : null }));
}

export const PERTINENCE_LABEL: Record<string, string> = { C02: 'Cantina/magazzino', C06: 'Box/posto auto', C07: 'Tettoia' };
