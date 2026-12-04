'use client';

import { useEffect, useRef, useState } from 'react';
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
  const omiLayerRef = useRef<L.GeoJSON | null>(null);
  const [showOmi, setShowOmi] = useState(false);
  const [omiInfo, setOmiInfo] = useState('');

  // la scelta resta per le visite successive
  useEffect(() => {
    setShowOmi(localStorage.getItem('vhouse.mapOmi') === '1');
  }, []);

  // poligoni OMI del riquadro visibile, ricaricati quando si sposta o si zooma la mappa
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    localStorage.setItem('vhouse.mapOmi', showOmi ? '1' : '0');
    if (!map.getPane('omi')) {
      map.createPane('omi');
      map.getPane('omi')!.style.zIndex = '350'; // sotto i pallini degli immobili
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ctrl: AbortController | null = null;
    const clear = () => {
      omiLayerRef.current?.remove();
      omiLayerRef.current = null;
    };
    const load = () => {
      ctrl?.abort();
      ctrl = new AbortController();
      const b = map.getBounds();
      const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(4)).join(',');
      fetch(`/api/omi/polygons?bbox=${bbox}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((fc) => {
          if (!fc) return;
          clear();
          if (fc.tooLarge) return setOmiInfo('Avvicina la mappa per vedere le zone OMI');
          setOmiInfo(fc.features.length ? `${fc.features.length} zone OMI` : 'Nessuna zona OMI qui');
          omiLayerRef.current = L.geoJSON(fc, {
            pane: 'omi',
            style: (f) => {
              const p = f?.properties || {};
              const mid = p.min && p.max ? (p.min + p.max) / 2 : null;
              return { color: '#0f766e', weight: 1, opacity: 0.8, fillColor: omiColor(mid), fillOpacity: mid ? 0.35 : 0.08 };
            },
            onEachFeature: (f, layer) => {
              const p = f.properties || {};
              const band = p.min && p.max ? `€${p.min.toLocaleString('it-IT')}–€${p.max.toLocaleString('it-IT')}/mq` : 'quotazione non disponibile';
              layer.bindTooltip(
                `<b>${escapeHtml(String(p.code || ''))}</b>${p.comune && p.comune !== 'Roma' ? ` · ${escapeHtml(p.comune)}` : ''}<br>${escapeHtml(String(p.name || ''))}<br>${band}${p.tipo ? ` · ${escapeHtml(String(p.tipo).toLowerCase())}` : ''}`,
                { sticky: true }
              );
              layer.on('mouseover', () => (layer as L.Path).setStyle({ weight: 3 }));
              layer.on('mouseout', () => (layer as L.Path).setStyle({ weight: 1 }));
            },
          }).addTo(map);
        })
        .catch(() => undefined);
    };
    const onMove = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 300);
    };
    if (showOmi) {
      load();
      map.on('moveend', onMove);
    } else {
      clear();
      setOmiInfo('');
    }
    return () => {
      clearTimeout(timer);
      ctrl?.abort();
      map.off('moveend', onMove);
    };
  }, [showOmi]);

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

  return (
    <div className="relative">
      <div ref={containerRef} className={`w-full overflow-hidden rounded-2xl border border-slate-200 shadow-xs ${className}`} />
      {/* casella sopra la mappa: mostra i perimetri delle zone OMI */}
      <label className="absolute right-3 top-3 z-[1000] flex cursor-pointer select-none items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-md backdrop-blur">
        <input type="checkbox" checked={showOmi} onChange={(e) => setShowOmi(e.target.checked)} className="h-4 w-4 accent-teal-600" />
        Zone OMI
        {omiInfo && <span className="font-normal text-slate-500">· {omiInfo}</span>}
      </label>
      {showOmi && (
        <div className="absolute bottom-3 left-3 z-[1000] rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-[10px] text-slate-600 shadow-md">
          <div className="mb-1 font-semibold">€/mq medio OMI (abitazioni)</div>
          <div className="flex items-center gap-1">
            {OMI_STEPS.map(([v, c]) => (
              <span key={v} className="flex flex-col items-center gap-0.5">
                <span className="h-2.5 w-7 rounded-sm" style={{ background: c, opacity: 0.75 }} />
                <span className="tabular-nums">{v >= 1000 ? `${v / 1000}k` : v}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** scala colori per il €/mq medio della zona (dal chiaro allo scuro) */
const OMI_STEPS: [number, string][] = [
  [1000, '#ccfbf1'],
  [2000, '#99f6e4'],
  [3000, '#5eead4'],
  [4000, '#2dd4bf'],
  [5000, '#14b8a6'],
  [6500, '#0d9488'],
  [8000, '#115e59'],
];
function omiColor(mid: number | null): string {
  if (!mid) return '#94a3b8';
  let c = OMI_STEPS[0][1];
  for (const [v, col] of OMI_STEPS) if (mid >= v) c = col;
  return c;
}
