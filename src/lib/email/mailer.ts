import nodemailer, { type Transporter } from 'nodemailer';

/**
 * Invio email con Gmail (smtp.gmail.com, porta 587 con STARTTLS) tramite "password per le app" (account Google con verifica in due passaggi):
 *   GMAIL_USER=indirizzo@gmail.com
 *   GMAIL_APP_PASSWORD=abcd efgh ijkl mnop   (16 caratteri, gli spazi vengono ignorati)
 *   EMAIL_FROM_NAME=vHouse                    (facoltativo)
 * In alternativa un server SMTP qualsiasi con SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM,
 * oppure la casella Gmail degli avvisi dei portali (IMAP_USER / IMAP_PASSWORD).
 */

interface MailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  provider: 'gmail' | 'smtp';
}

function readConfig(): MailConfig | null {
  const name = process.env.EMAIL_FROM_NAME || 'vHouse';
  const gUser = process.env.GMAIL_USER?.trim();
  const gPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (gUser && gPass) {
    // Gmail riscrive comunque il mittente con l'account autenticato
    return { host: 'smtp.gmail.com', port: 587, secure: false, user: gUser, pass: gPass, from: `"${name}" <${gUser}>`, provider: 'gmail' };
  }
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (host && user && pass) {
    const port = Number(process.env.SMTP_PORT) || 587;
    const from = process.env.SMTP_FROM?.trim() || user;
    return { host, port, secure: port === 465, user, pass, from: from.includes('<') ? from : `"${name}" <${from}>`, provider: 'smtp' };
  }
  // la stessa casella Gmail che legge gli avvisi dei portali (password per le app valida anche per l'invio)
  const iUser = process.env.IMAP_USER?.trim();
  const iPass = (process.env.IMAP_PASSWORD || process.env.SMTP_PASS)?.replace(/\s+/g, '');
  if (iUser && iPass) {
    return { host: 'smtp.gmail.com', port: 587, secure: false, user: iUser, pass: iPass, from: `"${name}" <${iUser}>`, provider: 'gmail' };
  }
  return null;
}

export function isEmailConfigured(): boolean {
  return readConfig() !== null;
}

/** Dati non sensibili della configurazione, da mostrare in Impostazioni. */
export function emailConfigInfo(): { configured: boolean; provider: string | null; sender: string | null } {
  const c = readConfig();
  return { configured: Boolean(c), provider: c?.provider ?? null, sender: c?.user ?? null };
}

const cache = globalThis as unknown as { __mailer?: { key: string; transport: Transporter } };

function transport(c: MailConfig): Transporter {
  const key = `${c.host}|${c.port}|${c.user}|${c.pass.length}`;
  if (cache.__mailer?.key !== key) {
    cache.__mailer = {
      key,
      transport: nodemailer.createTransport({
        host: c.host,
        port: c.port,
        secure: c.secure,
        // porta 587: connessione in chiaro che passa subito a TLS (STARTTLS), obbligatorio
        requireTLS: !c.secure,
        auth: { user: c.user, pass: c.pass },
        pool: true,
        maxConnections: 2,
        connectionTimeout: 15000,
        socketTimeout: 30000,
      }),
    };
  }
  return cache.__mailer.transport;
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super('Email non configurata: imposta GMAIL_USER e GMAIL_APP_PASSWORD');
  }
}

export async function sendEmail(opts: { to: string; subject: string; html: string; text?: string; replyTo?: string }): Promise<string> {
  const c = readConfig();
  if (!c) throw new EmailNotConfiguredError();
  const info = await transport(c).sendMail({
    from: c.from,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    text: opts.text || htmlToText(opts.html),
    replyTo: opts.replyTo,
  });
  return info.messageId;
}

/** Verifica le credenziali con il server (usato dal pulsante di prova). */
export async function verifyEmailConnection(): Promise<void> {
  const c = readConfig();
  if (!c) throw new EmailNotConfiguredError();
  await transport(c).verify();
}

/** Messaggio d'errore comprensibile per i problemi più comuni con Gmail. */
export function explainEmailError(err: unknown): string {
  if (err instanceof EmailNotConfiguredError) return err.message;
  const e = err as { code?: string; responseCode?: number; message?: string };
  if (e?.code === 'EAUTH' || e?.responseCode === 535)
    return 'Gmail ha rifiutato l’accesso: controlla GMAIL_USER e che GMAIL_APP_PASSWORD sia una password per le app (serve la verifica in due passaggi attiva).';
  if (e?.code === 'ETIMEDOUT' || e?.code === 'ECONNECTION' || e?.code === 'ESOCKET') return 'Server di posta non raggiungibile (porta 587 bloccata o rete assente).';
  if (e?.responseCode === 550 || e?.responseCode === 553) return 'Indirizzo del destinatario rifiutato.';
  if (e?.responseCode === 421 || e?.responseCode === 454) return 'Gmail ha limitato temporaneamente gli invii: riprova più tardi.';
  return e?.message || 'Invio non riuscito';
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h\d|tr|li)>/gi, '\n')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Impaginazione comune delle email (tabelle e stili in linea, compatibili con Gmail e Outlook). */
export function emailLayout(opts: { title: string; intro?: string; bodyHtml?: string; button?: { text: string; url: string }; footer?: string }): string {
  const btn = opts.button
    ? `<tr><td style="padding:8px 0 4px"><a href="${escapeHtml(opts.button.url)}" style="display:inline-block;background:#0d9488;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:10px">${escapeHtml(opts.button.text)}</a></td></tr>`
    : '';
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f7fa;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#0b192c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fa;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#0b192c;padding:18px 24px"><span style="color:#5eead4;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase">vHouse</span></td></tr>
<tr><td style="padding:24px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="font-size:18px;font-weight:800;padding-bottom:8px">${escapeHtml(opts.title)}</td></tr>
${opts.intro ? `<tr><td style="font-size:14px;line-height:1.55;color:#334155;padding-bottom:12px">${escapeHtml(opts.intro)}</td></tr>` : ''}
${opts.bodyHtml ? `<tr><td style="font-size:14px;line-height:1.55;color:#334155;padding-bottom:12px">${opts.bodyHtml}</td></tr>` : ''}
${btn}
</table></td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #f1f5f9;font-size:11px;color:#94a3b8">${escapeHtml(opts.footer || 'Ricevi questa email perché hai attivato le notifiche via email in vHouse. Puoi disattivarle da Impostazioni.')}<br>© ${new Date().getFullYear()} DS Consulting</td></tr>
</table></td></tr></table></body></html>`;
}
