'use client';

import dynamic from 'next/dynamic';
import AppShell from '@/components/AppShell';
import { usePropertySearch } from '@/components/PropertySearchLayout';
import type { MapPoint } from '@/components/MapExplorer';

// Leaflet usa window: la mappa si carica solo nel browser
const MapExplorer = dynamic(() => import('@/components/MapExplorer'), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 grid place-items-center bg-[#050b16]">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-teal-400/30 border-t-teal-300" />
    </div>
  ),
});

export default function MappaPage() {
  // campi ridotti per la mappa: fino a 3000 immobili con posizione, i migliori per score
  const search = usePropertySearch<MapPoint>({ initial: { sortBy: 'score_desc' }, extraQuery: 'fields=map&limit=3000' });
  return (
    <AppShell title="Mappa immobili" subtitle="Sul civico o sulla via scritti nell’annuncio quando ci sono, altrimenti al centro della zona" fullBleed>
      <MapExplorer search={search} />
    </AppShell>
  );
}
