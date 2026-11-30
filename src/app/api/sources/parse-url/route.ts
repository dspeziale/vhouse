import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { parseAuthorizedUrl } from '@/lib/connectors/url-parser';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';

export async function POST(req: Request) {
  try {
    const session = await requireAuth();
    const { url, dryRun } = await req.json();

    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'URL mancante' }, { status: 400 });
    }

    const result = await parseAuthorizedUrl(url.trim());

    if (result.blocked) {
      return NextResponse.json({
        blocked: true,
        message: result.reason,
        items: [],
      });
    }

    if (result.items.length === 0) {
      return NextResponse.json({
        blocked: false,
        message:
          'Nessun dato immobiliare strutturato (JSON, Schema.org o prezzo+mq) trovato su questo URL. Usa Importa CSV per caricamenti da file.',
        items: [],
      });
    }

    if (dryRun) {
      return NextResponse.json({
        blocked: false,
        items: result.items,
        message: `Trovati ${result.items.length} immobili pronti per l'importazione.`,
      });
    }

    const summary = await ingestPropertiesForSource(
      'authorized-xml-feed',
      result.items,
      session.userId
    );

    return NextResponse.json({
      blocked: false,
      summary,
      message: `Importazione completata: ${summary.created} creati, ${summary.updated} aggiornati, ${summary.merged} deduplicati.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('URL parse error:', err);
    return NextResponse.json({ error: 'Errore lettura URL autorizzato' }, { status: 500 });
  }
}
