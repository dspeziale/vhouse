/**
 * Le aste giudiziarie si riconoscono dal prefisso del titolo: "[ASTA] …" (asta in corso) e "[PREASTA] …"
 * (prima dell'asta: saldo e stralcio, trattativa con il debitore). Nelle pagine il prefisso diventa un badge
 * (componente PropertyTitle); nei testi (email, notifiche, PDF) una parola leggibile.
 */
export type AuctionKind = 'ASTA' | 'PREASTA';

const PREFIX = /^\s*\[(PRE)?ASTA\]\s*/i;

/** Tipo d'asta e titolo senza prefisso. */
export function splitAuctionTitle(title: string | null | undefined): { kind: AuctionKind | null; title: string } {
  const t = title || '';
  const m = PREFIX.exec(t);
  if (!m) return { kind: null, title: t };
  return { kind: m[1] ? 'PREASTA' : 'ASTA', title: t.slice(m[0].length) };
}

export const AUCTION_LABEL: Record<AuctionKind, string> = { ASTA: 'Asta', PREASTA: 'Pre-asta' };

/** Titolo per i testi: "Asta · Appartamento - Roma" al posto di "[ASTA] Appartamento - Roma". */
export function plainTitle(title: string | null | undefined): string {
  const { kind, title: t } = splitAuctionTitle(title);
  return kind ? `${AUCTION_LABEL[kind]} · ${t}` : t;
}
