import { prisma } from '@/lib/prisma';
import { appUrl } from '@/lib/telegram/client';
import { emailLayout, isEmailConfigured, sendEmail } from './mailer';
import { inQuietHours, readPrefs } from '@/lib/notification-prefs';

/**
 * Invio via email delle notifiche dell'app agli utenti che le hanno attivate.
 * Più notifiche arrivate insieme per la stessa persona finiscono in un'unica email di riepilogo.
 * Le notifiche precedenti all'attivazione o più vecchie di 24 ore non vengono inviate.
 */
const MAX_PER_EMAIL = 15;

export async function dispatchEmailNotifications(): Promise<number> {
  if (!isEmailConfigured()) return 0;
  const pending = await prisma.notification.findMany({
    where: {
      emailSentAt: null,
      createdAt: { gt: new Date(Date.now() - 24 * 3600 * 1000) },
      user: { emailNotifications: true, isActive: true },
    },
    include: { user: { select: { id: true, email: true, name: true, emailEnabledAt: true, notificationPrefs: true } } },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });
  if (!pending.length) return 0;

  const byUser = new Map<string, typeof pending>();
  for (const n of pending) {
    if (n.user.emailEnabledAt && n.createdAt < n.user.emailEnabledAt) {
      await prisma.notification.update({ where: { id: n.id }, data: { emailSentAt: new Date(0) } });
      continue;
    }
    const prefs = readPrefs(n.user.notificationPrefs);
    // tipo escluso dall'utente: resta nell'app, non si invia
    if (!prefs.types[n.type]) {
      await prisma.notification.update({ where: { id: n.id }, data: { emailSentAt: new Date(0) } });
      continue;
    }
    // fascia senza invii: si aspetta la fine
    if (inQuietHours(prefs.quiet)) continue;
    byUser.set(n.user.id, [...(byUser.get(n.user.id) || []), n]);
  }

  let sent = 0;
  for (const list of byUser.values()) {
    const batch = list.slice(0, MAX_PER_EMAIL);
    const user = batch[0].user;
    const ids = batch.map((n) => n.id);
    try {
      if (batch.length === 1) {
        const n = batch[0];
        await sendEmail({
          to: user.email,
          subject: n.title,
          html: emailLayout({ title: n.title, intro: n.message, button: { text: 'Apri in vHouse', url: appUrl(n.linkUrl || '/alert') } }),
        });
      } else {
        const rows = batch
          .map(
            (n) =>
              `<tr><td style="padding:10px 0;border-bottom:1px solid #f1f5f9"><a href="${appUrl(n.linkUrl || '/alert')}" style="color:#0b192c;font-weight:700;text-decoration:none">${esc(n.title)}</a><br><span style="color:#64748b;font-size:13px">${esc(n.message)}</span></td></tr>`
          )
          .join('');
        await sendEmail({
          to: user.email,
          subject: `${batch.length} nuove notifiche da vHouse`,
          html: emailLayout({
            title: `${batch.length} nuove notifiche`,
            intro: `Ciao ${user.name.split(' ')[0]}, ecco le novità.`,
            bodyHtml: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`,
            button: { text: 'Vedi tutte le notifiche', url: appUrl('/alert') },
          }),
        });
      }
      await prisma.notification.updateMany({ where: { id: { in: ids } }, data: { emailSentAt: new Date() } });
      sent++;
    } catch (err) {
      console.error('[Email] invio notifiche non riuscito:', err instanceof Error ? err.message : err);
      // non si riprova all'infinito: le notifiche restano comunque nell'app
      await prisma.notification.updateMany({ where: { id: { in: ids } }, data: { emailSentAt: new Date(0) } });
    }
  }
  return sent;
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

let started = false;

/** Ogni 2 minuti: raggruppa le notifiche arrivate nel frattempo. */
export function startEmailDispatcher() {
  if (started) return;
  started = true;
  if (!isEmailConfigured()) console.log('[Email] non configurata (GMAIL_USER / GMAIL_APP_PASSWORD, SMTP_* o IMAP_USER / IMAP_PASSWORD): notifiche email disattivate');
  else console.log('[Email] invio notifiche attivo');
  setInterval(() => {
    dispatchEmailNotifications()
      .then((n) => n && console.log(`[Email] inviate ${n} email di notifica`))
      .catch((err) => console.error('[Email] errore:', err));
  }, 2 * 60 * 1000);
}
