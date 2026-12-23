import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import { rowToProperty, safeImageUrl } from '@/lib/connectors/listing-rows';
import { isUploadedPhoto } from '@/lib/property-photos';
import { matchNewProperties } from '@/lib/matching';
import type { NormalizedPropertyInput } from '@/lib/connectors/types';
import { refreshExits } from '@/lib/exit-outcome';
import { getOmiZone } from '@/lib/omi-zones';

export const maxDuration = 300;

const SOURCE = { code: 'import-elenchi', name: 'Import elenchi annunci (privati, Excel/CSV)' };

const cell = z.union([z.string(), z.number()]).optional();
const bodySchema = z.union([
  z.object({
    contract: z.enum(['VENDITA', 'AFFITTO']),
    /** zona OMI della ricerca esportata (es. E97 per l'Olgiata): vale per gli annunci che non ne hanno una propria */
    omiZone: z
      .string()
      .regex(/^[A-Z]\d{1,3}$/)
      .optional(),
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
          withdrawnAt: cell,
          portalId: cell,
          image: cell,
        })
      )
      .min(1)
      .max(400),
  }),
  // fine import a blocchi: abbinamenti con acquirenti e ricerche salvate una volta sola
  z.object({
    finalize: z.literal(true),
    createdIds: z.array(z.string()).max(20000),
    fileName: z.string().max(200).optional(),
    totals: z.record(z.string(), z.number()).optional(),
    /** elenco dei ritirati: niente abbinamenti con acquirenti, si ricalcola l'esito (venduto / non venduto) */
    withdrawn: z.boolean().optional(),
  }),
]);

/**
 * Codice dell'annuncio sul portale → annuncio importato dagli elenchi (ultime cifre del link:
 * idealista /immobile/37733647/, casa.it /immobili/55399238, subito …-671114415.htm, immobiliare /annunci/123456/).
 * Tenuto in memoria 20 minuti: l'import dei ritirati arriva a blocchi da 150 righe.
 */
let pidCache: { at: number; map: Map<string, { id: string; portal: string | null }> } | null = null;
async function portalIdIndex() {
  if (pidCache && Date.now() - pidCache.at < 20 * 60000) return pidCache.map;
  const rows = await prisma.$queryRaw<{ id: string; pid: string; portal: string | null }[]>`
    SELECT pl.id, substring(pl.original_url from '([0-9]{6,})[^0-9]*$') AS pid, p.portal
    FROM property_listings pl
    JOIN sources s ON s.id = pl.source_id
    JOIN properties p ON p.id = pl.property_id
    WHERE s.code = ${SOURCE.code} AND pl.original_url IS NOT NULL`;
  const map = new Map<string, { id: string; portal: string | null }>();
  for (const r of rows) if (r.pid) map.set(r.pid, { id: r.id, portal: r.portal });
  pidCache = { at: Date.now(), map };
  return map;
}

/** Portale e numero dell'annuncio da un link (immobiliare.it/annunci/123456789/ → immobiliare.it|123456789). */
function portalKey(url: string): string | null {
  try {
    const u = new URL(url);
    const pid = /(\d{6,})\D*$/.exec(u.pathname)?.[1];
    return pid ? `${u.hostname.replace(/^www\./, '')}|${pid}` : null;
  } catch {
    return null;
  }
}

/**
 * Pagina dei risultati di un portale salvata in Excel: la foto di copertina va anche agli annunci già in vHouse
 * con lo stesso numero sullo stesso portale (da qualsiasi fonte, es. export BetterPlace), se non hanno già foto
 * del portale. Le foto caricate a mano restano. Non si legge niente dal portale: il link è nel file.
 * Restituisce gli indici delle righe abbinate e quanti immobili hanno avuto la foto.
 */
async function attachCoverPhotos(rows: { url?: string | number; image?: string | number }[]) {
  const wanted = new Map<string, { i: number; image: string }>();
  rows.forEach((r, i) => {
    const image = safeImageUrl(String(r.image ?? ''));
    const key = image && /^https?:/i.test(String(r.url ?? '')) ? portalKey(String(r.url)) : null;
    if (image && key) wanted.set(key, { i, image });
  });
  const matched = new Set<number>();
  if (!wanted.size) return { matched, photos: 0 };
  const pids = [...new Set([...wanted.keys()].map((k) => k.split('|')[1]))];
  const hits = await prisma.$queryRaw<{ property_id: string; url: string }[]>`
    SELECT property_id, original_url AS url FROM property_listings
    WHERE original_url IS NOT NULL AND substring(original_url from '([0-9]{6,})[^0-9]*$') = ANY(${pids})`;
  const byProperty = new Map<string, string>();
  for (const h of hits) {
    const key = portalKey(h.url);
    const w = key ? wanted.get(key) : undefined;
    if (!w) continue;
    matched.add(w.i);
    byProperty.set(h.property_id, w.image);
  }
  let photos = 0;
  if (byProperty.size) {
    const props = await prisma.property.findMany({ where: { id: { in: [...byProperty.keys()] } }, select: { id: true, images: true } });
    for (const p of props) {
      if (p.images.some((u) => !isUploadedPhoto(u))) continue;
      await prisma.property.update({ where: { id: p.id }, data: { images: [byProperty.get(p.id)!, ...p.images] } });
      photos++;
    }
  }
  return { matched, photos };
}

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
      if (parsed.data.withdrawn) void refreshExits({ rematchDeeds: true }).catch((e) => console.error('[import] esito ritirati', e));
      else void matchNewProperties(ids).catch((e) => console.error('[import] abbinamenti', e));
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
    const byPortalId = rows.some((r) => r.withdrawnAt && r.portalId) ? await portalIdIndex() : null;
    const cover = await attachCoverPhotos(rows);
    for (const [index, r] of rows.entries()) {
      const res = rowToProperty(
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === undefined ? undefined : String(v)])),
        contract
      );
      if (res.item) {
        // già in vHouse: la copertina l'ha già data attachCoverPhotos (solo a chi non ha foto), non deve
        // sostituire una galleria completa arrivata da un'altra fonte
        if (cover.matched.has(index)) delete res.item.images;
        // ritirato con lo stesso codice di un annuncio già importato (stesso portale): si aggiorna quello
        const pid = String(r.portalId ?? '').replace(/\D/g, '');
        const hit = res.item.withdrawnAt && pid ? byPortalId?.get(pid) : undefined;
        if (hit && (!hit.portal || !res.item.portal || hit.portal === res.item.portal)) res.item.linkedListingId = hit.id;
        items.push(res.item);
      } else if (!cover.matched.has(index)) {
        // senza superficie ma già in vHouse: la riga è servita a dare la foto, non è scartata
        const reason = res.skip === 'superficie mancante' && r.image ? 'non in vHouse e senza superficie' : res.skip!;
        skipped[reason] = (skipped[reason] || 0) + 1;
      }
    }
    const summary = items.length
      ? await ingestPropertiesForSource(SOURCE.code, items, session.userId, { skipMatching: true })
      : { fetched: 0, created: 0, updated: 0, merged: 0, errors: 0, createdIds: [] as string[] };
    // export di una sola zona: gli annunci senza via né località riconoscibile prendono la zona della ricerca
    let zoned = 0;
    const zone = parsed.data.omiZone ? getOmiZone(parsed.data.omiZone) : null;
    if (zone && items.length) {
      const links = await prisma.propertyListing.findMany({
        where: { externalId: { in: items.map((i) => i.externalId) } },
        select: { propertyId: true },
      });
      const ids = [...new Set(links.map((l) => l.propertyId))];
      const loc = zone.quartiere ? await prisma.location.findFirst({ where: { name: { equals: zone.quartiere, mode: 'insensitive' } }, select: { id: true, municipio: true } }) : null;
      const withZone = await prisma.property.updateMany({
        where: { id: { in: ids }, comune: 'Roma', omiZone: null },
        data: { omiZone: zone.code, omiZoneSource: 'RICERCA' },
      });
      zoned = withZone.count;
      if (zone.quartiere)
        await prisma.property.updateMany({
          where: { id: { in: ids }, comune: 'Roma', omiZone: zone.code, OR: [{ quartiere: null }, { quartiere: '' }] },
          data: { quartiere: zone.quartiere, quartiereSource: 'ZONA_OMI', ...(loc ? { locationId: loc.id, municipio: loc.municipio } : {}) },
        });
    }
    return NextResponse.json({ ...summary, skipped, zoned, photos: cover.photos, photoMatched: cover.matched.size });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/import/listings error:', err);
    return NextResponse.json({ error: 'Errore durante l’importazione' }, { status: 500 });
  }
}
