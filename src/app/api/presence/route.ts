import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Utenti collegati: ogni scheda aperta segnala la presenza ogni minuto; è "collegato" chi si è fatto
 * sentire negli ultimi 2 minuti. Tenuto in memoria (un solo container): dopo un riavvio si ripopola
 * al primo segnale delle schede aperte.
 */
const ONLINE_MS = 2 * 60_000;
type Seen = { name: string; at: number };
const g = globalThis as unknown as { __vhPresence?: Map<string, Seen> };
const seen = (g.__vhPresence ??= new Map<string, Seen>());

function online() {
  const now = Date.now();
  const users: { name: string; me?: boolean; id: string }[] = [];
  for (const [id, s] of seen) {
    if (now - s.at > ONLINE_MS) seen.delete(id);
    else users.push({ id, name: s.name });
  }
  return users;
}

export async function POST() {
  try {
    const session = await requireAuth();
    seen.set(session.userId, { name: session.name || session.email, at: Date.now() });
    const users = online()
      .map((u) => ({ name: u.name, me: u.id === session.userId }))
      .sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name, 'it'));
    return NextResponse.json({ count: users.length, users });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}
