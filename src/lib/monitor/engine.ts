import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { MONITOR_CATALOG } from './catalog';

export function getNextMondayNineRome(fromDate: Date = new Date()): Date {
  // Compute next Monday 09:00 in Europe/Rome (UTC+1/+2)
  const d = new Date(fromDate);
  const day = d.getDay(); // 0=Sun, 1=Mon
  let daysUntilMonday = (8 - day) % 7;
  if (daysUntilMonday === 0) {
    const romeHour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Rome',
        hour: '2-digit',
        hour12: false,
      }).format(d)
    );
    if (romeHour >= 9) daysUntilMonday = 7;
  }
  const target = new Date(d.getTime() + daysUntilMonday * 86400000);
  // Set 09:00 Europe/Rome (~08:00 UTC in winter, 07:00 UTC in summer)
  target.setHours(9, 0, 0, 0);
  return target;
}

export async function ensureMonitorCatalogSeeded() {
  for (const item of MONITOR_CATALOG) {
    const existing = await prisma.dataSource.findUnique({
      where: { code: item.code },
    });

    if (!existing) {
      await prisma.dataSource.create({
        data: {
          code: item.code,
          name: item.name,
          category: item.category,
          url: item.url,
          docsUrl: item.docsUrl,
          description: item.description,
          geoCoverage: item.geoCoverage,
          dataType: item.dataType,
          accessMethod: item.accessMethod,
          updateFrequency: item.updateFrequency,
          state: item.initialState,
          isApprovedByAdmin: item.isApprovedByAdmin,
          isNew: true,
          license: {
            create: {
              licenseType: item.licenseType,
              costModel: item.costModel,
              termsSummary: item.termsSummary,
              requiresContract: item.requiresContract,
            },
          },
          integrationStatus: {
            create: {
              priority: item.priority,
              isIntegrated: item.isIntegrated,
              missingRequirements: item.missingRequirements,
              connectorCode: item.connectorCode,
            },
          },
        },
      });
    }
  }
}

async function checkUrlReachability(url: string): Promise<{
  httpStatus: number | null;
  robotsAllowed: boolean;
  contentHash: string | null;
}> {
  try {
    const parsed = new URL(url);
    let robotsAllowed = true;
    try {
      const rRes = await fetch(`${parsed.origin}/robots.txt`, {
        headers: { 'User-Agent': 'vHouse-SourceMonitor/1.0' },
        signal: AbortSignal.timeout(3500),
      });
      if (rRes.ok) {
        const rText = await rRes.text();
        if (/User-agent:\s*\*[\s\S]*?Disallow:\s*\/\s*$/im.test(rText)) {
          robotsAllowed = false;
        }
      }
    } catch {
      // ignore robots fetch errors
    }

    const res = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': 'vHouse-SourceMonitor/1.0' },
      signal: AbortSignal.timeout(5000),
    });

    const headerSig = `${res.status}|${res.headers.get('content-type') || ''}|${res.headers.get('last-modified') || ''}`;
    const contentHash = crypto.createHash('sha256').update(headerSig).digest('hex').slice(0, 16);

    return { httpStatus: res.status, robotsAllowed, contentHash };
  } catch {
    return { httpStatus: null, robotsAllowed: true, contentHash: null };
  }
}

export async function runSourceMonitor(triggerType: 'MANUAL' | 'SCHEDULED_CRON' = 'MANUAL') {
  await ensureMonitorCatalogSeeded();

  const sources = await prisma.dataSource.findMany({
    include: { license: true, integrationStatus: true },
    orderBy: { name: 'asc' },
  });

  let changedCount = 0;
  const manualActionNeeded: string[] = [];

  for (const src of sources) {
    const check = await checkUrlReachability(src.docsUrl || src.url);
    const prevHash = src.lastContentHash;
    const prevStatus = src.lastHttpStatus;

    const changed =
      (prevStatus !== null && check.httpStatus !== prevStatus) ||
      (prevHash !== null && check.contentHash !== null && check.contentHash !== prevHash);

    let changeSummary: string | null = null;
    if (changed) {
      changedCount++;
      changeSummary = `Rilevata variazione HTTP (${prevStatus ?? 'N/D'} → ${check.httpStatus ?? 'N/D'}) o intestazioni rispetto al controllo precedente.`;
    }

    await prisma.sourceMonitoringHistory.create({
      data: {
        dataSourceId: src.id,
        httpStatus: check.httpStatus,
        robotsAllowed: check.robotsAllowed,
        contentHash: check.contentHash,
        changeDetected: changed,
        changeSummary,
      },
    });

    await prisma.dataSource.update({
      where: { id: src.id },
      data: {
        lastCheckedAt: new Date(),
        lastHttpStatus: check.httpStatus,
        lastContentHash: check.contentHash ?? src.lastContentHash,
        hasRecentChanges: changed,
        isNew: false,
      },
    });

    if (!src.isApprovedByAdmin || src.integrationStatus?.missingRequirements) {
      manualActionNeeded.push(
        `${src.name}: ${src.integrationStatus?.missingRequirements || 'Richiede approvazione amministratore'}`
      );
    }
  }

  const refreshed = await prisma.dataSource.findMany();
  const totalSources = refreshed.length;
  const activeOrIntegrated = refreshed.filter(
    (s) => s.state === 'ATTIVA' || s.state === 'INTEGRATA'
  ).length;
  const newSourcesCount = refreshed.filter((s) => s.isNew).length;
  const paidSourcesCount = refreshed.filter((s) => s.state === 'A_PAGAMENTO').length;
  const toVerifyCount = refreshed.filter(
    (s) => s.state === 'DA_VERIFICARE' || s.state === 'NON_DISPONIBILE'
  ).length;

  const nextRunAt = getNextMondayNineRome();
  const summary = `Controllo ${triggerType === 'SCHEDULED_CRON' ? 'schedulato (Lunedì 09:00 Europe/Rome)' : 'manuale'} completato su ${totalSources} fonti: ${activeOrIntegrated} attive/integrate, ${paidSourcesCount} a pagamento, ${toVerifyCount} da verificare/non disponibili, ${changedCount} con modifiche rilevate.`;

  const report = await prisma.sourceMonitoringReport.create({
    data: {
      triggerType,
      totalSources,
      activeOrIntegrated,
      newSourcesCount,
      changedSourcesCount: changedCount,
      paidSourcesCount,
      toVerifyCount,
      manualActionNeeded,
      summary,
      nextRunAt,
    },
  });

  return report;
}
