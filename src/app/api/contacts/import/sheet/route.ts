import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';

/**
 * Scarica un Google Sheet condiviso ("chiunque abbia il link") come CSV, per l'import dei contatti.
 * Accetta solo link docs.google.com/spreadsheets.
 */
export async function POST(req: Request) {
  try {
    await requireAuth(['ADMIN', 'AGENT']);
    const { url } = await req.json();
    let u: URL;
    try {
      u = new URL(String(url));
    } catch {
      return NextResponse.json({ error: 'Link non valido' }, { status: 400 });
    }
    const m = u.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
    if (u.hostname !== 'docs.google.com' || !m) {
      return NextResponse.json({ error: 'Serve il link di un Google Sheet (docs.google.com/spreadsheets/…)' }, { status: 400 });
    }
    const gid = u.searchParams.get('gid') || u.hash.match(/gid=(\d+)/)?.[1];
    const exportUrl = `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
    const r = await fetch(exportUrl, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
    const text = await r.text();
    if (!r.ok || /<html/i.test(text.slice(0, 200))) {
      return NextResponse.json(
        { error: 'Il foglio non è accessibile: in Google Sheets usa Condividi → "Chiunque abbia il link" (visualizzatore) e riprova.' },
        { status: 400 }
      );
    }
    if (text.length > 5_000_000) return NextResponse.json({ error: 'Foglio troppo grande (max 5 MB)' }, { status: 400 });
    return NextResponse.json({ csv: text });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore nel download del foglio' }, { status: 500 });
  }
}
