import type { Prisma } from '@prisma/client';

/**
 * Nuda proprietà: si compra la proprietà senza il diritto di abitarla (usufrutto a un'altra persona, di solito anziana).
 * Il prezzo è molto sotto il mercato e non va letto come "affare". Riconosciuta dal testo dell'annuncio.
 */
const BARE_OWNERSHIP = /\bnuda[\s-]+propriet|\bnudapropriet|\busufrutt(o\s+vitalizio|uari[oa])|\briservato\s+usufrutto|\bcon\s+usufrutto\b/i;

export function isBareOwnership(title?: string | null, description?: string | null): boolean {
  return BARE_OWNERSHIP.test(`${title || ''}\n${description || ''}`);
}

const PHRASES = ['nuda propriet', 'nuda-propriet', 'nudapropriet', 'usufrutto vitalizio', 'usufruttuari', 'riservato usufrutto', 'con usufrutto'];

/** Stessa regola nel database (titolo o descrizione). */
export const BARE_OWNERSHIP_WHERE: Prisma.PropertyWhereInput = {
  OR: PHRASES.flatMap((p) => [
    { title: { contains: p, mode: 'insensitive' as const } },
    { description: { contains: p, mode: 'insensitive' as const } },
  ]),
};
