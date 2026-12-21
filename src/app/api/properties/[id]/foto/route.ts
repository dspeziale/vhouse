import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { PROPERTY_PHOTO_MAX_BYTES, PROPERTY_PHOTO_MAX_COUNT, PROPERTY_PHOTO_TYPES, propertyPhotoUrl } from '@/lib/property-photos';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
  console.error('/api/properties/foto error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Aggiunge una foto all'immobile (una per richiesta, campo "file"). */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { id } = await context.params;
    const property = await prisma.property.findUnique({ where: { id }, select: { id: true, _count: { select: { photos: true } } } });
    if (!property) return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });
    if (property._count.photos >= PROPERTY_PHOTO_MAX_COUNT)
      return NextResponse.json({ error: `Al massimo ${PROPERTY_PHOTO_MAX_COUNT} foto caricate per immobile` }, { status: 400 });

    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: 'Nessun file' }, { status: 400 });
    if (!PROPERTY_PHOTO_TYPES.includes(file.type)) return NextResponse.json({ error: 'Solo immagini JPG, PNG, WebP o GIF' }, { status: 400 });
    if (file.size > PROPERTY_PHOTO_MAX_BYTES)
      return NextResponse.json({ error: `Foto troppo grande (massimo ${Math.round(PROPERTY_PHOTO_MAX_BYTES / 1024 / 1024)} MB)` }, { status: 413 });

    const photo = await prisma.propertyPhoto.create({
      data: { propertyId: id, mimeType: file.type, size: file.size, data: Buffer.from(await file.arrayBuffer()), uploadedBy: session.email.toLowerCase() },
      select: { id: true },
    });
    const url = propertyPhotoUrl(id, photo.id);
    await prisma.property.update({ where: { id }, data: { images: { push: url } } });
    return NextResponse.json({ url }, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
