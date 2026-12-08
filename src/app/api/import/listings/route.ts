import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import { rowToProperty } from '@/lib/connectors/listing-rows';
import { matchNewProperties } from '@/lib/matching';
import type { NormalizedPropertyInput } from '@/lib/connectors/types';

export const maxDuration = 300;

const SOURCE = { code: 'import-elenchi', name: 'Import elenchi annunci (privati, Excel/CSV)' };

const cell = z.union([z.string(), z.number()]).optional();
const bodySchema = z.union([
  z.object({
    contract: z.enum(['VENDITA', 'AFFITTO']),
    fileName: z.string().max(200).optional(),
    rows: z
      .array(
        z.object({
          title: cell,
          bathrooms: cell,
          rooms: cell,
          portal: cell,
          price: cell,
          surface: cell,
          condition: cell,
          advertiserName: cell,
          advertiserType: cell,
          phone: cell,
          otherPhones: cell,
          publishedAt: cell,
          url: cell,
        })
      )
      .min(1)
      .max(400),
  }),
  // fine import a blocchi: abbinamenti con acquirenti e ricerche salvate una volta sola
  z.object({ finalize: z.literal(true), createdIds: z.array(z.string()).max(20000), fileName: z.string().max(200).optional(), totals: z.record(z.string(), z.number()).optional() }),
]);

/**
 * Import di un elenco di annunci (es. export privati BetterPlace), letto nel browser o dallo script
 * della cartella raw e inviato a blocchi. Al server arrivano solo dati già estratti, mai il file.
 */
export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Dati non validi', details: parsed.error.flatten() }, { status: 400 });

    if ('finalize' in parsed.data) {
      // abbinamenti in background: con migliaia di immobili nuovi durano più del timeout della richiesta
      const ids = parsed.data.createdIds;
      void matchNewProperties(ids).catch((e) => console.error('[import] abbinamenti', e));
      const m = { queued: ids.length };
      await logAudit({
        userId: session.userId,
        action: 'IMPORT_LISTINGS',
        entityType: 'PROPERTY',
        details: { fileName: parsed.data.fileName, ...(parsed.data.totals || {}), created: parsed.data.createdIds.length },
      });
      return NextResponse.json({ ok: true, matching: m });
    }

    const { rows, contract } = parsed.data;
    await prisma.source.upsert({
      where: { code: SOURCE.code },
      update: {},
      create: { code: SOURCE.code, name: SOURCE.name, type: 'CSV_IMPORT', status: 'ACTIVE', authorizationStatus: 'Dati forniti dall’utente (servizio in abbonamento)' },
    });

    const items: NormalizedPropertyInput[] = [];
    const skipped: Record<string, number> = {};
    for (const r of rows) {
      const res = rowToProperty(
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === undefined ? undefined : String(v)])),
        contract
      );
      if (res.item) items.push(res.item);
      else skipped[res.skip!] = (skipped[res.skip!] || 0) + 1;
    }
    const summary = items.length
      ? await ingestPropertiesForSource(SOURCE.code, items, session.userId, { skipMatching: true })
      : { fetched: 0, created: 0, updated: 0, merged: 0, errors: 0, createdIds: [] as string[] };
    return NextResponse.json({ ...summary, skipped });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/import/listings error:', err);
    return NextResponse.json({ error: 'Errore durante l’importazione' }, { status: 500 });
  }
}
