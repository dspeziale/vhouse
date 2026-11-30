import { runSourceMonitor } from './engine';

let schedulerStarted = false;
let lastRunDateKey = '';

export function startSourceMonitorScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  // Check every 60 seconds if it is Monday 09:00 Europe/Rome
  setInterval(async () => {
    try {
      const now = new Date();
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Rome',
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);

      const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
      const weekday = get('weekday');
      const hour = get('hour');
      const minute = get('minute');
      const dateKey = `${get('year')}-${get('month')}-${get('day')}`;

      if (weekday === 'Mon' && hour === '09' && minute === '00' && lastRunDateKey !== dateKey) {
        lastRunDateKey = dateKey;
        console.log('[SourceMonitor] Running scheduled Monday 09:00 Europe/Rome check...');
        await runSourceMonitor('SCHEDULED_CRON');
      }
    } catch (err) {
      console.error('[SourceMonitor] Scheduler error:', err);
    }
  }, 60 * 1000);
}
