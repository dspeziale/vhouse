'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import DataTable, { type Column } from '@/components/DataTable';
import AskingQuotesPanel from '@/components/AskingQuotesPanel';
import { Modal, PageHero, Panel, heroGhostBtn, heroPrimaryBtn, inputCls, primaryBtn, secondaryBtn } from '@/components/crm/ui';
import { omiSemesterLabel, omiSemesterOptions, parseEuro } from '@/lib/omi';
import { ArrowLeft, ClipboardPaste, Info, Landmark, Save, Search } from 'lucide-react';

interface OmiRow {
  id: string;
  name: string;
  municipio: string | null;
  toponymCode: string | null;
  postalCodes: string[];
  omiMinSqm: number | null;
  omiMaxSqm: number | null;
  omiSemester: string | null;
  avgAskingSqm: number | null;
  activeCount: number;
}

type Draft = { min: string; max: string };
const eur = (n: number | null) => (n ? `€${Math.round(n).toLocaleString('it-IT')}` : '—');

export default function OmiPage() {
  // semestre corrente dal server (niente date durante il prerender)
  const [current, setCurrent] = useState('');
  const [semester, setSemester] = useState('');
  const semesters = useMemo(() => (current ? omiSemesterOptions(current) : []), [current]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'' | 'missing' | 'stale'>('');
  const [counts, setCounts] = useState<{ total?: number; withOmi?: number; current?: number }>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRole(d?.user?.role ?? null))
      .catch(() => {});
  }, []);
  const canEdit = role === 'ADMIN' || role === 'AGENT';
  const dirty = Object.keys(drafts).length;

  function setDraft(row: OmiRow, field: keyof Draft, value: string) {
    setDrafts((d) => {
      const cur = d[row.id] || { min: row.omiMinSqm ? String(Math.round(row.omiMinSqm)) : '', max: row.omiMaxSqm ? String(Math.round(row.omiMaxSqm)) : '' };
      return { ...d, [row.id]: { ...cur, [field]: value } };
    });
  }

  async function send(rows: { locationId?: string; zone?: string; min: number | null; max: number | null }[]) {
    setSaving(true);
    if (!semester) return null;
    const res = await fetch('/api/omi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ semester, rows }) });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setMsg({ text: d.error || 'Salvataggio non riuscito', tone: 'err' });
      return null;
    }
    const parts = [`${d.saved} zone salvate per il ${omiSemesterLabel(semester)}`];
    if (d.cleared) parts.push(`${d.cleared} quotazioni cancellate`);
    if (d.invalid?.length) parts.push(`minimo maggiore del massimo o valore mancante: ${d.invalid.join(', ')}`);
    if (d.notFound?.length) parts.push(`zone non riconosciute: ${d.notFound.slice(0, 8).join(', ')}${d.notFound.length > 8 ? '…' : ''}`);
    setMsg({ text: parts.join(' · '), tone: d.invalid?.length || d.notFound?.length ? 'err' : 'ok' });
    setReloadKey((k) => k + 1);
    return d;
  }

  async function saveDrafts() {
    const rows = Object.entries(drafts).map(([locationId, v]) => ({ locationId, min: parseEuro(v.min), max: parseEuro(v.max) }));
    if (await send(rows)) setDrafts({});
  }

  const cell = (row: OmiRow, field: keyof Draft) => {
    const draft = drafts[row.id];
    const base = field === 'min' ? row.omiMinSqm : row.omiMaxSqm;
    const value = draft ? draft[field] : base ? String(Math.round(base)) : '';
    if (!canEdit) return <span className="tabular-nums">{eur(base)}</span>;
    return (
      <input
        inputMode="numeric"
        value={value}
        onChange={(e) => setDraft(row, field, e.target.value)}
        placeholder="—"
        className={`w-24 rounded-lg border px-2 py-1.5 text-right text-sm tabular-nums focus:border-teal-600 focus:outline-none ${draft ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}
      />
    );
  };

  const columns: Column<OmiRow>[] = [
    {
      key: 'name',
      label: 'Zona',
      sortable: true,
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate font-bold text-[#0B192C]">
            {r.toponymCode && <span className="mr-1.5 font-mono text-[10px] text-slate-400">{r.toponymCode}</span>}
            {r.name}
          </p>
          <p className="truncate text-[11px] text-slate-500">
            {r.municipio || '—'}
            {r.postalCodes.length > 0 && ` · CAP ${r.postalCodes.join(' ')}`}
          </p>
        </div>
      ),
    },
    { key: 'omiMinSqm', label: 'OMI min €/mq', sortable: true, align: 'right', render: (r) => cell(r, 'min') },
    { key: 'omiMaxSqm', label: 'OMI max €/mq', sortable: true, align: 'right', render: (r) => cell(r, 'max') },
    {
      key: 'omiSemester',
      label: 'Semestre',
      sortable: true,
      render: (r) => {
        const cur = Boolean(current) && r.omiSemester?.startsWith(current);
        return (
          <span className={`text-xs font-semibold ${!r.omiSemester ? 'text-slate-400' : cur ? 'text-emerald-700' : 'text-amber-700'}`}>
            {r.omiSemester ? omiSemesterLabel(r.omiSemester.slice(0, 7)) : 'da inserire'}
          </span>
        );
      },
    },
    {
      key: 'avgAskingSqm',
      label: 'Richiesto medio',
      sortable: true,
      align: 'right',
      render: (r) => {
        if (!r.avgAskingSqm) return <span className="text-xs text-slate-400">—</span>;
        const mid = r.omiMinSqm && r.omiMaxSqm ? (r.omiMinSqm + r.omiMaxSqm) / 2 : null;
        const pct = mid ? Math.round(((r.avgAskingSqm - mid) / mid) * 100) : null;
        return (
          <span className="text-xs tabular-nums text-slate-700">
            {eur(r.avgAskingSqm)}
            {pct != null && <span className={`ml-1 font-bold ${pct > 0 ? 'text-orange-600' : 'text-emerald-700'}`}>{pct > 0 ? `+${pct}` : pct}%</span>}
          </span>
        );
      },
    },
    { key: 'activeCount', label: 'In vendita', sortable: true, align: 'right', render: (r) => <span className="text-xs tabular-nums text-slate-600">{r.activeCount}</span> },
  ];

  return (
    <AppShell title="Quotazioni OMI" subtitle="Inserimento semestrale per zona">
      <div className="space-y-6">
        <PageHero
          eyebrow="Analisi di mercato"
          title="Quotazioni OMI per zona"
          subtitle="Valori di compravendita (€/mq) dell’Osservatorio del Mercato Immobiliare, da aggiornare a ogni semestre. Usati nell’Opportunity Score delle vendite."
          actions={
            <>
              <Link href="/analisi" className={heroGhostBtn}>
                <ArrowLeft className="h-4 w-4" /> Analisi
              </Link>
              {canEdit && (
                <button className={heroPrimaryBtn} onClick={() => setPasteOpen(true)}>
                  <ClipboardPaste className="h-4 w-4" /> Incolla da Excel
                </button>
              )}
            </>
          }
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <label className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
              <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-400">Semestre da inserire</span>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="mt-1 w-full bg-transparent text-lg font-extrabold text-white focus:outline-none [&>option]:text-slate-900"
              >
                {semesters.map((s) => (
                  <option key={s} value={s}>
                    {omiSemesterLabel(s)}
                  </option>
                ))}
              </select>
            </label>
            {(
              [
                ['Zone', counts.total],
                ['Con quotazione OMI', counts.withOmi],
                [current ? `Aggiornate al ${omiSemesterLabel(current)}` : 'Aggiornate', counts.current],
              ] as [string, number | undefined][]
            ).map(([label, n]) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
                <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{n ?? 0}</p>
              </div>
            ))}
          </div>
        </PageHero>

        {msg && (
          <div className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${msg.tone === 'ok' ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            <span>{msg.text}</span>
            <button onClick={() => setMsg(null)} className="font-bold">
              ✕
            </button>
          </div>
        )}

        <Panel
          title="Zone di Roma"
          icon={Landmark}
          action={
            canEdit && dirty > 0 ? (
              <div className="flex items-center gap-2">
                <button className={secondaryBtn} onClick={() => setDrafts({})}>
                  Annulla
                </button>
                <button className={`${primaryBtn} inline-flex items-center gap-1.5`} disabled={saving} onClick={saveDrafts}>
                  <Save className="h-3.5 w-3.5" /> {saving ? 'Salvataggio…' : `Salva ${dirty} ${dirty === 1 ? 'zona' : 'zone'}`}
                </button>
              </div>
            ) : null
          }
        >
          <div className="mb-3 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className={`${inputCls} pl-9`} placeholder="Cerca zona, municipio, codice o CAP" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
              {(
                [
                  ['', 'Tutte'],
                  ['missing', 'Senza OMI'],
                  ['stale', 'Da aggiornare'],
                ] as const
              ).map(([v, label]) => (
                <button key={v || 'all'} onClick={() => setFilter(v)} className={`rounded-lg px-3 py-1.5 ${filter === v ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <DataTable<OmiRow>
            endpoint="/api/omi"
            params={{ q: q.trim() || undefined, missing: filter === 'missing' ? '1' : undefined, stale: filter === 'stale' ? '1' : undefined }}
            columns={columns}
            rowKey={(r) => r.id}
            defaultSort={{ key: 'name', dir: 'asc' }}
            emptyText="Nessuna zona con questi filtri"
            reloadKey={reloadKey}
            onData={(d) => {
              setCounts((d.counts as typeof counts) || {});
              const s = String(d.semester || '');
              setCurrent(s);
              setSemester((prev) => prev || s);
            }}
          />
          <p className="mt-3 flex items-start gap-1.5 text-[11px] text-slate-500">
            <Info className="mt-0.5 h-3 w-3 shrink-0" />
            Le quotazioni si trovano su geopoi.agenziaentrate.gov.it (Consultazione valori immobiliari) o nei file OMI scaricabili. Per ogni zona indica il minimo e il massimo di
            compravendita delle abitazioni civili in stato normale. Una zona con entrambi i campi vuoti perde la quotazione.
          </p>
        </Panel>

        <AskingQuotesPanel />
      </div>

      {pasteOpen && (
        <PasteModal
          semester={semester}
          saving={saving}
          onClose={() => setPasteOpen(false)}
          onSend={async (rows) => {
            if (await send(rows)) setPasteOpen(false);
          }}
        />
      )}
    </AppShell>
  );
}

/** Righe copiate da Excel/Sheets (tabulazioni) o CSV (; o ,): zona, min, max. */
function parsePasted(text: string) {
  const rows: { zone: string; min: number | null; max: number | null }[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.includes('\t') ? line.split('\t') : line.includes(';') ? line.split(';') : line.split(/,(?=\s*[\d€])/);
    const [zone, a, b] = parts.map((p) => p.trim());
    const min = parseEuro(a);
    const max = parseEuro(b);
    if (!zone || (min == null && max == null)) continue; // intestazioni e righe vuote
    rows.push({ zone, min, max });
  }
  return rows;
}

function PasteModal({
  semester,
  saving,
  onClose,
  onSend,
}: {
  semester: string;
  saving: boolean;
  onClose: () => void;
  onSend: (rows: { zone: string; min: number | null; max: number | null }[]) => void;
}) {
  const [text, setText] = useState('');
  const rows = useMemo(() => parsePasted(text), [text]);
  return (
    <Modal
      title="Incolla quotazioni OMI"
      subtitle={`Semestre: ${omiSemesterLabel(semester)}`}
      onClose={onClose}
      footer={
        <>
          <button className={secondaryBtn} onClick={onClose}>
            Annulla
          </button>
          <button className={primaryBtn} disabled={!rows.length || saving} onClick={() => onSend(rows)}>
            {saving ? 'Salvataggio…' : `Salva ${rows.length} zone`}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-slate-600">
          Copia da Excel o Google Sheets tre colonne: <b>zona</b> (nome, codice come Q.XII o CAP), <b>minimo €/mq</b>, <b>massimo €/mq</b>. L’intestazione viene ignorata.
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          placeholder={'Trastevere\t4800\t6900\nQ.XII\t3100\t4300\n00197\t5200\t7400'}
          className={`${inputCls} font-mono text-xs`}
          autoFocus
        />
        {rows.length > 0 && (
          <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-100 text-xs">
            {rows.slice(0, 50).map((r, i) => (
              <div key={i} className="flex justify-between gap-2 border-b border-slate-50 px-3 py-1.5 last:border-0">
                <span className="truncate font-semibold text-[#0B192C]">{r.zone}</span>
                <span className={`tabular-nums ${r.min != null && r.max != null && r.min <= r.max ? 'text-slate-600' : 'text-rose-600'}`}>
                  {eur(r.min)} – {eur(r.max)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
