'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { Panel } from '@/components/crm/ui';
import { parseListingSheet, type ParsedListingSheet } from '@/lib/client/listing-sheet';

const CHUNK = 150;

/**
 * Import di un elenco di annunci (es. export "Privati" di BetterPlace) da file .xlsx/.xls/.csv.
 * Il file si legge nel browser; al server arrivano solo le righe, a blocchi.
 */
export default function ListingImportPanel() {
  const [sheet, setSheet] = useState<ParsedListingSheet | null>(null);
  const [contract, setContract] = useState<'VENDITA' | 'AFFITTO'>('VENDITA');
  const [busy, setBusy] = useState(false);
  // zona OMI della ricerca esportata (es. "E97" per un export dell'Olgiata)
  const [zone, setZone] = useState('');
  const [zones, setZones] = useState<{ code: string; name: string }[]>([]);
  useEffect(() => {
    fetch('/api/locations')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.omiZones && setZones(d.omiZones))
      .catch(() => undefined);
  }, []);
  const zoneCode = /^[A-Z]\d{1,3}$/.test(zone.trim().toUpperCase().split(/\s/)[0]) ? zone.trim().toUpperCase().split(/\s/)[0] : '';
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ created: number; updated: number; merged: number; skipped: number; errors: number; zoned: number; photos: number; descriptions: number; photoMatched: number } | null>(null);

  async function onFile(file: File) {
    setError('');
    setResult(null);
    try {
      const s = await parseListingSheet(file);
      if (!s.rows.length) throw new Error('nessuna riga');
      if (!s.rows.some((r) => r.title && r.price)) throw new Error('colonne non riconosciute');
      setSheet(s);
      setContract(s.contractGuess);
    } catch (e) {
      setSheet(null);
      setError(`File non leggibile (${e instanceof Error ? e.message : 'errore'}). Servono almeno le colonne Titolo, Prezzo e Superficie.`);
    }
  }

  async function runImport() {
    if (!sheet) return;
    setBusy(true);
    setError('');
    const totals = { created: 0, updated: 0, merged: 0, skipped: 0, errors: 0, zoned: 0, photos: 0, descriptions: 0, photoMatched: 0 };
    const createdIds: string[] = [];
    for (let i = 0; i < sheet.rows.length; i += CHUNK) {
      setProgress(`${Math.min(i + CHUNK, sheet.rows.length)} / ${sheet.rows.length}`);
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok; attempt++) {
        const r = await fetch('/api/import/listings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contract, fileName: sheet.fileName, rows: sheet.rows.slice(i, i + CHUNK), ...(zoneCode ? { omiZone: zoneCode } : {}) }),
        }).catch(() => null);
        if (r?.ok) {
          const d = await r.json();
          totals.created += d.created;
          totals.updated += d.updated;
          totals.merged += d.merged;
          totals.errors += d.errors;
          totals.zoned += d.zoned || 0;
          totals.photos += d.photos || 0;
          totals.descriptions += d.descriptions || 0;
          totals.photoMatched += d.photoMatched || 0;
          totals.skipped += Object.values((d.skipped || {}) as Record<string, number>).reduce((a, b) => a + b, 0);
          createdIds.push(...(d.createdIds || []));
          ok = true;
        } else await new Promise((res) => setTimeout(res, 3000));
      }
      if (!ok) {
        setError(`Importazione interrotta alla riga ${i + 1}: riprova (le righe già importate non vengono duplicate).`);
        setBusy(false);
        return;
      }
    }
    setProgress('abbinamento con acquirenti e ricerche salvate…');
    await fetch('/api/import/listings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ finalize: true, createdIds, fileName: sheet.fileName, totals, withdrawn: sheet.withdrawn }),
    }).catch(() => null);
    setBusy(false);
    setProgress('');
    setResult(totals);
  }

  const withPhone = sheet?.rows.filter((r) => r.phone).length ?? 0;

  return (
    <Panel title="Importa elenco annunci" icon={FileSpreadsheet}>
      <p className="text-xs text-slate-600">
        Carica l’export degli annunci (es. BetterPlace: attivi o ritirati, vendita o locazione) in formato .xlsx, .xls o .csv. Vengono importati con telefono
        dell’inserzionista, portale, stato e link all’annuncio; i doppioni si aggiornano. Nei file dei ritirati (colonna “Ritirato dal sito”) gli annunci
        passano tra i ritirati. Il file viene letto sul tuo computer: al server arrivano solo i dati.
      </p>

      {!sheet && (
        <label className="mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center hover:border-teal-500 hover:bg-teal-50/40">
          <Upload className="h-7 w-7 text-teal-600" />
          <span className="text-sm font-bold text-[#0B192C]">Scegli il file da importare</span>
          <span className="text-xs text-slate-500">.xlsx · .xls · .csv</span>
          <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
      )}

      {sheet && !result && (
        <div className="mt-3 space-y-3">
          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
            <p className="font-bold text-[#0B192C]">{sheet.fileName}</p>
            <p className="mt-0.5">
              {sheet.rows.length.toLocaleString('it-IT')} annunci{sheet.withdrawn ? ' ritirati' : ''} · {withPhone.toLocaleString('it-IT')} con telefono
            </p>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-700">Tipo di contratto</p>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
              {(['VENDITA', 'AFFITTO'] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => setContract(c)}
                  disabled={busy}
                  className={`rounded-lg px-4 py-2 ${contract === c ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}
                >
                  {c === 'VENDITA' ? 'Vendite' : 'Locazioni'}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Riconosciuto dal file; i titoli con “in affitto” / “in vendita” prevalgono riga per riga.</p>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-700">Zona OMI della ricerca (facoltativa)</p>
            <input
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              list="import-omi-zones"
              disabled={busy}
              placeholder="es. E97 Olgiata"
              className="w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <datalist id="import-omi-zones">
              {zones.map((z) => (
                <option key={z.code} value={`${z.code} ${z.name}`} />
              ))}
            </datalist>
            <p className="mt-1 text-[11px] text-slate-500">
              Se l’export è di una sola zona (es. la ricerca BetterPlace “Olgiata”), indicala: gli annunci senza indirizzo prendono questa zona OMI, così li ritrovi nei
              filtri per zona. Chi ha già una via o una zona propria la tiene.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={runImport} disabled={busy} className="rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-60">
              {busy ? `Importazione ${progress}` : `Importa ${sheet.rows.length.toLocaleString('it-IT')} annunci`}
            </button>
            {!busy && (
              <button onClick={() => setSheet(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50">
                Cambia file
              </button>
            )}
          </div>
        </div>
      )}

      {result && (
        <div className="mt-3 space-y-2">
          <p className="flex items-center gap-2 text-sm font-bold text-emerald-700">
            <CheckCircle2 className="h-5 w-5" /> Importazione completata
          </p>
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            {[
              ['nuovi', result.created, 'bg-emerald-50 text-emerald-700'],
              ['aggiornati', result.updated, 'bg-sky-50 text-sky-700'],
              ['uniti a esistenti', result.merged, 'bg-violet-50 text-violet-700'],
              ['scartati', result.skipped + result.errors, 'bg-slate-50 text-slate-600'],
              ...(result.zoned ? [[`con zona ${zoneCode}`, result.zoned, 'bg-teal-50 text-teal-700']] : []),
              ...(result.photoMatched ? [['già in vHouse', result.photoMatched, 'bg-slate-50 text-slate-700'], ['foto aggiunte', result.photos, 'bg-amber-50 text-amber-700'], ['descrizioni aggiunte', result.descriptions, 'bg-amber-50 text-amber-700']] : []),
            ].map(([label, n, tone]) => (
              <div key={label as string} className={`rounded-xl p-2.5 ${tone}`}>
                <p className="text-xl font-extrabold tabular-nums">{(n as number).toLocaleString('it-IT')}</p>
                <p className="text-[11px] text-slate-600">{label}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">Scartati: righe senza prezzo o superficie. Gli immobili importati sono nella ricerca con i filtri “Privati” e “Vendita/Affitto”.</p>
          <button onClick={() => { setSheet(null); setResult(null); }} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">
            Importa un altro file
          </button>
        </div>
      )}

      {error && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
    </Panel>
  );
}
