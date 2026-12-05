import { requireAuth, type SessionPayload } from '@/lib/auth';
import { canSeeIdeas } from '@/lib/ideas';

/** Sessione di chi può usare la pagina Idee, altrimenti FORBIDDEN. */
export async function requireIdeasAccess(): Promise<SessionPayload> {
  const session = await requireAuth();
  if (!canSeeIdeas(session.email)) throw new Error('FORBIDDEN');
  return session;
}
