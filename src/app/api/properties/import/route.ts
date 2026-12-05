import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ingestPropertiesForSource } from '@/lib/connectors/importer';
import type { NormalizedPropertyInput } from '@/lib/connectors/types';
import type { PropertyCondition, PropertyType } from '@prisma/client';

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const { csvText } = await req.json();

    if (!csvText || typeof csvText !== 'string') {
      return NextResponse.json({ error: 'Contenuto CSV mancante' }, { status: 400 });
    }

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      return NextResponse.json(
        { error: 'Il CSV deve contenere intestazione e almeno una riga' },
        { status: 400 }
      );
    }

    const delimiter = lines[0].includes(';') ? ';' : ',';
    const headers = parseCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());

    const items: NormalizedPropertyInput[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i], delimiter);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? '';
      });

      const title = row['titolo'] || row['title'];
      const price = Number((row['prezzo'] || row['price'] || '').replace(/[^\d]/g, ''));
      const surfaceSqm = Number((row['superficie'] || row['mq'] || row['surface_sqm'] || '').replace(/[^\d]/g, ''));

      if (!title || !price || !surfaceSqm) continue;

      items.push({
        externalId: row['id'] || row['external_id'] || `CSV-${Date.now()}-${i}`,
        originalUrl: row['url'] || row['link'] || undefined,
        title,
        propertyType: ((row['tipologia'] || 'APPARTAMENTO').toUpperCase() as PropertyType) || 'APPARTAMENTO',
        price,
        surfaceSqm,
        rooms: row['locali'] ? Number(row['locali']) : undefined,
        bedrooms: row['camere'] ? Number(row['camere']) : undefined,
        bathrooms: row['bagni'] ? Number(row['bagni']) : undefined,
        floor: row['piano'] || undefined,
        condition: ((row['stato'] || 'BUONO').toUpperCase() as PropertyCondition) || 'BUONO',
        energyClass: row['classe_energetica'] || undefined,
        comune: row['comune'] || 'Roma',
        municipio: row['municipio'] || undefined,
        quartiere: row['quartiere'] || undefined,
        isAddressVerified: Boolean(row['quartiere']),
        description: row['descrizione'] || row['description'] || title,
        hasElevator: row['ascensore'] === '1' || row['ascensore']?.toLowerCase() === 'si',
        hasBalcony: row['balcone'] === '1' || row['balcone']?.toLowerCase() === 'si',
        hasTerrace: row['terrazzo'] === '1' || row['terrazzo']?.toLowerCase() === 'si',
        hasGarden: row['giardino'] === '1' || row['giardino']?.toLowerCase() === 'si',
        hasGarage: row['box'] === '1' || row['box']?.toLowerCase() === 'si',
        isDemoData: false,
      });
    }

    if (items.length === 0) {
      return NextResponse.json(
        { error: 'Nessun immobile valido trovato nel CSV (richiesti: titolo, prezzo, superficie)' },
        { status: 400 }
      );
    }

    const summary = await ingestPropertiesForSource('csv-import', items, session.userId);

    await logAudit({
      userId: session.userId,
      action: 'CSV_IMPORT',
      entityType: 'PROPERTY',
      details: { ...summary },
    });

    return NextResponse.json({ summary });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    console.error('CSV import error:', err);
    return NextResponse.json({ error: 'Errore importazione CSV' }, { status: 500 });
  }
}
