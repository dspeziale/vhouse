export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startSourceMonitorScheduler } = await import('@/lib/monitor/scheduler');
    startSourceMonitorScheduler();
  }
}
