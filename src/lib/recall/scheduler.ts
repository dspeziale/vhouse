import { prisma } from '@/lib/prisma';

/**
 * Promemoria dei richiami: ogni mattina (dalle 08:00, ora di Roma) una notifica per agente e
 * amministratore con i contatti da richiamare oggi e quelli in ritardo, divisi per classe A–D.
 */
const TITLE = 'Richiami di oggi';
let started = false;

function romeNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return { hour: Number(get('hour')) % 24, dateKey: `${get('year')}-${get('month')}-${get('day')}` };
}

export async function sendRecallReminders(): Promise<number> {
  const startToday = new Date();
  startToday.setHours(0, 0, 0, 0);
  const endToday = new Date();
  endToday.setHours(23, 59, 59, 999);

  const due = await prisma.contact.groupBy({ by: ['rating'], where: { nextActivityAt: { lte: endToday } }, _count: { id: true } });
  const total = due.reduce((n, d) => n + d._count.id, 0);
  if (total === 0) return 0;
  const overdue = await prisma.contact.count({ where: { nextActivityAt: { lt: startToday } } });
  const byRating = ['A', 'B', 'C', 'D']
    .map((r) => [r, due.find((d) => d.rating === r)?._count.id || 0] as const)
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${n} ${r}`)
    .join(', ');

  const users = await prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'AGENT'] } }, select: { id: true } });
  // una sola notifica al giorno per persona
  const already = await prisma.notification.findMany({
    where: { type: 'RICONTATTO', title: TITLE, createdAt: { gte: startToday } },
    select: { userId: true },
  });
  const done = new Set(already.map((n) => n.userId));
  const targets = users.filter((u) => !done.has(u.id));
  if (!targets.length) return 0;
  await prisma.notification.createMany({
    data: targets.map((u) => ({
      userId: u.id,
      type: 'RICONTATTO' as const,
      title: TITLE,
      message: `${total} ${total === 1 ? 'contatto da richiamare' : 'contatti da richiamare'}${byRating ? ` (classi: ${byRating})` : ''}${overdue ? `, di cui ${overdue} in ritardo` : ''}.`,
      linkUrl: '/contatti?due=today',
    })),
  });
  return targets.length;
}

export function startRecallScheduler() {
  if (started) return;
  started = true;
  let lastKey = '';
  const tick = async () => {
    try {
      const { hour, dateKey } = romeNow();
      if (hour < 8 || dateKey === lastKey) return;
      lastKey = dateKey;
      const n = await sendRecallReminders();
      if (n) console.log(`[Richiami] promemoria inviati a ${n} utenti`);
    } catch (err) {
      console.error('[Richiami] errore:', err);
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(tick, 10 * 60 * 1000);
  }, 3 * 60 * 1000);
}
