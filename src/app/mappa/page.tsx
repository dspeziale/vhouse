'use client';

import dynamic from 'next/dynamic';
import AppShell from '@/components/AppShell';
import PropertySearchLayout, { usePropertySearch } from '@/components/PropertySearchLayout';
import { activeChips } from '@/components/PropertyFilters';
import { MAP_COLORS } from '@/lib/map-colors';
import type { MapProperty } from '@/components/RomeMap';

const MAP_HEIGHT = 'h-[calc(100vh-15rem)] min-h-[520px]';

const RomeMap = dynamic(() => import('@/components/RomeMap'), {
  ssr: false,
  loading: () => <div className={`w-full animate-pulse rounded-2xl bg-slate-200 ${MAP_HEIGHT}`} />,
});

function Legend({ color, ring, label, count }: { color: string; ring?: string; label: string; count: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-xs">
      <span className="inline-block h-3 w-3 rounded-full" style={{ background: color, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }} />
      {label}
      <span className="tabular-nums text-slate-400">{count}</span>
    </span>
  );
}

export default function MappaPage() {
  const search = usePropertySearch<MapProperty>({ extraQuery: 'limit=1000' });
  const scoreOf = (p: MapProperty) => p.latestScore ?? p.aiAnalyses[0]?.opportunityScore ?? 0;
  const onMap = search.items.filter((p) => p.latitude && p.longitude);
  const top = onMap.filter((p) => scoreOf(p) >= 75).length;
  const good = onMap.filter((p) => scoreOf(p) >= 60 && scoreOf(p) < 75).length;
  const auctions = onMap.filter((p) => p.title.startsWith('[ASTA]')).length;
  // con filtri attivi (o una vista diversa da "Tutti") la mappa si centra sui risultati
  const fit = activeChips(search.filters).length > 0 || search.filters.view !== 'all';

  return (
    <AppShell title="Mappa immobili" subtitle="Roma e provincia · posizione approssimata per zona, indirizzi esatti non pubblici">
      <PropertySearchLayout search={search} resultLabel="immobili sulla mappa" showSort={false} shownCount={onMap.length}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Legend color={MAP_COLORS.top} label="Score 75+" count={top} />
            <Legend color={MAP_COLORS.good} label="Score 60–74" count={good} />
            <Legend color={MAP_COLORS.other} label="Altri" count={onMap.length - top - good} />
            <Legend color="#ffffff" ring={MAP_COLORS.auction} label="Bordo arancione = asta" count={auctions} />
          </div>
          <RomeMap properties={onMap} fitToResults={fit} className={MAP_HEIGHT} />
        </div>
      </PropertySearchLayout>
    </AppShell>
  );
}
