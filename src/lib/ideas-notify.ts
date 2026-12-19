import { appUrl } from '@/lib/telegram/client';
import { emailLayout, escapeHtml, isEmailConfigured, sendEmail } from '@/lib/email/mailer';
import { IDEA_STATUSES, IDEAS_AUTHORS } from '@/lib/ideas';

/**
 * Avviso via email a Vito e Daniele quando un'idea cambia stato o riceve una risposta
 * ("In lavorazione" = ho iniziato; "Implementata" = fatto). Non blocca mai il salvataggio.
 */
export async function notifyIdeaUpdate(idea: { id: string; title: string; status: string; reply: string | null; implementedIn: string | null }): Promise<void> {
  if (!isEmailConfigured()) return;
  const status = IDEA_STATUSES[idea.status] || idea.status;
  const subject = `vHouse · idea ${status.toLowerCase()}: ${idea.title}`.slice(0, 180);
  const reply = idea.reply ? `<p style="white-space:pre-wrap">${escapeHtml(idea.reply)}</p>` : '';
  const html = emailLayout({
    title: `Idea ${status.toLowerCase()}`,
    intro: `“${idea.title}”${idea.implementedIn ? ` · versione ${idea.implementedIn}` : ''}`,
    bodyHtml: reply,
    button: { text: 'Apri le idee', url: appUrl('/idee') },
  });
  const text = `Idea ${status.toLowerCase()}: ${idea.title}\n\n${idea.reply || ''}\n\n${appUrl('/idee')}`;
  for (const to of IDEAS_AUTHORS) {
    await sendEmail({ to, subject, html, text }).catch((err) => console.error('[idee] avviso email non inviato:', err instanceof Error ? err.message : err));
  }
}
