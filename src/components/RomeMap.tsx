'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapProperty {
  id: string;
  title: string;
  price: number;
  pricePerSqm: number;
  surfaceSqm: number;
  quartiere: string | null;
  latitude: number | null;
  longitude: number | null;
  isDemoData: boolean;
  aiAnalyses: Array<{ opportunityScore: number }>;
}

export default function RomeMap({ properties }: { properties: MapProperty[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current).setView([41.9028, 12.4964], 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapRef.current);
    }

    const map = mapRef.current;

    // Clear existing circleMarkers
    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker) {
        map.removeLayer(layer);
      }
    });

    properties.forEach((p) => {
      if (!p.latitude || !p.longitude) return;
      const score = p.aiAnalyses[0]?.opportunityScore ?? 0;
      const color = score >= 75 ? '#0D9488' : score >= 60 ? '#0284C7' : '#0B192C';

      const marker = L.circleMarker([p.latitude, p.longitude], {
        radius: 10,
        fillColor: color,
        color: '#ffffff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      }).addTo(map);

      marker.bindPopup(`
        <div style="min-width:200px;font-family:sans-serif">
          <div style="font-size:11px;color:#0D9488;font-weight:700;margin-bottom:2px">
            ${p.quartiere || 'Roma'} • Score ${score}/100 ${p.isDemoData ? '(DEMO)' : ''}
          </div>
          <div style="font-size:13px;font-weight:700;color:#0B192C;margin-bottom:4px">
            ${p.title}
          </div>
          <div style="font-size:12px;color:#334155;margin-bottom:6px">
            <strong>€${p.price.toLocaleString('it-IT')}</strong> • ${p.surfaceSqm} mq (€${p.pricePerSqm.toLocaleString('it-IT')}/mq)
          </div>
          <a href="/immobili/${p.id}" style="display:inline-block;background:#0B192C;color:#fff;padding:4px 10px;border-radius:6px;font-size:11px;text-decoration:none;font-weight:600">
            Apri scheda immobile →
          </a>
        </div>
      `);
    });
  }, [properties]);

  return (
    <div
      ref={containerRef}
      className="h-[580px] w-full rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
    />
  );
}
