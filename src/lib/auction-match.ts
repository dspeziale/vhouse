import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * Aste nascoste negli annunci normali: un'agenzia (o un privato) pubblica un immobile che nel testo
 * risulta all'asta (R.G.E., procedura esecutiva, base d'asta, delegato…). Lo cerchiamo tra le aste
 * già caricate dai portali d'aste e, se lo troviamo, colleghiamo le due schede.
 */

// portali d'aste: le loro schede sono le aste "ufficiali"
const AUCTION_HOST_RE = /(^|\.)(astegiudiziarie|fallcoaste|asteannunci|astalegale|pvp\.giustizia|reteaste|asteinvista|astebook|quimmo|abilio)\./i;
// Quimmo e Abilio vendono anche senza asta: lì conta solo il titolo [ASTA]
const MIXED_HOST_RE = /(^|\.)(quimmo|abilio)\./i;

// il testo di un annuncio normale parla di un'asta
const MENTION_RE =
  /\b(all['’]\s?asta|in asta|asta (giudiziaria|immobiliare|telematica|fallimentare|pubblica)|base d['’]\s?asta|prezzo base|offerta minima|r\.?\s?g\.?\s?e\.?\b|esecuzion[ei] immobiliar[ei]|procedura (esecutiva|fallimentare|concorsuale)|delegat[oa] alla vendita|vendita giudiziaria|custode giudiziario|immobile pignorato|tribunale di \w+)/i;
const NOT_AUCTION_RE = /\b(non (è|e') (un['’]\s?)?asta|no aste|niente aste|nessuna asta)\b/i;

const STREET_TYPES = 'via|viale|piazza|piazzale|largo|corso|vicolo|lungotevere|circonvallazione|borgo|salita|strada|clivo|vicolo';

export interface AuctionMatch {
  id: string;
  score: number;
  reasons: string[];
  title: string;
  price: number;
  url?: string | null;
}

/** Numero della procedura ("R.G.E. 309/2021", "esecuzione immobiliare n. 309/21") → "309/2021". */
export function procedureKey(text: string | null | undefined): string | undefined {
  if (!text) return undefined;
  const m =
    text.match(/r\.?\s?g\.?\s?e\.?\s*(?:n\.?|nr\.?|num(?:ero)?\.?)?\s*(\d{1,6})\s*\/\s*(\d{2,4})/i) ||
    text.match(/(?:esecuzion[ei]\s+(?:immobiliar[ei]\s+)?|procedura\s+(?:esecutiva\s+|fallimentare\s+|concorsuale\s+)?|fallimento\s+|proc\.\s*)(?:n\.?|nr\.?|num(?:ero)?\.?)\s*(\d{1,6})\s*\/\s*(\d{2,4})/i) ||
    text.match(/^\s*(\d{1,6})\s*\/\s*(\d{2,4})\s*$/);
  if (!m) return undefined;
  const year = m[2].length === 2 ? `20${m[2]}` : m[2];
  if (Number(year) < 1990 || Number(year) > 2100) return undefined;
  return `${Number(m[1])}/${year}`;
}

/** Nome della via ridotto alle parole principali ("Via G. Antonelli, 35" → "antonelli"). */
export function streetKeys(...texts: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  const re = new RegExp(String.raw`\b(?:${STREET_TYPES})\s+((?:[a-zà-ù'’.]+\s+){0,3}[a-zà-ù'’]+)`, 'gi');
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.matchAll(re)) {
      const words = m[1]
        .toLowerCase()
        .replace(/[’']/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3 && !/^(della|delle|degli|dello|dei|del|con|per|nel|alla|alle|zona|roma|vendita|asta)$/.test(w));
      if (words.length) out.add(words.slice(-2).join(' '));
    }
  }
  return out;
}

interface Row {
  id: string;
  title: string;
  description: string;
  comune: string;
  quartiere: string | null;
  address: string | null;
  surfaceSqm: number;
  price: number;
  rooms: number | null;
  propertyType: string;
  auctionBasePrice: number | null;
  auctionMinOffer: number | null;
  auctionDetails: Prisma.JsonValue;
  listings: { originalUrl: string | null }[];
}

const hostOf = (u: string | null) => {
  try {
    return u ? new URL(u).hostname : '';
  } catch {
    return '';
  }
};

function score(ad: Row, auction: Row, adProc: string | undefined, adStreets: Set<string>): AuctionMatch | null {
  if (ad.comune.toLowerCase() !== auction.comune.toLowerCase()) return null;
  const reasons: string[] = [];
  let s = 0;
  const det = (auction.auctionDetails || {}) as { procedure?: string; court?: string };
  const aProc = procedureKey(det.procedure) || procedureKey(auction.description) || procedureKey(auction.title);
  if (adProc && aProc && adProc === aProc) {
    s += 60;
    reasons.push(`stessa procedura (R.G.E. ${aProc})`);
  } else if (adProc && aProc) {
    s -= 30; // procedure diverse: quasi certamente immobili diversi
  }
  const aStreets = streetKeys(auction.address, auction.title, auction.description.slice(0, 1500));
  const sharedStreet = [...adStreets].find((k) => aStreets.has(k));
  if (sharedStreet) {
    s += 25;
    reasons.push(`stessa via (${sharedStreet})`);
  }
  if (ad.quartiere && auction.quartiere && ad.quartiere.toLowerCase() === auction.quartiere.toLowerCase()) {
    s += 10;
    reasons.push(`stesso quartiere (${auction.quartiere})`);
  }
  if (ad.surfaceSqm > 0 && auction.surfaceSqm > 0) {
    const d = Math.abs(ad.surfaceSqm - auction.surfaceSqm) / Math.max(ad.surfaceSqm, auction.surfaceSqm);
    if (d <= 0.05) {
      s += 20;
      reasons.push(`superficie quasi uguale (${ad.surfaceSqm} e ${auction.surfaceSqm} m²)`);
    } else if (d <= 0.12) {
      s += 10;
      reasons.push(`superficie simile (${ad.surfaceSqm} e ${auction.surfaceSqm} m²)`);
    } else if (d > 0.25) s -= 20;
  }
  // l'annuncio riporta spesso il prezzo base o l'offerta minima dell'asta
  const refs = [auction.auctionBasePrice, auction.auctionMinOffer, auction.price].filter((x): x is number => Boolean(x && x > 0));
  const best = refs.length ? Math.min(...refs.map((r) => Math.abs(ad.price - r) / r)) : 1;
  if (best <= 0.02) {
    s += 20;
    reasons.push('stesso prezzo dell’asta (base o offerta minima)');
  } else if (best <= 0.25) {
    s += 8;
    reasons.push('prezzo vicino a quello dell’asta');
  }
  if (ad.rooms && auction.rooms && ad.rooms === auction.rooms) {
    s += 5;
    reasons.push(`stessi locali (${ad.rooms})`);
  }
  if (ad.propertyType === auction.propertyType) s += 5;
  // senza procedura né via servono superficie e prezzo quasi identici
  if (!reasons.some((r) => r.startsWith('stessa procedura') || r.startsWith('stessa via')) && s < 70) return null;
  if (s < 60) return null;
  return { id: auction.id, score: Math.min(100, s), reasons, title: auction.title, price: auction.price, url: auction.listings.find((l) => AUCTION_HOST_RE.test(hostOf(l.originalUrl)))?.originalUrl };
}

export type AuctionMatchResult = {
  candidates: number;
  auctions: number;
  matched: number;
  links: number;
};

/** Ricalcola i collegamenti annuncio ↔ asta su tutti gli immobili in vendita. */
export async function matchHiddenAuctions(): Promise<AuctionMatchResult> {
  const rows: Row[] = await prisma.property.findMany({
    where: { contractType: 'VENDITA', isDemoData: false, status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] } },
    select: {
      id: true, title: true, description: true, comune: true, quartiere: true, address: true, surfaceSqm: true, price: true, rooms: true,
      propertyType: true, auctionBasePrice: true, auctionMinOffer: true, auctionDetails: true, listings: { select: { originalUrl: true } },
    },
  });
  const isAuctionSite = (r: Row) =>
    r.listings.some((l) => {
      const h = hostOf(l.originalUrl);
      return AUCTION_HOST_RE.test(h) && (!MIXED_HOST_RE.test(h) || r.title.startsWith('[ASTA]'));
    });
  const auctions = rows.filter(isAuctionSite);
  const byComune = new Map<string, Row[]>();
  for (const a of auctions) {
    const k = a.comune.toLowerCase();
    byComune.set(k, [...(byComune.get(k) || []), a]);
  }
  const candidates = rows.filter((r) => {
    if (isAuctionSite(r)) return false;
    const text = `${r.title} ${r.description}`;
    return MENTION_RE.test(text) && !NOT_AUCTION_RE.test(text);
  });

  const forAd = new Map<string, AuctionMatch[]>();
  const forAuction = new Map<string, AuctionMatch[]>();
  for (const ad of candidates) {
    const pool = byComune.get(ad.comune.toLowerCase()) || [];
    if (!pool.length) continue;
    const adProc = procedureKey(`${ad.title} ${ad.description}`);
    const adStreets = streetKeys(ad.address, ad.title, ad.description.slice(0, 1500));
    const found = pool
      .map((a) => score(ad, a, adProc, adStreets))
      .filter((m): m is AuctionMatch => Boolean(m))
      .sort((x, y) => y.score - x.score)
      .slice(0, 3);
    if (!found.length) continue;
    forAd.set(ad.id, found);
    const adUrl = ad.listings[0]?.originalUrl;
    for (const m of found) {
      forAuction.set(m.id, [...(forAuction.get(m.id) || []), { id: ad.id, score: m.score, reasons: m.reasons, title: ad.title, price: ad.price, url: adUrl }]);
    }
  }

  // scrive solo dove cambia; azzera i collegamenti che non valgono più
  const previous = await prisma.property.findMany({ where: { auctionMatches: { not: Prisma.DbNull } }, select: { id: true, auctionMatches: true } });
  const next = new Map<string, AuctionMatch[]>([...forAd, ...forAuction]);
  for (const [id, list] of forAuction) if (forAd.has(id)) next.set(id, [...forAd.get(id)!, ...list]);
  for (const [id, list] of next) {
    const sorted = list.sort((x, y) => y.score - x.score).slice(0, 5);
    const old = previous.find((p) => p.id === id)?.auctionMatches;
    if (JSON.stringify(old) !== JSON.stringify(sorted)) {
      await prisma.property.update({ where: { id }, data: { auctionMatches: sorted as unknown as Prisma.InputJsonValue } });
    }
  }
  for (const p of previous) {
    if (!next.has(p.id)) await prisma.property.update({ where: { id: p.id }, data: { auctionMatches: Prisma.DbNull } });
  }
  return { candidates: candidates.length, auctions: auctions.length, matched: forAd.size, links: [...forAd.values()].reduce((n, l) => n + l.length, 0) };
}
