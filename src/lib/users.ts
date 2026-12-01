import type { Prisma } from '@prisma/client';

/** Campi dell'utente restituiti dalle API di gestione utenti (mai l'hash della password). */
export const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  telegramUsername: true,
  telegramLinkedAt: true,
} satisfies Prisma.UserSelect;
