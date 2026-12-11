'use client';

import { useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import DataTable, { type Column } from '@/components/DataTable';
import ZonePicker from '@/components/ZonePicker';
import { PageHero, Panel, heroGhostBtn, inputCls } from '@/components/crm/ui';
import { ArrowLeft, Info, MapPinOff, Search } from 'lucide-react';
import PropertyTitle from '@/components/PropertyTitle';

interface Row {
  id: string;
  title: string;
  address: string | null;
  price: number;
  surfaceSqm: number;
  contractType: string;
  advertiserType: string;
  street: string | null;
  sameStreet: number;
}

const eur = (n: number) => `€${n.toLocaleString('it-IT')}`;
const streetTitle = (s: string | null) => (s ? `Via ${s.replace(/\b\w/g, (c) => c.toUpperCase())}` : null);

/** Immobili di Roma a cui il sistema non è riuscito a dare un quartiere: si assegnano a mano, anche per via intera. */
export default function DaAssegnarePage() {
  const [q, setQ] = useState('');
  const [withStreet, setWithStreet] = useState(true);
  const [counts, setCounts] = useState<{ total?: number; withStreet?: number; streets?: number }>({});
  const [names, setNames] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  const columns: Column<Row>[] = [
    {
      key: 'title',
      label: 'Immobile',
      sortable: true,
      render: (r) => (
        <div className="min-w-0 max-w-[340px]">
          <Link href={`/immobili/${r.id}`} target="_blank" className="block truncate text-sm font-bold text-[#0B192C] hover:text-teal-700">
            <PropertyTitle title={r.title} />
          </Link>
          <p className="truncate text-[11px] text-slate-500">
            {r.contractType === 'AFFITTO' ? 'Locazione' : 'Vendita'}
            {r.advertiserType === 'PRIVATO' ? ' · privato' : ''} · {eur(r.price)} · {r.surfaceSqm} mq
          </p>
        </div>
      ),
    },
    {
      key: 'street',
      label: 'Via letta dall’annuncio',
      sortable: true,
      render: (r) => (r.street ? <span className="text-xs font-semibold text-slate-700">{streetTitle(r.street)}</span> : <span className="text-xs text-slate-400">non indicata</span>),
    },
    { key: 'sameStreet', label: 'Stessa via', sortable: true, align: 'right', render: (r) => <span className="text-xs tabular-nums text-slate-600">{r.sameStreet || '—'}</span> },
    {
      key: 'assign',
      label: 'Quartiere',
      render: (r) => (
        <ZonePicker
          propertyId={r.id}
          sameStreet={r.sameStreet}
          streetLabel={streetTitle(r.street)}
          names={names}
          compact
          onSaved={(quartiere, others) => {
            setMsg(`Quartiere “${quartiere}” assegnato${others ? ` a questo immobile e ad altri ${others} sulla stessa via` : ''}. La via è ricordata per i prossimi annunci.`);
            setReloadKey((k) => k + 1);
          }}
        />
      ),
    },
  ];

  return (
    <AppShell title="Quartieri da assegnare" subtitle="Immobili di Roma senza quartiere">
      <div className="space-y-6">
        <PageHero
          eyebrow="Immobili"
          title="Quartieri da assegnare"
          subtitle="Il sistema prova da solo: prima il nome della zona nell’annuncio, poi la via. Questi sono gli immobili rimasti senza quartiere: assegnalo tu, una volta per via."
          actions={
            <Link href="/ricerca" className={heroGhostBtn}>
              <ArrowLeft className="h-4 w-4" /> Ricerca immobili
            </Link>
          }
        >
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['Da assegnare', counts.total],
                ['Con la via', counts.withStreet],
                ['Vie diverse', counts.streets],
              ] as [string, number | undefined][]
            ).map(([label, n]) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
                <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white">{(n ?? 0).toLocaleString('it-IT')}</p>
              </div>
            ))}
          </div>
        </PageHero>

        {msg && (
          <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{msg}</span>
            <button onClick={() => setMsg(null)} className="font-bold">
              ✕
            </button>
          </div>
        )}

        <Panel title="Immobili senza quartiere" icon={MapPinOff}>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className={`${inputCls} pl-9`} placeholder="Cerca titolo o via" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <input type="checkbox" className="accent-teal-600" checked={withStreet} onChange={(e) => setWithStreet(e.target.checked)} />
              Solo con la via (si assegnano per via intera)
            </label>
          </div>
          <DataTable<Row>
            endpoint="/api/properties/unassigned"
            params={{ q: q.trim() || undefined, withStreet: withStreet ? '1' : undefined }}
            columns={columns}
            rowKey={(r) => r.id}
            defaultSort={{ key: 'sameStreet', dir: 'desc' }}
            emptyText="Nessun immobile da assegnare"
            reloadKey={reloadKey}
            onData={(d) => {
              setCounts((d.counts as typeof counts) || {});
              if (Array.isArray(d.zoneNames)) setNames(d.zoneNames as string[]);
            }}
          />
          <p className="mt-3 flex items-start gap-1.5 text-[11px] text-slate-500">
            <Info className="mt-0.5 h-3 w-3 shrink-0" />
            In cima trovi le vie con più immobili: assegnando il quartiere a uno, con la casella spuntata lo ricevono tutti quelli della stessa via. Il quartiere si può
            sempre cambiare dalla scheda dell’immobile.
          </p>
        </Panel>
      </div>
    </AppShell>
  );
}
