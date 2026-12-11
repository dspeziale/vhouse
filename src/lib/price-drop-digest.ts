import { prisma } from '@/lib/prisma';

import { plainTitle } from '@/lib/auction-title';
/**
 * Riepilogo dei ribassi di prezzo: invece di una notifica per ogni ribasso (centinaia a ogni aggiornamento),
 * i ribassi si accumulano e partono in un'unica notifica per utente.
 * - durante un aggiornamento completo (openDropDigest/closeDropDigest) il riepilogo parte alla fine;
 * - negli import singoli parte alla fine dell'import (flushDropDigest).
 */
export interface PriceDrop {
  propertyId: string;
  title: string;
  where: string;
  price: number;
  changePct: number;
}

const g = globalThis as unknown as { __dropDigest?: { open: Map<string, number>; drops: Map<string, Map<string, PriceDrop>> } };
const state = (g.__dropDigest ??= { open: new Map(), drops: new Map() });

export function recordPriceDrop(userId: string, d: PriceDrop) {
  const m = state.drops.get(userId) ?? new Map<string, PriceDrop>();
  const prev = m.get(d.propertyId);
  // stesso immobile ribassato più volte nello stesso giro: conta il ribasso complessivo più recente
  m.set(d.propertyId, prev ? { ...d, changePct: Math.min(prev.changePct, d.changePct) } : d);
  state.drops.set(userId, m);
}

/** Apre un riepilogo (aggiornamento completo): i ribassi si inviano solo alla chiusura. */
export function openDropDigest(userId: string) {
  state.open.set(userId, (state.open.get(userId) ?? 0) + 1);
}

export async function closeDropDigest(userId: string) {
  const n = (state.open.get(userId) ?? 1) - 1;
  if (n > 0) state.open.set(userId, n);
  else state.open.delete(userId);
  await flushDropDigest(userId);
}

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;
const pct = (n: number) => `${n.toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`;

/** Invia i ribassi accumulati in un'unica notifica (non fa nulla se c'è un riepilogo aperto). */
export async function flushDropDigest(userId: string) {
  if (state.open.has(userId)) return;
  const m = state.drops.get(userId);
  if (!m || m.size === 0) return;
  state.drops.delete(userId);
  const drops = [...m.values()].sort((a, b) => a.changePct - b.changePct);
  if (drops.length === 1) {
    const d = drops[0];
    await prisma.notification.create({
      data: {
        userId,
        type: 'RIBASSO_PREZZO',
        title: `Ribasso di prezzo (${pct(d.changePct)})`,
        message: `${plainTitle(d.title)} (${d.where}) è sceso a ${eur(d.price)}`,
        linkUrl: `/immobili/${d.propertyId}`,
      },
    });
    return;
  }
  const strong = drops.filter((d) => d.changePct <= -10).length;
  const top = drops
    .slice(0, 5)
    .map((d) => `${d.where} ${pct(d.changePct)} → ${eur(d.price)}`)
    .join('; ');
  await prisma.notification.create({
    data: {
      userId,
      type: 'RIBASSO_PREZZO',
      title: `${drops.length} ribassi di prezzo${strong ? ` (${strong} oltre il 10%)` : ''}`,
      message: `I più forti: ${top}${drops.length > 5 ? '…' : ''}`.slice(0, 1000),
      linkUrl: '/ricerca?view=reduced',
    },
  });
}
