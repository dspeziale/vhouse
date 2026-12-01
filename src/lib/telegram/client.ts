/** Client minimo per la Bot API di Telegram (token in TELEGRAM_BOT_TOKEN). */
export function telegramToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
}

export class TelegramError extends Error {
  constructor(
    message: string,
    public code?: number
  ) {
    super(message);
  }
}

export async function tg<T = unknown>(method: string, body: Record<string, unknown> = {}, timeoutMs = 15000): Promise<T> {
  const token = telegramToken();
  if (!token) throw new TelegramError('TELEGRAM_BOT_TOKEN non configurato');
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string; error_code?: number };
  if (!j.ok) throw new TelegramError(j.description || `HTTP ${r.status}`, j.error_code);
  return j.result as T;
}

/** Testo sicuro per parse_mode HTML. */
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function appUrl(path = ''): string {
  const base = (process.env.APP_URL || 'https://vhouse.dsc-italy.app').replace(/\/$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function sendMessage(chatId: string | number, html: string, link?: { text: string; url: string }) {
  return tg('sendMessage', {
    chat_id: chatId,
    text: html.slice(0, 4000),
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(link ? { reply_markup: { inline_keyboard: [[{ text: link.text, url: link.url }]] } } : {}),
  });
}

let botUsername: string | null = null;
export async function getBotUsername(): Promise<string | null> {
  if (botUsername) return botUsername;
  try {
    const me = await tg<{ username: string }>('getMe');
    botUsername = me.username;
  } catch {
    botUsername = null;
  }
  return botUsername;
}
