'use client';

import { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Link2, Upload } from 'lucide-react';
import { CATEGORY_ORDER, Field, Modal, categoryMeta, inputCls, primaryBtn, secondaryBtn } from '@/components/crm/ui';

/** Campi riconosciuti nelle colonne del file, con le intestazioni tipiche. */
const FIELDS: { key: string; label: string; re: RegExp }[] = [
  // prima i campi del CRM (le loro intestazioni contengono parole come "creato" o "contatto")
  { key: 'role', label: 'Acquirente (CR) / proprietario (CP)', re: /(interazion|ruolo|tipo (cliente|contatto)|CR\s*\/\s*CP)/i },
  { key: 'team', label: 'Team / agente', re: /(team|agente|ufficio|creato da)/i },
  { key: 'createdAt', label: 'Data di creazione', re: /(creat|inserit|data (di )?(inserimento|creazione)|^data$|registrat)/i },
  { key: 'relations', label: 'Relazioni (coniuge, fratello…)', re: /(relazion|parent|coniug|familiar|collegat)/i },
  { key: 'origin', label: 'Origine del contatto', re: /(origine|provenienza|fonte|canale|sorgente|source|lead)/i },
  { key: 'fullName', label: 'Nome e cognome', re: /^(nominativo|nome\s*(e|\/)\s*cognome|cognome\s*(e|\/)\s*nome|cliente|contatto|intestatario|proprietario)$/i },
  { key: 'firstName', label: 'Nome', re: /^(nome|first\s*name|name)$/i },
  { key: 'lastName', label: 'Cognome', re: /^(cognome|last\s*name|surname)$/i },
  { key: 'phone2', label: 'Telefono 2', re: /((tel|cell|telefono|numero|recapito)\S*\s*(2|ii|secondo|alternativo)\b|altro (tel|numero|recapito)|secondo (tel|numero))/i },
  { key: 'phone', label: 'Telefono', re: /(tel|cell|mobile|numero|phone|recapito)/i },
  { key: 'email', label: 'Email', re: /(e-?mail|posta)/i },
  { key: 'address', label: 'Indirizzo', re: /(indirizzo|via|residenza|address|civico|immobile)/i },
  { key: 'zone', label: 'Zona / comune', re: /(zona|quartiere|comune|citt|localit|municipio|cap)/i },
  { key: 'contract', label: 'Vendita / locazione (S / R)', re: /(intent|contratto|vendita\s*\/\s*(affitto|locazione)|tipo (richiesta|operazione|contratto)|^operazione$|^locazione$|^affitto$)/i },
  { key: 'motivation', label: 'Motivazione', re: /(motivazion|urgenza)/i },
  { key: 'budget', label: 'Budget / valore', re: /(budget|prezzo|valore|importo|cifra)/i },
  { key: 'rating', label: 'Classe A–D', re: /^(classe|rating|priorit|categoria cliente|abcd)/i },
  { key: 'notes', label: 'Note', re: /(note|commento|annotazion|osservazion)/i },
];

type Cell = string | number | boolean | Date | null;

/** CSV con separatore ; o , e campi tra virgolette. */
function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : (firstLine.match(/\t/g) || []).length > 0 ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === sep) {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

const asText = (c: Cell) => (c == null ? '' : c instanceof Date ? c.toLocaleDateString('it-IT') : String(c)).trim();

const GROUPS = [
  { value: 'POTENZIALE_VENDITORE', label: 'Venditori' },
  { value: 'ACQUIRENTE', label: 'Acquirenti' },
  { value: 'SEGNALATORE', label: 'Segnalatori' },
];

export default function ContactImportModal({
  onClose,
  onDone,
  defaultCategory = 'POTENZIALE_VENDITORE',
}: {
  onClose: () => void;
  onDone: (summary: string) => void;
  defaultCategory?: string;
}) {
  const [mode, setMode] = useState<'file' | 'sheet'>('file');
  const [sheetUrl, setSheetUrl] = useState('');
  const [table, setTable] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<string[]>([]);
  const [category, setCategory] = useState(defaultCategory);
  const [rating, setRating] = useState('');
  const [intent, setIntent] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ created: number; updated: number; skipped: number; errors: string[] } | null>(null);

  function loadTable(rows: string[][], name: string) {
    const nonEmpty = rows.filter((r) => r.some((c) => c && c.trim()));
    if (nonEmpty.length < 2) {
      setError('Il file non contiene righe da importare (serve una riga di intestazione e almeno un contatto).');
      return;
    }
    const header = nonEmpty[0];
    const used = new Set<string>();
    const auto = header.map((h) => {
      const f = FIELDS.find((x) => x.re.test(h.trim()) && !used.has(x.key));
      if (f) used.add(f.key);
      return f?.key || '';
    });
    // una sola colonna "Nome" senza "Cognome": è il nome completo del cliente
    const fn = auto.indexOf('firstName');
    if (fn >= 0 && !auto.includes('lastName') && !auto.includes('fullName')) auto[fn] = 'fullName';
    setTable(nonEmpty);
    setMapping(auto);
    setFileName(name);
    setError('');
  }

  async function onFile(file: File) {
    setError('');
    try {
      if (/\.csv$|\.txt$/i.test(file.name)) {
        loadTable(parseCsv(await file.text()), file.name);
      } else if (/\.xlsx?$/i.test(file.name)) {
        // .xlsx e vecchi .xls: date come gg/mm/aaaa, numeri come scritti nel file
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
        loadTable(data.map((r) => (r as Cell[]).map(asText)), file.name);
      } else {
        setError('Formato non supportato: usa .xlsx, .xls (Excel) o .csv.');
      }
    } catch {
      setError('Impossibile leggere il file. Prova a salvarlo come .xlsx o .csv.');
    }
  }

  async function loadSheet() {
    setBusy(true);
    setError('');
    const r = await fetch('/api/contacts/import/sheet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: sheetUrl }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      setError(d.error || 'Foglio non accessibile');
      return;
    }
    loadTable(parseCsv(d.csv), 'Google Sheet');
  }

  const mappedRows = useMemo(() => {
    if (!table) return [];
    return table.slice(1).map((r) => {
      const o: Record<string, string> = {};
      mapping.forEach((key, i) => {
        if (key && r[i]?.trim()) o[key] = o[key] ? `${o[key]} ${r[i].trim()}` : r[i].trim();
      });
      return o;
    });
  }, [table, mapping]);
  const hasName = mapping.some((m) => m === 'fullName' || m === 'firstName' || m === 'lastName');
  const withPhone = mappedRows.filter((r) => r.phone).length;
  // ruolo per riga (CR = acquirente, CP = proprietario): vale sulla scelta "Importa come"
  const roles = useMemo(() => {
    let buyers = 0;
    let owners = 0;
    for (const r of mappedRows) {
      const t = (r.role || '').toUpperCase();
      if (/\bCR\b|ACQUIRENT|COMPRATOR|CERCA/.test(t)) buyers++;
      else if (/\bCP\b|PROPRIETARI|VENDITOR|LOCATOR/.test(t)) owners++;
    }
    return { buyers, owners };
  }, [mappedRows]);

  async function runImport() {
    setBusy(true);
    setError('');
    const total = { created: 0, updated: 0, skipped: 0, linked: 0, errors: [] as string[] };
    const CHUNK = 500;
    for (let i = 0; i < mappedRows.length; i += CHUNK) {
      setProgress(`Importazione ${Math.min(i + CHUNK, mappedRows.length)} / ${mappedRows.length}…`);
      const r = await fetch('/api/contacts/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, defaultRating: rating || undefined, contractIntent: intent || undefined, source: `Import ${fileName}`.slice(0, 120), rows: mappedRows.slice(i, i + CHUNK) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || 'Importazione non riuscita');
        setBusy(false);
        return;
      }
      total.created += d.created;
      total.updated += d.updated;
      total.skipped += d.skipped;
      total.linked += d.linkedProperties || 0;
      total.errors.push(...(d.errors || []));
    }
    setBusy(false);
    setProgress('');
    setResult(total);
    onDone(
      `Import completato: ${total.created} nuovi contatti, ${total.updated} già presenti aggiornati, ${total.skipped} righe saltate` +
        (total.linked ? `, ${total.linked} immobili collegati al proprietario per telefono.` : '.')
    );
  }

  return (
    <Modal
      title="Importa contatti"
      subtitle="Da un file Excel o CSV, oppure da un Google Sheet condiviso. I doppioni (stesso telefono o email) vengono uniti."
      onClose={onClose}
      footer={
        result ? (
          <button onClick={onClose} className={primaryBtn}>
            Chiudi
          </button>
        ) : (
          <>
            <button onClick={onClose} className={secondaryBtn}>
              Annulla
            </button>
            {table && (
              <button onClick={runImport} disabled={busy || !hasName || mappedRows.length === 0} className={primaryBtn}>
                {busy ? progress || 'Importazione…' : `Importa ${mappedRows.length} contatti`}
              </button>
            )}
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2 font-bold text-emerald-700">
            <CheckCircle2 className="h-5 w-5" /> Importazione completata
          </p>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-emerald-50 p-3">
              <p className="text-2xl font-extrabold tabular-nums text-emerald-700">{result.created}</p>
              <p className="text-[11px] text-slate-600">nuovi</p>
            </div>
            <div className="rounded-xl bg-sky-50 p-3">
              <p className="text-2xl font-extrabold tabular-nums text-sky-700">{result.updated}</p>
              <p className="text-[11px] text-slate-600">già presenti, completati</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-2xl font-extrabold tabular-nums text-slate-600">{result.skipped}</p>
              <p className="text-[11px] text-slate-600">righe vuote o doppie</p>
            </div>
          </div>
          {result.errors.length > 0 && (
            <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">
              <p className="font-bold">Righe non importate</p>
              <ul className="mt-1 list-disc pl-4">
                {result.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : !table ? (
        <div className="space-y-4">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button onClick={() => setMode('file')} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${mode === 'file' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}>
              <FileSpreadsheet className="h-4 w-4" /> File Excel / CSV
            </button>
            <button onClick={() => setMode('sheet')} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${mode === 'sheet' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}>
              <Link2 className="h-4 w-4" /> Google Sheets
            </button>
          </div>
          {mode === 'file' ? (
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center hover:border-teal-500 hover:bg-teal-50/40">
              <Upload className="h-7 w-7 text-teal-600" />
              <span className="text-sm font-bold text-[#0B192C]">Scegli il file</span>
              <span className="text-xs text-slate-500">.xlsx, .xls o .csv, con una riga di intestazione (es. Nome, Cognome, Telefono, Indirizzo)</span>
              <input type="file" accept=".xlsx,.xls,.csv,.txt" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            </label>
          ) : (
            <div className="space-y-2">
              <Field label="Link del Google Sheet" hint="In Google Sheets: Condividi → “Chiunque abbia il link” può visualizzare.">
                <input value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" className={inputCls} />
              </Field>
              <button onClick={loadSheet} disabled={busy || !sheetUrl.trim()} className={primaryBtn}>
                {busy ? 'Caricamento…' : 'Carica il foglio'}
              </button>
            </div>
          )}
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            <strong className="text-[#0B192C]">{fileName}</strong>: {mappedRows.length} righe · {withPhone} con telefono. Controlla a quale campo corrisponde ogni colonna.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {table[0].map((h, i) => (
              <label key={i} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
                <span className="block truncate text-[11px] font-bold text-slate-700" title={h}>
                  {h || `Colonna ${i + 1}`}
                </span>
                <select
                  value={mapping[i] || ''}
                  onChange={(e) => setMapping((m) => m.map((x, j) => (j === i ? e.target.value : x)))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                >
                  <option value="">— non importare —</option>
                  {FIELDS.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {!hasName && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Indica almeno la colonna con il nome (o nome e cognome).</p>}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Importa come">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                {GROUPS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
                {CATEGORY_ORDER.filter((c) => !GROUPS.some((g) => g.value === c)).map((c) => (
                  <option key={c} value={c}>
                    {categoryMeta(c).plural}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Classe" hint="Se il file non ha una colonna classe">
              <select value={rating} onChange={(e) => setRating(e.target.value)} className={inputCls}>
                <option value="">Nessuna</option>
                <option value="A">A · ogni settimana</option>
                <option value="B">B · ogni mese</option>
                <option value="C">C · ogni 2 mesi</option>
                <option value="D">D · ogni 3 mesi</option>
              </select>
            </Field>
            <Field label="Vendita o locazione" hint="Se il file non ha la colonna">
              <select value={intent} onChange={(e) => setIntent(e.target.value)} className={inputCls}>
                <option value="">Non specificato</option>
                <option value="VENDITA">{category === 'ACQUIRENTE' || category === 'INVESTITORE' ? 'Acquisto' : 'Vendita'}</option>
                <option value="LOCAZIONE">{category === 'ACQUIRENTE' || category === 'INVESTITORE' ? 'Cerca in affitto' : 'Affitta (locazione)'}</option>
              </select>
            </Field>
          </div>
          {roles.buyers + roles.owners > 0 && (
            <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900">
              Dalla colonna acquirente/proprietario: <b>{roles.buyers}</b> acquirenti (CR) e <b>{roles.owners}</b> proprietari (CP). Le altre{' '}
              {mappedRows.length - roles.buyers - roles.owners} righe vanno in “{categoryMeta(category).plural}”.
            </p>
          )}
          {(category === 'PROPRIETARIO' || category === 'POTENZIALE_VENDITORE' || roles.owners > 0) && (
            <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-900">
              I venditori con lo stesso telefono di un annuncio vengono collegati in automatico al loro immobile nella sezione Immobili.
            </p>
          )}

          <div className="overflow-auto rounded-xl border border-slate-100">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 text-left text-slate-500">
                <tr>
                  {['Nome', 'Telefono', 'Email', 'Indirizzo', 'Zona'].map((h) => (
                    <th key={h} className="px-2 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mappedRows.slice(0, 6).map((r, i) => (
                  <tr key={i}>
                    <td className="max-w-[140px] truncate px-2 py-1.5 font-semibold">{r.fullName || [r.firstName, r.lastName].filter(Boolean).join(' ') || '—'}</td>
                    <td className="px-2 py-1.5 tabular-nums">{r.phone || '—'}</td>
                    <td className="max-w-[120px] truncate px-2 py-1.5">{r.email || '—'}</td>
                    <td className="max-w-[140px] truncate px-2 py-1.5">{r.address || '—'}</td>
                    <td className="max-w-[90px] truncate px-2 py-1.5">{r.zone || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
        </div>
      )}
    </Modal>
  );
}
