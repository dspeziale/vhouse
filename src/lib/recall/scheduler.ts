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

/**
 * Appuntamenti imminenti: una notifica a chi ha l'appuntamento, circa un'ora prima (a qualsiasi ora del giorno).
 * Una sola volta per appuntamento: il link contiene l'id e fa da chiave.
 */
export async function sendAppointmentReminders(): Promise<number> {
  const now = new Date();
  const soon = await prisma.appointment.findMany({
    where: { status: 'PROGRAMMATO', startsAt: { gt: now, lte: new Date(now.getTime() + 70 * 60 * 1000) } },
    include: { contact: { select: { firstName: true, lastName: true, phone: true } } },
  });
  let sent = 0;
  for (const a of soon) {
    const linkUrl = `/agenda?appuntamento=${a.id}`;
    const already = await prisma.notification.findFirst({ where: { type: 'APPUNTAMENTO_IMMINENTE', linkUrl }, select: { id: true } });
    if (already) continue;
    const time = a.startsAt.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
    const who = a.contact ? ` con ${`${a.contact.firstName} ${a.contact.lastName}`.trim()}${a.contact.phone ? ` (${a.contact.phone})` : ''}` : '';
    await prisma.notification.create({
      data: {
        userId: a.userId,
        type: 'APPUNTAMENTO_IMMINENTE',
        title: `Alle ${time}: ${a.title}`,
        message: `${a.title}${who}${a.location ? `, ${a.location}` : ''}.`,
        linkUrl,
      },
    });
    sent++;
  }
  return sent;
}

// fasi finali delle pipeline: lì una trattativa ferma è normale
const CLOSED_STAGE_RE = /conclus|non interessat|persa|annullat/i;
const STALLED_DAYS = 14;

/**
 * Trattative ferme: ogni mattina, al responsabile, le trattative aperte senza attività da 14 giorni.
 * Ripetuta al massimo una volta a settimana per trattativa.
 */
export async function sendStalledDealsReminders(): Promise<number> {
  const limit = new Date(Date.now() - STALLED_DAYS * 86400000);
  const deals = await prisma.deal.findMany({
    where: { lastActivity: { lt: limit } },
    include: { stage: { select: { name: true } }, contact: { select: { firstName: true, lastName: true } } },
  });
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  let sent = 0;
  for (const d of deals) {
    if (CLOSED_STAGE_RE.test(d.stage.name)) continue;
    const linkUrl = `/crm/${d.pipelineType === 'VENDITORI' ? 'venditori' : 'acquirenti'}?trattativa=${d.id}`;
    const recent = await prisma.notification.findFirst({ where: { type: 'TRATTATIVA_FERMA', linkUrl, createdAt: { gte: weekAgo } }, select: { id: true } });
    if (recent) continue;
    const days = Math.floor((Date.now() - d.lastActivity.getTime()) / 86400000);
    await prisma.notification.create({
      data: {
        userId: d.userId,
        type: 'TRATTATIVA_FERMA',
        title: `Trattativa ferma da ${days} giorni`,
        message: `${d.title} (${`${d.contact.firstName} ${d.contact.lastName}`.trim()}, fase “${d.stage.name}”): nessuna attività dal ${d.lastActivity.toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}.`,
        linkUrl,
      },
    });
    sent++;
  }
  return sent;
}

export function startRecallScheduler() {
  if (started) return;
  started = true;
  let lastKey = '';
  const tick = async () => {
    try {
      // appuntamenti: a ogni giro, a qualsiasi ora
      const ap = await sendAppointmentReminders().catch((e) => (console.error('[Agenda] errore promemoria:', e), 0));
      if (ap) console.log(`[Agenda] ${ap} promemoria di appuntamento`);
      const { hour, dateKey } = romeNow();
      if (hour < 8 || dateKey === lastKey) return;
      lastKey = dateKey;
      const n = await sendRecallReminders();
      if (n) console.log(`[Richiami] promemoria inviati a ${n} utenti`);
      const o = await sendOmiReminder().catch(() => 0);
      if (o) console.log(`[OMI] promemoria semestrale inviato a ${o} utenti`);
      const a = await sendDeedsReminder().catch(() => 0);
      if (a) console.log(`[Atti] promemoria mensile inviato a ${a} utenti`);
      const st = await sendStalledDealsReminders().catch(() => 0);
      if (st) console.log(`[CRM] ${st} trattative ferme segnalate`);
    } catch (err) {
      console.error('[Richiami] errore:', err);
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(tick, 10 * 60 * 1000);
  }, 3 * 60 * 1000);
}
