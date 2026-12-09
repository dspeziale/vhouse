import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import type { SessionPayload } from '@/lib/auth';

/**
 * Registro delle attività (audit log), scritto dal proxy per ogni richiesta autenticata:
 *  - modifiche: ogni POST/PUT/PATCH/DELETE alle API;
 *  - download: PDF, export, CSV;
 *  - pagine visitate (non i prefetch; la stessa pagina dallo stesso utente al massimo una volta ogni 2 minuti).
 * Gli accessi (login riusciti e falliti, logout) li scrivono le route di autenticazione.
 * Nessun contenuto delle richieste (password, testi): solo percorso, metodo, IP e dispositivo.
 */

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// richieste ripetitive o già registrate con più dettaglio dalla route stessa
const SKIP_API = [
  /^\/api\/import\/listings$/, // blocchi da 150 righe dello script: la chiusura dell'import è registrata a parte
  /^\/api\/auth\//, // login e logout: registrati dalle loro route
  /^\/api\/telegram\//, // webhook del bot
  /^\/api\/health/,
];
const DOWNLOAD = /\/pdf$|export|\.csv$|format=csv|\/download/i;
const PAGE_SKIP = /^\/(api|_next)\/|\.[a-z0-9]{2,5}$/i;

const recentViews = new Map<string, number>();
const VIEW_WINDOW = 2 * 60 * 1000;

export function clientIp(h: Headers): string | null {
  const fwd = h.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim().slice(0, 64);
  return (h.get('x-real-ip') || '').slice(0, 64) || null;
}

/** Id di un'entità nel percorso (cuid di Prisma), es. /immobili/cmx… → cmx… */
const idIn = (path: string) => path.match(/\/(c[a-z0-9]{20,30})(?:\/|$)/)?.[1] ?? null;

export function logRequest(session: SessionPayload, req: NextRequest): void {
  const { pathname, search } = req.nextUrl;
  const method = req.method.toUpperCase();
  let action: string | null = null;
  let entityType = 'API';

  if (pathname.startsWith('/api/')) {
    if (SKIP_API.some((re) => re.test(pathname))) return;
    if (MUTATING.has(method)) action = `API_${method}`;
    else if (method === 'GET' && DOWNLOAD.test(pathname + search)) action = 'DOWNLOAD';
  } else if (method === 'GET' && !PAGE_SKIP.test(pathname)) {
    // prefetch dei link: non sono visite
    if (req.headers.get('next-router-prefetch') || req.headers.get('purpose') === 'prefetch' || req.headers.get('sec-purpose')?.includes('prefetch')) return;
    const k = `${session.userId}|${pathname}`;
    const now = Date.now();
    if ((recentViews.get(k) ?? 0) > now - VIEW_WINDOW) return;
    recentViews.set(k, now);
    if (recentViews.size > 5000) for (const [key, t] of recentViews) if (t < now - VIEW_WINDOW) recentViews.delete(key);
    action = 'PAGE_VIEW';
    entityType = 'PAGINA';
  }
  if (!action) return;

  const details = {
    path: pathname,
    method,
    ...(search && action !== 'PAGE_VIEW' ? { query: search.slice(0, 300) } : {}),
    ua: (req.headers.get('user-agent') || '').slice(0, 300),
  };
  // senza attendere: il registro non deve rallentare la risposta
  void prisma.auditLog
    .create({ data: { userId: session.userId, action, entityType, entityId: idIn(pathname), details, ipAddress: clientIp(req.headers) } })
    .catch((e) => console.error('[audit] registrazione', e));
}
