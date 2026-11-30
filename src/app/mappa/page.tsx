'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import AppShell from '@/components/AppShell';
import type { MapProperty } from '@/components/RomeMap';

const RomeMap = dynamic(() => import('@/components/RomeMap'), {
  ssr: false,
  loading: () => (
    <div className="h-[580px] w-full rounded-2xl bg-slate-200 animate-pulse" />
  ),
});

export default function MappaPage() {
  const [properties, setProperties] = useState<MapProperty[]>([]);
  const [maxPrice, setMaxPrice] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [onlyOpps, setOnlyOpps] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set('limit', '1000');
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (propertyType) params.set('propertyType', propertyType);
    if (onlyOpps) params.set('onlyAiOpportunities', 'true');

    fetch(`/api/properties?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setProperties(d.properties || []))
      .catch(() => {});
  }, [maxPrice, propertyType, onlyOpps]);

  return (
    <AppShell
      title="Mappa Immobiliare — Roma e Provincia"
      subtitle="Visualizzazione geografica (OpenStreetMap / Leaflet) nel rispetto della riservatezza degli indirizzi"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={propertyType}
              onChange={(e) => setPropertyType(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              <option value="">Tutte le tipologie</option>
              <option value="APPARTAMENTO">Appartamento</option>
              <option value="ATTICO">Attico</option>
              <option value="VILLA">Villa</option>
              <option value="VILLINO">Villino</option>
              <option value="LOFT">Loft</option>
              <option value="UFFICIO">Ufficio</option>
              <option value="NEGOZIO">Negozio</option>
              <option value="STABILE">Stabile</option>
              <option value="TERRENO">Terreno</option>
              <option value="ALTRO">Altro</option>
            </select>

            <input
              type="number"
              placeholder="Prezzo max €"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs w-36"
            />

            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={onlyOpps}
                onChange={(e) => setOnlyOpps(e.target.checked)}
              />
              Solo Opportunity Score ≥ 75
            </label>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-teal-600 inline-block" /> Score ≥ 75
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-sky-600 inline-block" /> Score 60–74
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-[#0B192C] inline-block" /> Altri ({properties.length})
            </span>
          </div>
        </div>

        <RomeMap properties={properties} />
      </div>
    </AppShell>
  );
}
