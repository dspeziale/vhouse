import { appUrl } from '@/lib/telegram/client';
import { emailLayout, escapeHtml, sendEmail } from './mailer';

/** Email con le credenziali di accesso (nuovo utente o password reimpostata dall'amministratore). */
export async function sendCredentialsEmail(opts: { to: string; name: string; password: string; reason: 'created' | 'reset'; by: string }) {
  const first = opts.name.split(' ')[0] || opts.name;
  const created = opts.reason === 'created';
  await sendEmail({
    to: opts.to,
    subject: created ? 'Il tuo accesso a vHouse' : 'La tua nuova password di vHouse',
    html: emailLayout({
      title: created ? `Benvenuto in vHouse, ${first}` : 'Password reimpostata',
      intro: created
        ? `${opts.by} ha creato il tuo account. Ecco i dati per entrare:`
        : `${opts.by} ha reimpostato la tua password. Ecco i nuovi dati per entrare:`,
      bodyHtml: `<table role="presentation" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;width:100%">
<tr><td style="padding:12px 14px;font-size:13px;color:#64748b">Email<br><b style="color:#0b192c;font-size:15px">${escapeHtml(opts.to)}</b></td></tr>
<tr><td style="padding:0 14px 12px;font-size:13px;color:#64748b">Password<br><b style="color:#0b192c;font-size:15px;font-family:Consolas,monospace">${escapeHtml(opts.password)}</b></td></tr>
</table><p style="font-size:12px;color:#64748b;margin:12px 0 0">Conserva questa email in un posto sicuro o eliminala dopo il primo accesso.</p>`,
      button: { text: 'Accedi a vHouse', url: appUrl('/login') },
      footer: 'Email inviata dall’amministratore di vHouse.',
    }),
  });
}
