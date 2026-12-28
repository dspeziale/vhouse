import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import { rowImages, rowToProperty, safeImageUrl } from '@/lib/connectors/listing-rows';
import { isUploadedPhoto, keepUploadedPhotos } from '@/lib/property-photos';
import { cleanText } from '@/lib/connectors/listing-extract';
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
          images: z.string().max(40000).optional(),
          description: z.string().max(20000).optional(),
          bedrooms: cell,
          latitude: cell,
          longitude: cell,
          approximate: cell,
          address: cell,
          floor: cell,
          energyClass: cell,
          features: cell,
          zone: cell,
          contract: cell,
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
 * Annunci già in vHouse con lo stesso numero sullo stesso portale (da qualsiasi fonte, es. export BetterPlace):
 * - pagina dei risultati salvata in Excel: ricevono la foto di copertina, se non hanno già foto del portale;
 * - scheda completa (dataset di uno scraper esportato dall'utente): ricevono tutte le foto se ne hanno meno,
 *   la descrizione vera al posto di quella generata dal titolo e la posizione se manca.
 * Le foto caricate a mano restano. Non si legge niente dal portale: tutto è nel file.
 * Restituisce gli indici delle righe abbinate, quanti immobili hanno avuto foto e quanti la descrizione.
 */
type SheetRow = { url?: string | number; image?: string | number; images?: string; description?: string; latitude?: string | number; longitude?: string | number; approximate?: string | number };
async function attachCoverPhotos(rows: SheetRow[]) {
  const wanted = new Map<string, { i: number; images: string[]; description: string; lat?: number; lon?: number }>();
  rows.forEach((r, i) => {
    const gallery = rowImages({ images: r.images });
    const cover = safeImageUrl(String(r.image ?? ''));
    const images = gallery.length ? gallery : cover ? [cover] : [];
    const description = cleanText(String(r.description ?? ''));
    const key = /^https?:/i.test(String(r.url ?? '')) ? portalKey(String(r.url)) : null;
    const lat = Number(r.latitude);
    const lon = Number(r.longitude);
    const exact = lat > 35 && lat < 48 && lon > 6 && lon < 19 && !/^(1|true)$/i.test(String(r.approximate ?? ''));
    if (key && (images.length || description.length > 40)) wanted.set(key, { i, images, description, ...(exact ? { lat, lon } : {}) });
  });
  const matched = new Set<number>();
  if (!wanted.size) return { matched, photos: 0, descriptions: 0 };
  const pids = [...new Set([...wanted.keys()].map((k) => k.split('|')[1]))];
  const hits = await prisma.$queryRaw<{ property_id: string; url: string }[]>`
    SELECT property_id, original_url AS url FROM property_listings
    WHERE original_url IS NOT NULL AND substring(original_url from '([0-9]{6,})[^0-9]*$') = ANY(${pids})`;
  const byProperty = new Map<string, { i: number; images: string[]; description: string; lat?: number; lon?: number }>();
  for (const h of hits) {
    const key = portalKey(h.url);
    const w = key ? wanted.get(key) : undefined;
    if (!w) continue;
    matched.add(w.i);
    byProperty.set(h.property_id, w);
  }
  let photos = 0;
  let descriptions = 0;
  if (byProperty.size) {
    const props = await prisma.property.findMany({
      where: { id: { in: [...byProperty.keys()] } },
      select: { id: true, images: true, description: true, title: true, latitude: true, geoPrecision: true },
    });
    for (const p of props) {
      const w = byProperty.get(p.id)!;
      const data: Record<string, unknown> = {};
      const portalPhotos = p.images.filter((u) => !isUploadedPhoto(u)).length;
      if (w.images.length > portalPhotos) {
        data.images = keepUploadedPhotos(w.images, p.images);
        photos++;
      }
      // descrizione generata all'import dal titolo ("titolo + Annuncio pubblicato su …") o più corta: si usa quella vera
      const generated = !p.description || p.description.startsWith(p.title) || p.description.length < 200;
      if (w.description.length > 40 && (generated || w.description.length > p.description.length * 1.5)) {
        data.description = w.description.slice(0, 8000);
        descriptions++;
      }
      if (w.lat && w.lon && (p.latitude == null || p.geoPrecision !== 'MANUALE')) {
        data.latitude = w.lat;
        data.longitude = w.lon;
        data.geoPrecision = 'MANUALE';
      }
      if (Object.keys(data).length) await prisma.property.update({ where: { id: p.id }, data });
    }
  }
  return { matched, photos, descriptions };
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
    return NextResponse.json({ ...summary, skipped, zoned, photos: cover.photos, descriptions: cover.descriptions, photoMatched: cover.matched.size });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('POST /api/import/listings error:', err);
    return NextResponse.json({ error: 'Errore durante l’importazione' }, { status: 500 });
  }
}
