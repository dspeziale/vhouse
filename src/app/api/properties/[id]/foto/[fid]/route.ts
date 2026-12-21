import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { PROPERTY_PHOTO_TYPES, propertyPhotoUrl } from '@/lib/property-photos';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
  console.error('/api/properties/foto/[fid] error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** La foto caricata (non cambia mai: si può tenere in cache). */
export async function GET(_req: Request, context: { params: Promise<{ id: string; fid: string }> }) {
  try {
    await requireAuth();
    const { id, fid } = await context.params;
    const photo = await prisma.propertyPhoto.findFirst({ where: { id: fid, propertyId: id }, select: { data: true, mimeType: true } });
    if (!photo) return new NextResponse('Foto non trovata', { status: 404 });
    return new NextResponse(new Uint8Array(photo.data), {
      headers: {
        'Content-Type': PROPERTY_PHOTO_TYPES.includes(photo.mimeType) ? photo.mimeType : 'application/octet-stream',
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    return fail(err);
  }
}

/** Toglie una foto caricata. */
export async function DELETE(_req: Request, context: { params: Promise<{ id: string; fid: string }> }) {
  try {
    await requireAuth(['ADMIN', 'AGENT']);
    const { id, fid } = await context.params;
    const property = await prisma.property.findUnique({ where: { id }, select: { images: true } });
    if (!property) return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });
    await prisma.propertyPhoto.deleteMany({ where: { id: fid, propertyId: id } });
    const url = propertyPhotoUrl(id, fid);
    await prisma.property.update({ where: { id }, data: { images: property.images.filter((u) => u !== url) } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
