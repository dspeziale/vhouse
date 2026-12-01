export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startSourceMonitorScheduler } = await import('@/lib/monitor/scheduler');
    startSourceMonitorScheduler();
    const { startPropertyRefreshScheduler } = await import('@/lib/refresh/scheduler');
    startPropertyRefreshScheduler();
    const { startRecallScheduler } = await import('@/lib/recall/scheduler');
    startRecallScheduler();
    const { startTelegramBot } = await import('@/lib/telegram/bot');
    startTelegramBot();
  }
}
