import { prisma } from '@/lib/prisma';
import { TelegramError, appUrl, esc, getBotUsername, sendMessage, telegramToken, tg } from './client';
import { inQuietHours, readPrefs } from '@/lib/notification-prefs';

import { plainTitle } from '@/lib/auction-title';
/**
 * Bot Telegram del sistema:
 *  - riceve i comandi con long polling (nessun indirizzo pubblico da configurare)
 *  - inoltra su Telegram ogni notifica dell'app agli utenti che hanno collegato la propria chat
 */
const ICON: Record<string, string> = {
  NUOVO_ANNUNCIO: '🆕',
  RIBASSO_PREZZO: '📉',
  NUOVA_OPPORTUNITA: '🎯',
  ANNUNCIO_RIMOSSO: '↩️',
  NUOVO_CONTATTO: '👤',
  APPUNTAMENTO_IMMINENTE: '📅',
  RICONTATTO: '📞',
  TRATTATIVA_FERMA: '⏳',
  PROMEMORIA: '📌',
  ANNUNCIO_RIPUBBLICATO: '🔁',
  POSSIBILE_BNB: '🛏️',
};

const HELP = [
  '<b>Comandi</b>',
  '/oggi – contatti da richiamare oggi',
  '/opportunita – le migliori opportunità adesso',
  '/stato – ultimo aggiornamento degli immobili',
  '/stop – scollega questa chat',
].join('\n');

interface TgUpdate {
  update_id: number;
  message?: { chat: { id: number; type: string }; from?: { username?: string; first_name?: string }; text?: string };
}

async function userForChat(chatId: number) {
  return prisma.user.findFirst({ where: { telegramChatId: String(chatId), isActive: true }, select: { id: true, name: true } });
}

async function handleStart(chatId: number, code: string | undefined, username?: string) {
  if (!code) {
    const u = await userForChat(chatId);
    await sendMessage(
      chatId,
      u
        ? `Ciao ${esc(u.name)}, questa chat è già collegata: qui ricevi le notifiche di vHouse.\n\n${HELP}`
        : 'Per ricevere le notifiche collega il tuo account: in vHouse apri <b>Impostazioni → Notifiche Telegram</b> e premi “Collega Telegram”.'
    );
    return;
  }
  const user = await prisma.user.findFirst({
    where: { telegramLinkCode: code, telegramLinkExpires: { gt: new Date() }, isActive: true },
    select: { id: true, name: true },
  });
  if (!user) {
    await sendMessage(chatId, 'Codice non valido o scaduto. Genera un nuovo collegamento da Impostazioni → Notifiche Telegram.');
    return;
  }
  // una chat appartiene a un solo utente
  await prisma.user.updateMany({ where: { telegramChatId: String(chatId), NOT: { id: user.id } }, data: { telegramChatId: null, telegramLinkedAt: null } });
  await prisma.user.update({
    where: { id: user.id },
    data: { telegramChatId: String(chatId), telegramUsername: username || null, telegramLinkedAt: new Date(), telegramLinkCode: null, telegramLinkExpires: null },
  });
  await sendMessage(chatId, `✅ Collegato, ${esc(user.name)}! Da ora ricevi qui le notifiche di vHouse.\n\n${HELP}`, { text: 'Apri vHouse', url: appUrl('/') });
}

async function handleToday(chatId: number) {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const due = await prisma.contact.findMany({
    where: { nextActivityAt: { lte: end } },
    orderBy: [{ rating: 'asc' }, { nextActivityAt: 'asc' }],
    take: 15,
    select: { id: true, firstName: true, lastName: true, phone: true, rating: true, nextActivityAt: true },
  });
  const total = await prisma.contact.count({ where: { nextActivityAt: { lte: end } } });
  if (!total) return sendMessage(chatId, '📞 Nessun contatto da richiamare oggi.');
  const lines = due.map((c) => {
    const late = c.nextActivityAt && c.nextActivityAt < start ? ' ⚠️' : '';
    return `${c.rating ? `<b>${c.rating}</b> · ` : ''}${esc(`${c.firstName} ${c.lastName}`)}${c.phone ? ` · ${esc(c.phone)}` : ''}${late}`;
  });
  return sendMessage(chatId, `📞 <b>Da richiamare oggi: ${total}</b>\n\n${lines.join('\n')}${total > due.length ? `\n… e altri ${total - due.length}` : ''}`, {
    text: 'Apri l’elenco',
    url: appUrl('/contatti?due=today'),
  });
}

async function handleOpportunities(chatId: number) {
  const top = await prisma.property.findMany({
    where: { status: { notIn: ['ARCHIVED', 'REMOVED'] }, latestScore: { gte: 75 } },
    orderBy: [{ latestScore: 'desc' }, { publishedAt: 'desc' }],
    take: 8,
    select: { id: true, title: true, price: true, surfaceSqm: true, quartiere: true, comune: true, latestScore: true },
  });
  if (!top.length) return sendMessage(chatId, '🎯 Nessuna opportunità con score 75 o più al momento.');
  const lines = top.map(
    (p) =>
      `<b>${p.latestScore}</b> · <a href="${appUrl(`/immobili/${p.id}`)}">${esc(plainTitle(p.title).slice(0, 70))}</a>\n   €${p.price.toLocaleString('it-IT')} · ${p.surfaceSqm} mq · ${esc(p.quartiere || p.comune)}`
  );
  return sendMessage(chatId, `🎯 <b>Migliori opportunità</b>\n\n${lines.join('\n')}`, { text: 'Tutte le opportunità', url: appUrl('/opportunita') });
}

async function handleStatus(chatId: number) {
  const run = await prisma.refreshRun.findFirst({ orderBy: { startedAt: 'desc' } });
  const active = await prisma.property.count({ where: { status: { notIn: ['ARCHIVED', 'REMOVED'] } } });
  if (!run) return sendMessage(chatId, `🏠 ${active} immobili attivi. Nessun aggiornamento automatico ancora eseguito.`);
  const s = run.summary as { created?: number; updated?: number; removed?: number } | null;
  const when = (run.finishedAt || run.startedAt).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return sendMessage(
    chatId,
    run.status === 'RUNNING'
      ? `🔄 Aggiornamento in corso: ${esc(run.progress || 'avvio')}\n🏠 ${active} immobili attivi`
      : `🏠 ${active} immobili attivi\n🔄 Ultimo aggiornamento: ${when}${s ? `\n+${s.created ?? 0} nuovi · ${s.updated ?? 0} aggiornati · ${s.removed ?? 0} ritirati` : ''}`
  );
}

async function handleUpdate(u: TgUpdate) {
  const msg = u.message;
  if (!msg?.text || msg.chat.type !== 'private') return;
  const chatId = msg.chat.id;
  const [cmdRaw, ...args] = msg.text.trim().split(/\s+/);
  const cmd = cmdRaw.toLowerCase().replace(/@.*$/, '');
  if (cmd === '/start') return handleStart(chatId, args[0], msg.from?.username);

  const user = await userForChat(chatId);
  if (!user) {
    return sendMessage(chatId, 'Questa chat non è collegata. In vHouse apri <b>Impostazioni → Notifiche Telegram</b> e premi “Collega Telegram”.');
  }
  if (cmd === '/oggi' || cmd === '/richiami') return handleToday(chatId);
  if (cmd === '/opportunita' || cmd === '/opportunità') return handleOpportunities(chatId);
  if (cmd === '/stato') return handleStatus(chatId);
  if (cmd === '/stop') {
    await prisma.user.update({ where: { id: user.id }, data: { telegramChatId: null, telegramLinkedAt: null } });
    return sendMessage(chatId, 'Chat scollegata: non riceverai più notifiche. Puoi ricollegarla da Impostazioni.');
  }
  return sendMessage(chatId, HELP);
}

/** Inoltra le notifiche nuove agli utenti collegati (solo quelle create dopo il collegamento). */
export async function dispatchNotifications(): Promise<number> {
  const pending = await prisma.notification.findMany({
    where: {
      telegramSentAt: null,
      createdAt: { gt: new Date(Date.now() - 24 * 3600 * 1000) },
      user: { telegramChatId: { not: null }, isActive: true },
    },
    include: { user: { select: { id: true, telegramChatId: true, telegramLinkedAt: true, notificationPrefs: true } } },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  let sent = 0;
  for (const n of pending) {
    if (!n.user.telegramChatId || (n.user.telegramLinkedAt && n.createdAt < n.user.telegramLinkedAt)) {
      await prisma.notification.update({ where: { id: n.id }, data: { telegramSentAt: new Date(0) } });
      continue;
    }
    const prefs = readPrefs(n.user.notificationPrefs);
    if (!prefs.types[n.type]) {
      await prisma.notification.update({ where: { id: n.id }, data: { telegramSentAt: new Date(0) } });
      continue;
    }
    if (inQuietHours(prefs.quiet)) continue;
    if (sent >= 25) break;
    try {
      await sendMessage(
        n.user.telegramChatId,
        `${ICON[n.type] || '🔔'} <b>${esc(n.title)}</b>\n${esc(n.message)}`,
        n.linkUrl ? { text: 'Apri in vHouse', url: appUrl(n.linkUrl) } : undefined
      );
      await prisma.notification.update({ where: { id: n.id }, data: { telegramSentAt: new Date() } });
      sent++;
    } catch (err) {
      // chat bloccata o eliminata: si scollega per non riprovare all'infinito
      if (err instanceof TelegramError && (err.code === 403 || err.code === 400)) {
        await prisma.user.update({ where: { id: n.user.id }, data: { telegramChatId: null, telegramLinkedAt: null } });
      }
      await prisma.notification.update({ where: { id: n.id }, data: { telegramSentAt: new Date(0) } });
    }
    await new Promise((r) => setTimeout(r, 60)); // limite di Telegram: ~30 messaggi/secondo
  }
  return sent;
}

let started = false;

export function startTelegramBot() {
  if (started || !telegramToken()) return;
  started = true;

  void (async () => {
    const name = await getBotUsername();
    console.log(`[Telegram] bot ${name ? '@' + name : '(token non valido?)'} avviato`);
    try {
      // niente webhook: si riceve con getUpdates
      await tg('deleteWebhook', { drop_pending_updates: false });
      await tg('setMyCommands', {
        commands: [
          { command: 'oggi', description: 'Contatti da richiamare oggi' },
          { command: 'opportunita', description: 'Le migliori opportunità adesso' },
          { command: 'stato', description: 'Ultimo aggiornamento degli immobili' },
          { command: 'stop', description: 'Scollega questa chat' },
        ],
      });
    } catch (err) {
      console.error('[Telegram] configurazione:', err instanceof Error ? err.message : err);
    }
    let offset = 0;
    for (;;) {
      try {
        const updates = await tg<TgUpdate[]>('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] }, 35000);
        for (const u of updates) {
          offset = u.update_id + 1;
          await handleUpdate(u).catch((e) => console.error('[Telegram] messaggio:', e instanceof Error ? e.message : e));
        }
      } catch (err) {
        // 409: un'altra istanza sta leggendo gli aggiornamenti (es. durante un deploy)
        console.error('[Telegram] polling:', err instanceof Error ? err.message : err);
        await new Promise((r) => setTimeout(r, 10000));
      }
    }
  })();

  setInterval(() => {
    dispatchNotifications().catch((e) => console.error('[Telegram] invio notifiche:', e instanceof Error ? e.message : e));
  }, 20000);
}
