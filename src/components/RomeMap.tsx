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
  comune?: string;
  latitude: number | null;
  longitude: number | null;
  isDemoData: boolean;
  latestScore?: number | null;
  aiAnalyses: Array<{ opportunityScore: number }>;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

import { MAP_COLORS } from '@/lib/map-colors';

export default function RomeMap({
  properties,
  fitToResults = false,
  maxZoom = 15,
  className = 'h-[580px]',
}: {
  properties: MapProperty[];
  /** centra e zooma sugli immobili mostrati (utile quando ci sono filtri attivi) */
  fitToResults?: boolean;
  /** zoom massimo quando si centra sui risultati */
  maxZoom?: number;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current).setView([41.9028, 12.4964], 11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapRef.current);
    }

    const map = mapRef.current;

    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker) map.removeLayer(layer);
    });

    const points: L.LatLngTuple[] = [];
    // i migliori per ultimi, così restano sopra gli altri
    const sorted = [...properties].sort(
      (a, b) => (a.latestScore ?? a.aiAnalyses[0]?.opportunityScore ?? 0) - (b.latestScore ?? b.aiAnalyses[0]?.opportunityScore ?? 0)
    );
    sorted.forEach((p) => {
      if (!p.latitude || !p.longitude) return;
      const score = p.latestScore ?? p.aiAnalyses[0]?.opportunityScore ?? 0;
      const isAuction = p.title.startsWith('[ASTA]');
      const color = score >= 75 ? MAP_COLORS.top : score >= 60 ? MAP_COLORS.good : MAP_COLORS.other;
      points.push([p.latitude, p.longitude]);

      const marker = L.circleMarker([p.latitude, p.longitude], {
        radius: score >= 75 ? 10 : 8,
        fillColor: color,
        color: isAuction ? MAP_COLORS.auction : '#ffffff',
        weight: isAuction ? 3 : 2,
        opacity: 1,
        fillOpacity: 0.9,
      }).addTo(map);

      const title = escapeHtml(p.title.replace(/^\[(PRE)?ASTA\]\s*/, ''));
      const place = escapeHtml(p.quartiere || p.comune || 'Roma');
      marker.bindPopup(`
        <div style="min-width:210px;font-family:inherit">
          <div style="font-size:11px;font-weight:700;margin-bottom:3px;color:${color}">
            ${place} • Score ${score}/100
            ${isAuction ? `<span style="background:#FEF3C7;color:#92400E;border-radius:4px;padding:1px 5px;margin-left:4px">ASTA</span>` : ''}
            ${p.isDemoData ? '(DEMO)' : ''}
          </div>
          <div style="font-size:13px;font-weight:700;color:#0B192C;margin-bottom:4px;line-height:1.3">${title}</div>
          <div style="font-size:12px;color:#334155;margin-bottom:8px">
            <strong>€${p.price.toLocaleString('it-IT')}</strong> • ${p.surfaceSqm} mq (€${p.pricePerSqm.toLocaleString('it-IT')}/mq)
          </div>
          <a href="/immobili/${p.id}" style="display:inline-block;background:#0B192C;color:#fff;padding:5px 12px;border-radius:8px;font-size:11px;text-decoration:none;font-weight:700">
            Apri scheda →
          </a>
        </div>
      `);
    });

    if (fitToResults && points.length > 0) {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom });
    }
  }, [properties, fitToResults, maxZoom]);

  return <div ref={containerRef} className={`w-full overflow-hidden rounded-2xl border border-slate-200 shadow-xs ${className}`} />;
}
