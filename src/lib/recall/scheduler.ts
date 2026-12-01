import { prisma } from '@/lib/prisma';
import { currentOmiSemester, omiSemesterLabel } from '@/lib/omi';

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

/**
 * Promemoria OMI: quando esce un nuovo semestre (aprile e ottobre) e nessuna zona è ancora aggiornata,
 * una notifica agli amministratori e agli agenti, una volta per semestre.
 */
export async function sendOmiReminder(): Promise<number> {
  const semester = currentOmiSemester();
  const updated = await prisma.location.count({ where: { omiSemester: { startsWith: semester } } });
  if (updated > 0) return 0;
  const title = `Quotazioni OMI ${omiSemesterLabel(semester)}`;
  const users = await prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'AGENT'] } }, select: { id: true } });
  const already = new Set((await prisma.notification.findMany({ where: { type: 'PROMEMORIA', title }, select: { userId: true } })).map((n) => n.userId));
  const targets = users.filter((u) => !already.has(u.id));
  if (!targets.length) return 0;
  await prisma.notification.createMany({
    data: targets.map((u) => ({
      userId: u.id,
      type: 'PROMEMORIA' as const,
      title,
      message: `È disponibile il ${omiSemesterLabel(semester)} dell’Osservatorio del Mercato Immobiliare: aggiorna le quotazioni delle zone per tenere allineato l’Opportunity Score.`,
      linkUrl: '/analisi/omi',
    })),
  });
  return targets.length;
}

/**
 * Promemoria mensile atti: dal giorno 5 del mese, se nessuno ha caricato atti negli ultimi 30 giorni,
 * una notifica ad amministratori e agenti (una volta al mese).
 */
export async function sendDeedsReminder(): Promise<number> {
  const now = new Date();
  if (now.getDate() < 5) return 0;
  const recent = await prisma.saleDeed.count({ where: { createdAt: { gte: new Date(Date.now() - 30 * 86400000) } } });
  if (recent > 0) return 0;
  const title = `Atti di vendita di ${now.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}`;
  const users = await prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'AGENT'] } }, select: { id: true } });
  const already = new Set((await prisma.notification.findMany({ where: { type: 'PROMEMORIA', title }, select: { userId: true } })).map((n) => n.userId));
  const targets = users.filter((u) => !already.has(u.id));
  if (!targets.length) return 0;
  await prisma.notification.createMany({
    data: targets.map((u) => ({
      userId: u.id,
      type: 'PROMEMORIA' as const,
      title,
      message: 'È il momento di caricare gli atti di compravendita usciti questo mese: verranno abbinati agli annunci in automatico.',
      linkUrl: '/atti',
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
      const o = await sendOmiReminder().catch(() => 0);
      if (o) console.log(`[OMI] promemoria semestrale inviato a ${o} utenti`);
      const a = await sendDeedsReminder().catch(() => 0);
      if (a) console.log(`[Atti] promemoria mensile inviato a ${a} utenti`);
    } catch (err) {
      console.error('[Richiami] errore:', err);
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(tick, 10 * 60 * 1000);
  }, 3 * 60 * 1000);
}
