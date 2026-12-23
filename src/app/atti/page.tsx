'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import DataTable, { type Column } from '@/components/DataTable';
import { Modal, PageHero, Panel, heroGhostBtn, heroPrimaryBtn, inputCls, primaryBtn, secondaryBtn } from '@/components/crm/ui';
import { guessMapping, parseSheet, type ParsedSheet } from '@/lib/client/deed-sheet';
import { Car, CheckCircle2, FileSpreadsheet, Info, Link2, MapPinned, RefreshCw, Scale, Search, Trash2, Upload, XCircle } from 'lucide-react';
import PropertyTitle from '@/components/PropertyTitle';

/* ------------------------------------------------------------------ */

const FIELDS: { key: string; label: string; required?: boolean }[] = [
  { key: 'deedDate', label: 'Data atto', required: true },
  { key: 'price', label: 'Prezzo', required: true },
  { key: 'address', label: 'Indirizzo (via e civico)' },
  { key: 'civic', label: 'Civico (colonna separata)' },
  { key: 'comune', label: 'Comune' },
  { key: 'cap', label: 'CAP' },
  { key: 'zone', label: 'Zona / quartiere' },
  { key: 'surfaceSqm', label: 'Superficie mq' },
  { key: 'rooms', label: 'Vani / locali' },
  { key: 'cadastralCategory', label: 'Categoria catastale' },
  { key: 'floor', label: 'Piano' },
  { key: 'notes', label: 'Note' },
];

interface DeedRow {
  id: string;
  deedDate: string;
  address: string | null;
  comune: string;
  cap: string | null;
  zone: string | null;
  surfaceSqm: number | null;
  rooms: number | null;
  cadastralCategory: string | null;
  /** cantine (C02) e box/posti auto (C06) dell'atto */
  pertinences?: { cat: string; mq: number | null }[];
  price: number;
  pricePerSqm: number | null;
  matchStatus: 'AUTO' | 'REVIEW' | 'CONFIRMED' | 'REJECTED' | 'NONE';
  matchScore: number | null;
  matchReasons: string[];
  property: { id: string; title: string; price: number; surfaceSqm: number; status: string; quartiere: string | null } | null;
}

interface ZoneRow {
  id: string;
  name: string;
  municipio: string | null;
  toponymCode: string | null;
  deeds: number;
  soldSqm: number | null;
  askingSqm: number | null;
  gapPct: number | null;
}

const STATUS_META: Record<DeedRow['matchStatus'], { label: string; tone: string }> = {
  AUTO: { label: 'Abbinato', tone: 'bg-teal-50 text-teal-700 ring-teal-200' },
  CONFIRMED: { label: 'Confermato', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  REVIEW: { label: 'Da verificare', tone: 'bg-amber-50 text-amber-700 ring-amber-200' },
  REJECTED: { label: 'Nessun annuncio', tone: 'bg-slate-100 text-slate-500 ring-slate-200' },
  NONE: { label: 'Non trovato', tone: 'bg-slate-50 text-slate-500 ring-slate-200' },
};

const PERT_LABEL: Record<string, string> = { C02: 'cantina', C06: 'box/posto auto', C07: 'tettoia' };
const pertText = (p: { cat: string; mq: number | null }) => `${PERT_LABEL[p.cat] || p.cat}${p.mq ? ` ${p.mq} mq` : ''}`;

interface PertinencePrices {
  cat: 'C06' | 'C02';
  months: number;
  count: number;
  medianPrice: number | null;
  medianSqm: number | null;
  medianPricePerSqm: number | null;
  zones: { zone: string; quartiere: string | null; count: number; medianPrice: number | null; medianSqm: number | null; medianPricePerSqm: number | null }[];
}

const eur = (n: number | null | undefined) => (n ? `€${Math.round(n).toLocaleString('it-IT')}` : '—');
const fmtDate = (s: string) => new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const monthLabel = (m: string) => {
  const [y, mm] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mm - 1, 1)).toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

/* ------------------------------------------------------------------ */

export default function AttiPage() {
  const [status, setStatus] = useState('');
  const [month, setMonth] = useState('');
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [data, setData] = useState<{
    kinds?: { casa: number; casaPertinenze: number; pertinenze: number };
    pertinencePrices?: PertinencePrices[];
    counts?: Record<string, number>;
    months?: { month: string; count: number }[];
    batches?: { batch: string; fileName: string | null; count: number; createdAt: string }[];
    avgDiscountPct?: number | null;
    matchedWithAsking?: number;
  }>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRole(d?.user?.role ?? null))
      .catch(() => {});
    // filtro dall'indirizzo (es. dalla notifica: /atti?status=REVIEW)
    const t = setTimeout(() => {
      const s = new URLSearchParams(window.location.search).get('status');
      if (s) setStatus(s.toUpperCase());
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const canEdit = role === 'ADMIN' || role === 'AGENT';
  const reload = () => setReloadKey((k) => k + 1);

  async function rematch() {
    setBusy(true);
    const res = await fetch('/api/deeds', { method: 'PUT' });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? { text: `Ricontrollati ${d.checked} atti: ${d.auto} abbinati, ${d.review} da verificare, ${d.none} senza annuncio.`, ok: true } : { text: d.error || 'Errore', ok: false });
    reload();
  }

  async function deleteBatch(batch: string, label: string) {
    if (!window.confirm(`Eliminare tutti gli atti del caricamento “${label}”? Gli immobili abbinati perdono il segno di venduto.`)) return;
    const res = await fetch(`/api/deeds?batch=${encodeURIComponent(batch)}`, { method: 'DELETE' });
    const d = await res.json().catch(() => ({}));
    setMsg(res.ok ? { text: `Eliminati ${d.deleted} atti.`, ok: true } : { text: d.error || 'Errore', ok: false });
    reload();
  }

  const c = data.counts || {};
  const columns: Column<DeedRow>[] = [
    { key: 'deedDate', label: 'Data atto', sortable: true, render: (r) => <span className="text-xs tabular-nums text-slate-700">{fmtDate(r.deedDate)}</span> },
    {
      key: 'address',
      label: 'Immobile venduto',
      sortable: true,
      render: (r) => (
        <div className="min-w-0 max-w-[260px]">
          <p className="truncate text-sm font-bold text-[#0B192C]">{r.address || r.zone || '—'}</p>
          {r.cadastralCategory?.startsWith('C') ? (
            <span className="mt-0.5 inline-block rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
              Solo pertinenza: {(r.pertinences?.length ? r.pertinences.map(pertText) : [r.cadastralCategory]).join(' + ')}
            </span>
          ) : r.pertinences?.length ? (
            <span className="mt-0.5 inline-block rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 ring-1 ring-sky-200" title="Il prezzo dell'atto comprende anche la pertinenza: il €/mq della casa risulta più alto">
              Casa + {r.pertinences.map(pertText).join(' + ')}
            </span>
          ) : null}
          <p className="truncate text-[11px] text-slate-500">
            {[r.comune !== 'Roma' ? r.comune : null, r.zone && r.address ? r.zone : null, r.cap, r.cadastralCategory, r.rooms ? `${r.rooms} vani` : null].filter(Boolean).join(' · ') || r.comune}
          </p>
        </div>
      ),
    },
    { key: 'surfaceSqm', label: 'Mq', sortable: true, align: 'right', render: (r) => <span className="text-xs tabular-nums">{r.surfaceSqm ? Math.round(r.surfaceSqm) : '—'}</span> },
    { key: 'price', label: 'Prezzo', sortable: true, align: 'right', render: (r) => <span className="text-sm font-bold tabular-nums text-[#0B192C]">{eur(r.price)}</span> },
    { key: 'pricePerSqm', label: '€/mq', sortable: true, align: 'right', render: (r) => <span className="text-xs tabular-nums text-slate-600">{eur(r.pricePerSqm)}</span> },
    {
      key: 'matchScore',
      label: 'Annuncio abbinato',
      sortable: true,
      render: (r) => {
        const m = STATUS_META[r.matchStatus];
        const disc = r.property && r.property.price > 0 ? Math.round(((r.price - r.property.price) / r.property.price) * 100) : null;
        return (
          <div className="min-w-0 max-w-[300px]">
            <div className="flex items-center gap-1.5">
              <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ring-1 ${m.tone}`}>{m.label}</span>
              {r.matchScore != null && r.matchStatus !== 'REJECTED' && <span className="text-[10px] font-bold tabular-nums text-slate-400">{r.matchScore}/100</span>}
            </div>
            {r.property ? (
              <Link href={`/immobili/${r.property.id}`} className="mt-0.5 block truncate text-xs font-semibold text-teal-700 hover:underline">
                <PropertyTitle title={r.property.title} />
              </Link>
            ) : null}
            {r.property && (
              <p className="truncate text-[10px] text-slate-500">
                richiesto {eur(r.property.price)}
                {disc != null && <span className={`ml-1 font-bold ${disc <= 0 ? 'text-emerald-700' : 'text-orange-600'}`}>{disc > 0 ? `+${disc}` : disc}%</span>}
                {r.matchReasons.length > 0 && ` · ${r.matchReasons.slice(0, 3).join(', ')}`}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (r) =>
        canEdit ? (
          <button onClick={() => setReviewId(r.id)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50">
            {r.matchStatus === 'REVIEW' ? 'Verifica' : 'Dettagli'}
          </button>
        ) : null,
    },
  ];

  const zoneColumns: Column<ZoneRow>[] = [
    {
      key: 'name',
      label: 'Zona',
      sortable: true,
      render: (z) => (
        <div>
          <p className="text-sm font-bold text-[#0B192C]">
            {z.toponymCode && <span className="mr-1 font-mono text-[10px] text-slate-400">{z.toponymCode}</span>}
            {z.name}
          </p>
          <p className="text-[11px] text-slate-500">{z.municipio || '—'}</p>
        </div>
      ),
    },
    { key: 'deeds', label: 'Atti', sortable: true, align: 'right', render: (z) => <span className="tabular-nums">{z.deeds}</span> },
    { key: 'soldSqm', label: 'Venduto €/mq', sortable: true, align: 'right', render: (z) => <span className="font-bold tabular-nums text-[#0B192C]">{eur(z.soldSqm)}</span> },
    { key: 'askingSqm', label: 'Richiesto €/mq', sortable: true, align: 'right', render: (z) => <span className="tabular-nums text-slate-600">{eur(z.askingSqm)}</span> },
    {
      key: 'gapPct',
      label: 'Scarto',
      sortable: true,
      align: 'right',
      render: (z) =>
        z.gapPct == null ? (
          <span className="text-slate-400">—</span>
        ) : (
          <span className={`font-bold tabular-nums ${z.gapPct <= 0 ? 'text-emerald-700' : 'text-orange-600'}`}>
            {z.gapPct > 0 ? '+' : ''}
            {z.gapPct}%
          </span>
        ),
    },
  ];

  const tiles: [string, string][] = [
    ['Atti caricati', String(c.total ?? 0)],
    ['Abbinati a un annuncio', String((c.AUTO ?? 0) + (c.CONFIRMED ?? 0))],
    ['Da verificare', String(c.REVIEW ?? 0)],
    ['Prezzo finale vs richiesto', data.avgDiscountPct != null ? `${data.avgDiscountPct > 0 ? '+' : ''}${data.avgDiscountPct}%` : '—'],
  ];

  return (
    <AppShell title="Atti di vendita" subtitle="Compravendite reali e abbinamento agli annunci">
      <div className="space-y-6">
        <PageHero
          eyebrow="Mercato"
          title="Atti di vendita"
          subtitle="Carica ogni mese gli atti di compravendita (escono con 2–3 mesi di ritardo): l’app li abbina agli annunci con regole su via, civico, superficie, prezzo e date, e mostra quanto si vende davvero in ogni zona."
          actions={
            canEdit ? (
              <>
                <button className={heroGhostBtn} disabled={busy} onClick={rematch}>
                  <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> Ricalcola abbinamenti
                </button>
                <button className={heroPrimaryBtn} onClick={() => setUploadOpen(true)}>
                  <Upload className="h-4 w-4" /> Carica atti
                </button>
              </>
            ) : null
          }
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tiles.map(([label, v]) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
                <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{v}</p>
              </div>
            ))}
          </div>
        </PageHero>

        {msg && (
          <div className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${msg.ok ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
            <span>{msg.text}</span>
            <button onClick={() => setMsg(null)} className="font-bold">
              ✕
            </button>
          </div>
        )}

        <Panel title="Atti" icon={FileSpreadsheet}>
          <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 text-xs font-bold">
              {(
                [
                  ['', 'Tutti', c.total],
                  ['REVIEW', 'Da verificare', c.REVIEW],
                  ['MATCHED', 'Abbinati', (c.AUTO ?? 0) + (c.CONFIRMED ?? 0)],
                  ['NONE', 'Non trovati', c.NONE],
                  ['REJECTED', 'Nessun annuncio', c.REJECTED],
                ] as [string, string, number | undefined][]
              ).map(([v, label, n]) => (
                <button key={v || 'all'} onClick={() => setStatus(v)} className={`rounded-lg px-3 py-1.5 ${status === v ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}>
                  {label} <span className="tabular-nums text-slate-400">{n ?? 0}</span>
                </button>
              ))}
            </div>
            <select className={`${inputCls} lg:w-56`} value={tipo} onChange={(e) => setTipo(e.target.value)} title="Case (categoria A) o pertinenze (C02 cantine, C06 box e posti auto)">
              <option value="">Tutti i tipi</option>
              <option value="CASE">Case (categoria A)</option>
              <option value="SOLO_CASA">Solo casa ({data.kinds?.casa ?? 0})</option>
              <option value="CASA_PERTINENZE">Casa con box o cantina ({data.kinds?.casaPertinenze ?? 0})</option>
              <option value="PERTINENZE">Solo box e cantine ({data.kinds?.pertinenze ?? 0})</option>
              <option value="BOX">Solo box/posti auto (C06)</option>
              <option value="CANTINE">Solo cantine (C02)</option>
            </select>
            <select className={`${inputCls} lg:w-48`} value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">Tutti i mesi</option>
              {(data.months || []).map((m) => (
                <option key={m.month} value={m.month}>
                  {monthLabel(m.month)} ({m.count})
                </option>
              ))}
            </select>
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className={`${inputCls} pl-9`} placeholder="Cerca via, zona o CAP" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <DataTable<DeedRow>
            endpoint="/api/deeds"
            params={{ status: status || undefined, month: month || undefined, tipo: tipo || undefined, q: q.trim() || undefined }}
            columns={columns}
            rowKey={(r) => r.id}
            defaultSort={{ key: 'deedDate', dir: 'desc' }}
            emptyText={c.total ? 'Nessun atto con questi filtri' : 'Nessun atto caricato: usa “Carica atti”'}
            reloadKey={reloadKey}
            onData={(d) => setData(d as typeof data)}
          />
        </Panel>

        <Panel title="Venduto e richiesto per zona (ultimi 12 mesi)" icon={MapPinned}>
          <DataTable<ZoneRow>
            endpoint="/api/deeds/zones"
            columns={zoneColumns}
            rowKey={(z) => z.id}
            defaultSort={{ key: 'deeds', dir: 'desc' }}
            emptyText="Servono atti con zona o CAP riconosciuti"
            reloadKey={reloadKey}
          />
          <p className="mt-3 flex items-start gap-1.5 text-[11px] text-slate-500">
            <Info className="mt-0.5 h-3 w-3 shrink-0" />
            Venduto: media €/mq degli atti di sola casa (senza box o cantina nello stesso prezzo). Richiesto: media €/mq degli annunci in vendita attivi nella stessa zona. Lo scarto indica quanto si tratta sul prezzo.
          </p>
        </Panel>

        {data.pertinencePrices && <PertinencePanel data={data.pertinencePrices} onShow={(t) => setTipo(t)} />}

        {(data.batches?.length || 0) > 0 && (
          <Panel title="Caricamenti" icon={Upload}>
            <div className="divide-y divide-slate-100">
              {data.batches!.map((b) => (
                <div key={b.batch} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#0B192C]">{b.fileName || b.batch}</p>
                    <p className="text-[11px] text-slate-500">
                      {b.count} atti · {new Date(b.createdAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}
                    </p>
                  </div>
                  {role === 'ADMIN' && (
                    <button onClick={() => deleteBatch(b.batch, b.fileName || b.batch)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Elimina caricamento">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>

      {uploadOpen && (
        <UploadModal
          onClose={() => setUploadOpen(false)}
          onDone={(text) => {
            setUploadOpen(false);
            setMsg({ text, ok: true });
            reload();
          }}
        />
      )}
      {reviewId && (
        <ReviewModal
          id={reviewId}
          onClose={() => setReviewId(null)}
          onDone={(text) => {
            setReviewId(null);
            setMsg({ text, ok: true });
            reload();
          }}
        />
      )}
    </AppShell>
  );
}

/** Prezzi reali di box/posti auto e cantine: atti di una sola pertinenza venduta senza casa. */
function PertinencePanel({ data, onShow }: { data: PertinencePrices[]; onShow: (tipo: string) => void }) {
  const box = data.find((d) => d.cat === 'C06');
  return (
    <Panel title="Box, posti auto e cantine: quanto costano davvero" icon={Car}>
      <div className="grid gap-3 sm:grid-cols-2">
        {data.map((d) => (
          <div key={d.cat} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-extrabold text-[#0B192C]">{d.cat === 'C06' ? 'Box e posti auto (C06)' : 'Cantine e magazzini (C02)'}</p>
              <button onClick={() => onShow(d.cat === 'C06' ? 'BOX' : 'CANTINE')} className="text-[11px] font-bold text-teal-700 hover:underline">
                vedi gli atti
              </button>
            </div>
            {d.count ? (
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                {(
                  [
                    ['Prezzo mediano', eur(d.medianPrice)],
                    ['Superficie', d.medianSqm ? `${d.medianSqm} mq` : '—'],
                    ['€/mq', eur(d.medianPricePerSqm)],
                  ] as [string, string][]
                ).map(([l, v]) => (
                  <div key={l} className="rounded-xl bg-white px-2 py-2 ring-1 ring-slate-200">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{l}</p>
                    <p className="text-base font-extrabold tabular-nums text-[#0B192C]">{v}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">Nessun atto di sola {d.cat === 'C06' ? 'box' : 'cantina'} negli ultimi {d.months} mesi.</p>
            )}
            <p className="mt-2 text-[11px] text-slate-500">{d.count} atti venduti da soli, ultimi {d.months} mesi</p>
          </div>
        ))}
      </div>
      {box && box.zones.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <p className="mb-1.5 text-xs font-bold text-slate-700">Box e posti auto per zona OMI (zone con almeno 3 atti)</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wide text-slate-400">
                <th className="py-1.5 pr-2">Zona</th>
                <th className="py-1.5 pr-2 text-right">Atti</th>
                <th className="py-1.5 pr-2 text-right">Prezzo mediano</th>
                <th className="py-1.5 pr-2 text-right">Mq</th>
                <th className="py-1.5 text-right">€/mq</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {box.zones.slice(0, 20).map((z) => (
                <tr key={z.zone}>
                  <td className="py-1.5 pr-2">
                    <span className="mr-1 font-mono text-[10px] text-slate-400">{z.zone}</span>
                    <span className="font-semibold text-[#0B192C]">{z.quartiere || ''}</span>
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{z.count}</td>
                  <td className="py-1.5 pr-2 text-right font-bold tabular-nums text-[#0B192C]">{eur(z.medianPrice)}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{z.medianSqm ?? '—'}</td>
                  <td className="py-1.5 text-right tabular-nums text-slate-600">{eur(z.medianPricePerSqm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 flex items-start gap-1.5 text-[11px] text-slate-500">
        <Info className="mt-0.5 h-3 w-3 shrink-0" />
        Solo gli atti in cui la pertinenza è stata venduta da sola: quando è venduta con la casa il prezzo è unico e non si può separare. Questi atti non entrano nella liquidità né nei prezzi delle case.
      </p>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Caricamento                                                          */
/* ------------------------------------------------------------------ */

const CHUNK = 250;
const TEMPLATE_CSV =
  'Data atto;Indirizzo;Civico;Comune;CAP;Zona;Superficie mq;Vani;Categoria catastale;Piano;Prezzo;Note\n' +
  '15/09/2026;Via Tuscolana;850;Roma;00174;Don Bosco;92;4;A/2;3;285000;\n';

function UploadModal({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(null);
    try {
      const s = await parseSheet(f);
      if (!s.rows.length) throw new Error('Nessuna riga trovata nel file');
      setSheet(s);
      setMapping(guessMapping(s.headers));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'File non leggibile');
    }
  }

  // dati copiati dalla consultazione dei valori dichiarati (Agenzia delle Entrate) o da qualsiasi tabella
  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [pasted, setPasted] = useState('');
  const [zoneDefault, setZoneDefault] = useState('');
  const [zones, setZones] = useState<string[]>([]);
  useEffect(() => {
    fetch('/api/locations')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) =>
        setZones(
          ((d?.locations || []) as { name: string; type: string }[])
            .filter((l) => l.type === 'QUARTIERE')
            .map((l) => l.name)
            .sort((a, b) => a.localeCompare(b, 'it'))
        )
      )
      .catch(() => {});
  }, []);

  function onPaste() {
    setError(null);
    const lines = pasted.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return setError('Incolla almeno l’intestazione e una riga di dati.');
    const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
    const split = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    const headers = split(lines[0]);
    const s: ParsedSheet = { fileName: 'Consultazione valori dichiarati (incollato)', headers, rows: lines.slice(1).map(split) };
    setSheet(s);
    setMapping(guessMapping(headers));
  }

  const missing = FIELDS.filter((f) => f.required && !(mapping[f.key] >= 0));
  const hasPlace = mapping.address >= 0 || mapping.zone >= 0 || mapping.cap >= 0 || Boolean(zoneDefault);

  function rowsFor(slice: string[][]) {
    return slice.map((r) => {
      const o: Record<string, string | undefined> = Object.fromEntries(FIELDS.filter((f) => mapping[f.key] >= 0).map((f) => [f.key, r[mapping[f.key]] || undefined]));
      // zona scelta per tutto l'elenco (la consultazione AdE è per area, senza indirizzo)
      if (zoneDefault && !o.zone) o.zone = zoneDefault;
      return o;
    });
  }

  async function start() {
    if (!sheet) return;
    setRunning(true);
    setError(null);
    const batch = `${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}`;
    const tot = { created: 0, duplicates: 0, skipped: 0, auto: 0, review: 0 };
    try {
      for (let i = 0; i < sheet.rows.length; i += CHUNK) {
        setProgress(`${Math.min(i + CHUNK, sheet.rows.length)} / ${sheet.rows.length} righe`);
        let attempt = 0;
        for (;;) {
          const res = await fetch('/api/deeds/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ batch, fileName: sheet.fileName, rows: rowsFor(sheet.rows.slice(i, i + CHUNK)) }),
          });
          const d = await res.json().catch(() => ({}));
          if (res.ok) {
            tot.created += d.created || 0;
            tot.duplicates += d.duplicates || 0;
            tot.auto += d.auto || 0;
            tot.review += d.review || 0;
            tot.skipped += Object.values((d.skipped as Record<string, number>) || {}).reduce((a, b) => a + b, 0);
            break;
          }
          if (++attempt >= 3 || res.status < 500) throw new Error(d.error || `Errore ${res.status}`);
          await new Promise((r) => setTimeout(r, 2000 * attempt));
        }
      }
      await fetch('/api/deeds/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ finalize: true, batch, fileName: sheet.fileName, totals: tot }),
      });
      onDone(
        `${sheet.fileName}: ${tot.created} atti nuovi, ${tot.auto} abbinati a un annuncio, ${tot.review} da verificare` +
          (tot.duplicates ? `, ${tot.duplicates} già presenti` : '') +
          (tot.skipped ? `, ${tot.skipped} righe scartate (data o prezzo mancanti)` : '') +
          '.'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Caricamento interrotto');
      setRunning(false);
    }
  }

  return (
    <Modal
      title="Carica atti di vendita"
      subtitle={sheet ? `${sheet.fileName} · ${sheet.rows.length} righe` : 'File Excel (.xlsx, .xls) o CSV'}
      onClose={running ? () => {} : onClose}
      footer={
        <>
          <button className={secondaryBtn} disabled={running} onClick={onClose}>
            Annulla
          </button>
          <button className={primaryBtn} disabled={!sheet || missing.length > 0 || running} onClick={start}>
            {running ? progress || 'Caricamento…' : 'Carica e abbina'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
        {!sheet && (
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            {(
              [
                ['file', 'File Excel / CSV'],
                ['paste', 'Copia dalla consultazione AdE'],
              ] as const
            ).map(([v, l]) => (
              <button key={v} onClick={() => setMode(v)} className={`rounded-lg px-3 py-1.5 ${mode === v ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}>
                {l}
              </button>
            ))}
          </div>
        )}
        {!sheet && mode === 'paste' ? (
          <div className="space-y-2">
            <p className="text-xs text-slate-600">
              Dalla <b>consultazione dei valori immobiliari dichiarati</b> dell’Agenzia delle Entrate seleziona la tabella delle compravendite (con l’intestazione),
              copiala e incollala qui. Vanno bene anche righe copiate da Excel o Google Sheets.
            </p>
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={7}
              placeholder={'Data\tCorrispettivo\tTipologia\tConsistenza\n03/2026\t€ 285.000\tA/2\t92 mq'}
              className={`${inputCls} font-mono text-xs`}
            />
            <button className={primaryBtn} onClick={onPaste} disabled={!pasted.trim()}>
              Leggi i dati incollati
            </button>
          </div>
        ) : null}
        {sheet && (
          <label className="block">
            <span className="mb-0.5 block text-[11px] font-bold text-slate-600">Zona a cui si riferiscono gli atti (se il file non ha zona, indirizzo o CAP)</span>
            <select className={`${inputCls} py-2 text-xs`} value={zoneDefault} onChange={(e) => setZoneDefault(e.target.value)}>
              <option value="">— nessuna —</option>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>
        )}
        {!sheet && mode === 'file' ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 px-4 py-10 text-center hover:border-teal-400 hover:bg-teal-50/40">
            <Upload className="h-6 w-6 text-teal-600" />
            <span className="text-sm font-bold text-[#0B192C]">Scegli il file degli atti</span>
            <span className="text-xs text-slate-500">Servono almeno data dell’atto e prezzo; via, civico, CAP o zona e superficie migliorano l’abbinamento.</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        ) : null}
        {!sheet ? (
          <a
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE_CSV)}`}
            download="modello-atti-vendita.csv"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-700 hover:underline"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Scarica il modello CSV con le colonne consigliate
          </a>
        ) : (
          <>
            <p className="text-xs text-slate-600">Controlla a quale colonna del file corrisponde ogni campo (proposta automatica dalle intestazioni).</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <label key={f.key} className="block">
                  <span className="mb-0.5 block text-[11px] font-bold text-slate-600">
                    {f.label}
                    {f.required && <span className="text-rose-500"> *</span>}
                  </span>
                  <select
                    className={`${inputCls} py-2 text-xs ${f.required && !(mapping[f.key] >= 0) ? 'border-rose-300' : ''}`}
                    value={mapping[f.key] ?? -1}
                    onChange={(e) => setMapping({ ...mapping, [f.key]: Number(e.target.value) })}
                  >
                    <option value={-1}>— non presente —</option>
                    {sheet.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Colonna ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {!hasPlace && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Senza indirizzo, zona o CAP gli atti vengono salvati ma non si possono abbinare agli annunci.</p>}
            <div className="overflow-x-auto rounded-xl border border-slate-100">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    {FIELDS.filter((f) => mapping[f.key] >= 0).map((f) => (
                      <th key={f.key} className="whitespace-nowrap px-2 py-1.5 font-bold">
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {sheet.rows.slice(0, 4).map((r, i) => (
                    <tr key={i}>
                      {FIELDS.filter((f) => mapping[f.key] >= 0).map((f) => (
                        <td key={f.key} className="whitespace-nowrap px-2 py-1.5 text-slate-700">
                          {r[mapping[f.key]]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Verifica dell'abbinamento                                            */
/* ------------------------------------------------------------------ */

interface ReviewData {
  deed: DeedRow & { civic: string | null; floor: string | null; notes: string | null; propertyId: string | null };
  candidates: {
    propertyId: string;
    score: number;
    reasons: string[];
    property?: { id: string; title: string; price: number; surfaceSqm: number; rooms: number | null; address: string | null; quartiere: string | null; status: string; images: string[]; publishedAt: string };
  }[];
}

function ReviewModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/deeds/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && setData(d))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function act(body: Record<string, string>, text: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/deeds/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || 'Operazione non riuscita');
    onDone(text);
  }

  async function remove() {
    if (!window.confirm('Eliminare questo atto?')) return;
    const res = await fetch(`/api/deeds/${id}`, { method: 'DELETE' });
    if (res.ok) onDone('Atto eliminato.');
  }

  const d = data?.deed;
  return (
    <Modal
      title="Abbinamento dell’atto"
      subtitle={d ? `${fmtDate(d.deedDate)} · ${d.address || d.zone || d.comune}` : 'Caricamento…'}
      onClose={onClose}
      footer={
        <>
          <button className="mr-auto rounded-xl px-3 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50" onClick={remove}>
            Elimina atto
          </button>
          {d?.propertyId && d.matchStatus !== 'CONFIRMED' && (
            <button className={`${primaryBtn} inline-flex items-center gap-1.5`} disabled={busy} onClick={() => act({ action: 'confirm' }, 'Abbinamento confermato: l’immobile risulta venduto.')}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Conferma abbinamento
            </button>
          )}
          {d && d.matchStatus !== 'REJECTED' && (
            <button className={`${secondaryBtn} inline-flex items-center gap-1.5`} disabled={busy} onClick={() => act({ action: 'reject' }, 'Segnato: nessun annuncio corrisponde a questo atto.')}>
              <XCircle className="h-3.5 w-3.5" /> Nessun annuncio corrisponde
            </button>
          )}
        </>
      }
    >
      {!data || !d ? (
        <p className="text-sm text-slate-500">Caricamento…</p>
      ) : (
        <div className="space-y-4">
          {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-3 text-xs sm:grid-cols-3">
            {(
              [
                ['Prezzo', eur(d.price)],
                ['Superficie', d.surfaceSqm ? `${Math.round(d.surfaceSqm)} mq` : '—'],
                ['€/mq', eur(d.pricePerSqm)],
                ['Zona / CAP', [d.zone, d.cap].filter(Boolean).join(' · ') || '—'],
                ['Vani', d.rooms ?? '—'],
                ['Categoria', d.cadastralCategory || '—'],
              ] as [string, string | number][]
            ).map(([k, v]) => (
              <div key={k}>
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{k}</p>
                <p className="font-bold text-[#0B192C]">{v}</p>
              </div>
            ))}
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Scale className="h-3.5 w-3.5" /> Annunci candidati
            </p>
            {data.candidates.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
                Nessun annuncio compatibile (via, zona, superficie e prezzo). Può essere un immobile mai pubblicato online o su un portale che non leggiamo.
              </p>
            ) : (
              <div className="space-y-2">
                {data.candidates.map((cand) => {
                  const p = cand.property;
                  const current = d.propertyId === cand.propertyId;
                  const disc = p && p.price > 0 ? Math.round(((d.price - p.price) / p.price) * 100) : null;
                  return (
                    <div key={cand.propertyId} className={`flex items-start gap-3 rounded-xl border p-3 ${current ? 'border-teal-500 bg-teal-50/50' : 'border-slate-200'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p?.images?.[0] ? <img src={p.images[0]} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" /> : <div className="h-14 w-20 shrink-0 rounded-lg bg-slate-100" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${cand.score >= 75 ? 'bg-teal-600 text-white' : cand.score >= 50 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                            {cand.score}/100
                          </span>
                          {current && <span className="text-[10px] font-bold text-teal-700">abbinato ora</span>}
                          {p?.status === 'REMOVED' && <span className="text-[10px] font-bold text-violet-600">ritirato</span>}
                        </div>
                        {p ? (
                          <Link href={`/immobili/${p.id}`} target="_blank" className="mt-0.5 block truncate text-sm font-bold text-[#0B192C] hover:text-teal-700">
                            <PropertyTitle title={p.title} />
                          </Link>
                        ) : null}
                        {p && (
                          <p className="truncate text-[11px] text-slate-500">
                            {eur(p.price)} {disc != null && <b className={disc <= 0 ? 'text-emerald-700' : 'text-orange-600'}>({disc > 0 ? '+' : ''}{disc}%)</b>} · {p.surfaceSqm} mq
                            {p.rooms ? ` · ${p.rooms} locali` : ''} · {p.address || p.quartiere || ''}
                          </p>
                        )}
                        <p className="truncate text-[11px] text-teal-800">{cand.reasons.join(' · ')}</p>
                      </div>
                      {!current || d.matchStatus !== 'CONFIRMED' ? (
                        <button
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-white"
                          disabled={busy}
                          onClick={() => act({ action: 'choose', propertyId: cand.propertyId }, 'Abbinamento confermato: l’immobile risulta venduto.')}
                        >
                          <Link2 className="h-3 w-3" /> È questo
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Punteggio: via +35, civico +15, zona/CAP +10, superficie fino a +20, vani +5, prezzo dell’atto tra −20% e +2% del richiesto +20, annuncio ritirato vicino alla data
            dell’atto +10. Da 75 l’abbinamento è automatico, tra 50 e 74 va verificato.
          </p>
        </div>
      )}
    </Modal>
  );
}
