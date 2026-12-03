'use client';

import { useState } from 'react';
import { ListPlus, Pencil, Plus, Trash2 } from 'lucide-react';

export interface CustomField {
  label: string;
  value: string;
}

const SUGGESTIONS = {
  property: ['Spese condominiali', 'Riscaldamento', 'Esposizione', 'Anno di costruzione', 'Chiavi', 'Portiere', 'Stato occupazione', 'Motivo della vendita', 'Note visita'],
  contact: ['Professione', 'Motivo della vendita', 'Tempistiche', 'Budget massimo', 'Mutuo', 'Familiari', 'Orario preferito', 'Come ci ha conosciuto'],
};

/**
 * Campi aggiunti a mano su immobili e contatti (etichetta + valore). In lettura mostra i campi,
 * con "Modifica" si aggiungono, cambiano o tolgono; il salvataggio è a cura del chiamante.
 */
export default function CustomFieldsPanel({
  fields,
  kind,
  onSave,
  canEdit = true,
}: {
  fields: CustomField[] | null | undefined;
  kind: 'property' | 'contact';
  onSave: (fields: CustomField[]) => Promise<string | null>;
  canEdit?: boolean;
}) {
  const current = Array.isArray(fields) ? fields : [];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CustomField[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function start() {
    setDraft(current.length ? current.map((f) => ({ ...f })) : [{ label: '', value: '' }]);
    setError(null);
    setEditing(true);
  }

  async function save() {
    setBusy(true);
    const err = await onSave(draft.filter((f) => f.label.trim()));
    setBusy(false);
    if (err) return setError(err);
    setEditing(false);
  }

  const unused = SUGGESTIONS[kind].filter((s) => !draft.some((d) => d.label.toLowerCase() === s.toLowerCase()));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B192C]">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal-50 text-teal-700">
            <ListPlus className="h-3.5 w-3.5" />
          </span>
          Altri dati
        </h3>
        {canEdit && !editing && (
          <button onClick={start} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50">
            {current.length ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} {current.length ? 'Modifica' : 'Aggiungi'}
          </button>
        )}
      </div>

      {!editing ? (
        current.length ? (
          <dl className="divide-y divide-slate-100">
            {current.map((f) => (
              <div key={f.label} className="flex items-start justify-between gap-3 py-1.5 text-xs">
                <dt className="text-slate-500">{f.label}</dt>
                <dd className="whitespace-pre-line text-right font-semibold text-[#0B192C]">{f.value || '—'}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-xs text-slate-500">Nessun dato aggiunto. Usa “Aggiungi” per inserire informazioni tue (es. spese condominiali, chiavi, motivo della vendita).</p>
        )
      ) : (
        <div className="space-y-2">
          {error && <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">{error}</p>}
          {draft.map((f, i) => (
            <div key={i} className="flex gap-1.5">
              <input
                value={f.label}
                onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                placeholder="Nome del campo"
                className="w-2/5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold"
              />
              <input
                value={f.value}
                onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                placeholder="Valore"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs"
              />
              <button onClick={() => setDraft(draft.filter((_, j) => j !== i))} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Togli">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap gap-1">
            <button onClick={() => setDraft([...draft, { label: '', value: '' }])} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-[11px] font-bold text-slate-600 hover:border-teal-500">
              <Plus className="h-3 w-3" /> Campo
            </button>
            {unused.slice(0, 6).map((s) => (
              <button key={s} onClick={() => setDraft([...draft.filter((d) => d.label || d.value), { label: s, value: '' }])} className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-600 hover:bg-teal-50 hover:text-teal-700">
                + {s}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button onClick={() => setEditing(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600">
              Annulla
            </button>
            <button onClick={save} disabled={busy} className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50">
              {busy ? 'Salvataggio…' : 'Salva'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
