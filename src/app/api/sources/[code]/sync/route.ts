import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import type { NormalizedPropertyInput } from '@/lib/connectors/types';

export async function POST(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { code } = await context.params;

    const source = await prisma.source.findUnique({ where: { code } });
    if (!source) {
      return NextResponse.json({ error: 'Fonte non trovata' }, { status: 404 });
    }

    if (source.status !== 'ACTIVE') {
      return NextResponse.json(
        {
          message: `Connettore "${source.name}" non ancora attivo (${source.authorizationStatus}). ${source.authRequirements || ''}`,
          requiresAuthorization: true,
        },
        { status: 200 }
      );
    }

    if (code === 'authorized-xml-feed') {
      const feedUrl = source.endpointUrl || process.env.FEED_XML_URL;
      if (!feedUrl) {
        return NextResponse.json(
          { error: 'FEED_XML_URL non configurato.' },
          { status: 400 }
        );
      }

      const res = await fetch(feedUrl);
      if (!res.ok) {
        await prisma.sourceSyncLog.create({
          data: {
            sourceId: source.id,
            status: 'FAILED',
            errorMessage: `HTTP ${res.status} dal feed autorizzato`,
            finishedAt: new Date(),
          },
        });
        return NextResponse.json({ error: `Errore fetch feed: HTTP ${res.status}` }, { status: 502 });
      }
      const json = await res.json();
      const items: NormalizedPropertyInput[] = Array.isArray(json) ? json : json.items ?? [];
      const summary = await ingestPropertiesForSource(code, items, session.userId);
      return NextResponse.json({ summary });
    }

    if (code === 'omi-open-data') {
      const zoneUrl =
        'https://raw.githubusercontent.com/ondata/quotazioni-immobiliari-agenzia-entrate/master/data/QI_294585_1_20181_ZONE_utf8.csv';
      const valUrl =
        'https://raw.githubusercontent.com/ondata/quotazioni-immobiliari-agenzia-entrate/master/data/QI_294585_1_20181_VALORI_utf8.csv';

      const [zRes, vRes] = await Promise.all([fetch(zoneUrl), fetch(valUrl)]);
      if (!zRes.ok || !vRes.ok) {
        return NextResponse.json({ error: 'Impossibile scaricare i CSV OMI Open Data.' }, { status: 502 });
      }

      const [zText, vText] = await Promise.all([zRes.text(), vRes.text()]);

      // Map LinkZona -> Zona_Descr for ROMA
      const zonaDescMap = new Map<string, string>();
      for (const line of zText.split(/\r?\n/)) {
        if (!line.includes(',ROMA,')) continue;
        const cols = line.split(',');
        if (cols.length >= 12) {
          const linkZona = cols[11]?.trim();
          const descr = cols[9]?.replace(/'/g, '').trim();
          if (linkZona && descr) zonaDescMap.set(linkZona, descr);
        }
      }

      // Map LinkZona -> { min, max } for Abitazioni civili (NORMALE) in ROMA
      const locations = await prisma.location.findMany();
      let updatedCount = 0;

      for (const line of vText.split(/\r?\n/)) {
        if (!line.includes(',ROMA,') || !line.includes('Abitazioni civili')) continue;
        const cols = line.split(',');
        if (cols.length < 17) continue;
        const linkZona = cols[10]?.trim();
        const stato = cols[13]?.trim();
        const minVal = Number(cols[15]);
        const maxVal = Number(cols[16]);
        if (!linkZona || stato !== 'NORMALE' || !minVal || !maxVal) continue;

        const descr = (zonaDescMap.get(linkZona) || '').toLowerCase();
        if (!descr) continue;

        for (const loc of locations) {
          if (descr.includes(loc.name.toLowerCase())) {
            // dato del 2018: solo dove manca una quotazione più recente
            await prisma.location.updateMany({
              where: { id: loc.id, OR: [{ omiSemester: null }, { omiSemester: { startsWith: '2018' } }] },
              data: {
                omiMinSqm: minVal,
                omiMaxSqm: maxVal,
                omiSemester: '2018-S1 (Open Data AdE / onData)',
              },
            });
            updatedCount++;
          }
        }
      }

      await prisma.sourceSyncLog.create({
        data: {
          sourceId: source.id,
          status: 'SUCCESS',
          itemsFetched: zonaDescMap.size,
          itemsUpdated: updatedCount,
          finishedAt: new Date(),
        },
      });
      await prisma.source.update({
        where: { id: source.id },
        data: { lastSyncAt: new Date(), importedCount: updatedCount },
      });

      return NextResponse.json({
        message: `Sincronizzazione OMI completata: aggiornati ${updatedCount} quartieri/zone di Roma da Open Data Agenzia delle Entrate (onData).`,
      });
    }

    // For manual / csv-import we log a clean verification check
    await prisma.sourceSyncLog.create({
      data: {
        sourceId: source.id,
        status: 'SUCCESS',
        itemsFetched: 0,
        itemsCreated: 0,
        finishedAt: new Date(),
      },
    });
    await prisma.source.update({
      where: { id: source.id },
      data: { lastSyncAt: new Date() },
    });

    return NextResponse.json({
      message: `Verifica completata per "${source.name}". Nessun nuovo record esterno in coda.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore sincronizzazione' }, { status: 500 });
  }
}
