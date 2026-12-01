import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { importRomaZones, ROMA_ZONES, ROMA_ZONES_SOURCE } from '@/lib/roma-zones';

export const maxDuration = 120;

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Accesso riservato agli amministratori' }, { status: 403 });
  console.error('/api/admin/zones error:', err);
  return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
}

/** Elenco delle zone toponomastiche disponibili per l'import (con CAP). */
export async function GET() {
  try {
    await requireAuth();
    return NextResponse.json({ source: ROMA_ZONES_SOURCE, zones: ROMA_ZONES });
  } catch (err) {
    return fail(err);
  }
}

/** Importa o aggiorna tutte le zone di Roma con i CAP (idempotente). */
export async function POST() {
  try {
    const session = await requireAuth(['ADMIN']);
    const result = await importRomaZones();
    await logAudit({ userId: session.userId, action: 'IMPORT_ROMA_ZONES', entityType: 'LOCATION', details: { ...result } });
    return NextResponse.json(result);
  } catch (err) {
    return fail(err);
  }
}
