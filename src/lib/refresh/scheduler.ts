import { prisma } from '@/lib/prisma';
import { getRefreshConfig, markInterruptedRuns, startPropertyRefresh, type RefreshResume } from './engine';

/**
 * Pianificazione dell'aggiornamento immobili (ora di Roma, configurabile con REFRESH_TIME / REFRESH_DAYS).
 * Se il server era spento o in riavvio all'orario previsto, l'esecuzione parte appena possibile
 * (entro 6 ore dall'orario), senza mai duplicarla.
 */
const CATCH_UP_WINDOW_MS = 6 * 3600 * 1000;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function romeParts(d: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour') % 24, min: get('minute') };
}

/** Istante UTC corrispondente a una data/ora di Roma (gestisce l'ora legale). */
function romeToUtc(y: number, m: number, d: number, h: number, min: number): Date {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const p = romeParts(new Date(guess));
  const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - guess;
  return new Date(guess - offset);
}

function dayAllowed(days: string, y: number, m: number, d: number): boolean {
  if (days === 'daily' || !days) return true;
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return days.split(',').map((s) => s.trim().slice(0, 3)).includes(wd);
}

function slotsAround(now: Date, time: string, days: string) {
  const [hh, mm] = time.split(':').map(Number);
  const slots: Date[] = [];
  for (let offset = -8; offset <= 8; offset++) {
    const p = romeParts(new Date(now.getTime() + offset * 86400000));
    if (dayAllowed(days, p.y, p.m, p.d)) slots.push(romeToUtc(p.y, p.m, p.d, hh, mm));
  }
  return slots.sort((a, b) => a.getTime() - b.getTime());
}

export function getRefreshSchedule(now = new Date()) {
  const { time, days } = getRefreshConfig();
  const slots = slotsAround(now, time, days);
  const previous = [...slots].reverse().find((s) => s <= now) ?? null;
  const next = slots.find((s) => s > now) ?? null;
  return { previous, next };
}

let started = false;

export function startPropertyRefreshScheduler() {
  if (started) return;
  started = true;

  // un giro interrotto dal riavvio (es. un deploy) riprende dalla fonte a cui era arrivato
  let pendingResume: RefreshResume | null = null;
  const cleanup = markInterruptedRuns()
    .then((r) => {
      pendingResume = r;
    })
    .catch((e) => console.error('[PropertyRefresh] cleanup:', e));

  const tick = async () => {
    try {
      await cleanup;
      const config = getRefreshConfig();
      if (pendingResume) {
        const resume: RefreshResume = pendingResume;
        pendingResume = null;
        const res = await startPropertyRefresh(resume.trigger, undefined, resume);
        if (res.started) {
          console.log(`[PropertyRefresh] giro ripreso dopo il riavvio (${resume.summary.sites.length} fonti già fatte, ${res.runId})`);
          return;
        }
        console.log(`[PropertyRefresh] ripresa non avviata: ${res.reason}`);
      }
      if (!config.enabled) return;
      const now = new Date();
      const { previous } = getRefreshSchedule(now);
      if (!previous || now.getTime() - previous.getTime() > CATCH_UP_WINDOW_MS) return;
      // già eseguito (o tentato) per questo orario?
      const done = await prisma.refreshRun.count({ where: { trigger: 'SCHEDULED', startedAt: { gte: previous } } });
      if (done > 0) return;
      const res = await startPropertyRefresh('SCHEDULED');
      if (res.started) console.log(`[PropertyRefresh] aggiornamento pianificato avviato (${res.runId})`);
      else console.log(`[PropertyRefresh] rinviato: ${res.reason}`);
    } catch (err) {
      console.error('[PropertyRefresh] scheduler error:', err);
    }
  };

  // primo controllo dopo 2 minuti dall'avvio (il server deve essere pronto), poi ogni minuto
  setTimeout(() => {
    void tick();
    setInterval(tick, 60 * 1000);
  }, 2 * 60 * 1000);
}
