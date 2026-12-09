/**
 * Nomi dell'inserzionista che non sono un nome: scritte dei portali finite nella colonna del nome
 * ("Informazioni utente", "Agenzia", "Contatta l'inserzionista"…) o un numero di telefono.
 * Vanno trattati come nome assente: altrimenti annunci di agenzie diverse finiscono sotto lo stesso "inserzionista".
 */
export const JUNK_ADVERTISER_NAMES = [
  'informazioni utente',
  'informazioni inserzionista',
  'utente',
  'agenzia',
  'agenzia immobiliare',
  'privato',
  'inserzionista',
  'contatta',
  'contatta l inserzionista',
  'contatta inserzionista',
  'mostra telefono',
  'visualizza telefono',
  'n d',
  'nd',
  'null',
  'undefined',
];
const JUNK = new Set(JUNK_ADVERTISER_NAMES);

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function isJunkAdvertiserName(name: string | null | undefined): boolean {
  if (!name) return true;
  const n = norm(name);
  if (n.length < 2 || JUNK.has(n)) return true;
  // solo un numero di telefono
  return /^[\d\s+().\/-]{6,}$/.test(name.trim());
}

/** Il nome se è un nome vero, altrimenti undefined. */
export function cleanAdvertiserName(name: string | null | undefined): string | undefined {
  const t = (name || '').trim();
  return t && !isJunkAdvertiserName(t) ? t : undefined;
}
