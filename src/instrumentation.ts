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
    const { startEmailDispatcher } = await import('@/lib/email/notifications');
    startEmailDispatcher();
    const { startListingAlertsScheduler } = await import('@/lib/email/listing-alerts');
    startListingAlertsScheduler();
    // mercato degli affitti brevi (Inside Airbnb): controllo settimanale delle nuove estrazioni
    const { startStrMarketScheduler } = await import('@/lib/str-market-sync');
    startStrMarketScheduler();
    // zone di Roma con i CAP: caricate una volta, o di nuovo se il file dati ha più zone di quelle in anagrafica
    setTimeout(async () => {
      try {
        const { prisma } = await import('@/lib/prisma');
        const { importRomaZones, ROMA_ZONES } = await import('@/lib/roma-zones');
        const have = await prisma.location.count({ where: { toponymCode: { not: null } } });
        if (have < ROMA_ZONES.length) console.log('[zone] import zone di Roma', await importRomaZones());
      } catch (err) {
        console.error('[zone] import non riuscito', err);
      }
    }, 15_000);
  }
}
