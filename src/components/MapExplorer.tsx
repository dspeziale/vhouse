'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Expand,
  Gavel,
  Hexagon,
  Layers,
  ListOrdered,
  MapPin,
  Minimize2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  Type,
  X,
} from 'lucide-react';
import { EMPTY_FILTERS, FilterPanel, activeChips, type QuickView } from '@/components/PropertyFilters';
import type { PropertySearch } from '@/components/PropertySearchLayout';
import PropertyTitle from '@/components/PropertyTitle';

export interface MapPoint {
  id: string;
  title: string;
  price: number;
  pricePerSqm: number;
  surfaceSqm: number;
  rooms: number | null;
  propertyType: string;
  quartiere: string | null;
  comune: string;
  omiZone: string | null;
  latitude: number | null;
  longitude: number | null;
  isDemoData: boolean;
  latestScore: number | null;
  zoneDeviationPct: number | null;
  zoneAvgSqm: number | null;
  daysOnMarket: number;
  publishedAt: string;
  contractType: string;
  auctionDate: string | null;
  auctionReductionPct: number | null;
  image: string | null;
  geoPrecision: string | null;
  aiAnalyses: Array<{ opportunityScore: number }>;
}

/* ------------------------------------------------------------------ */
/* Scale di colore                                                      */
/* ------------------------------------------------------------------ */

type Mode = 'score' | 'sqm' | 'zone' | 'days';
type Step = { min: number; color: string; label: string };

const scoreOf = (p: MapPoint) => p.latestScore ?? p.aiAnalyses[0]?.opportunityScore ?? 0;
const ageDays = (p: MapPoint) => Math.max(p.daysOnMarket || 0, Math.round((Date.now() - new Date(p.publishedAt).getTime()) / 86400000));

const SCALES: Record<Mode, { label: string; title: string; steps: Step[]; value: (p: MapPoint) => number | null }> = {
  score: {
    label: 'Score',
    title: 'Opportunity Score',
    value: scoreOf,
    steps: [
      { min: -Infinity, color: '#64748b', label: '<50' },
      { min: 50, color: '#38bdf8', label: '50' },
      { min: 65, color: '#2dd4bf', label: '65' },
      { min: 75, color: '#a3e635', label: '75' },
      { min: 85, color: '#facc15', label: '85' },
      { min: 88, color: '#f97316', label: '88+' },
    ],
  },
  sqm: {
    label: '€/mq',
    title: 'Prezzo al metro quadro',
    value: (p) => (p.pricePerSqm > 0 ? p.pricePerSqm : null),
    steps: [
      { min: -Infinity, color: '#3b82f6', label: '<2k' },
      { min: 2000, color: '#06b6d4', label: '2k' },
      { min: 3000, color: '#14b8a6', label: '3k' },
      { min: 4000, color: '#84cc16', label: '4k' },
      { min: 5000, color: '#eab308', label: '5k' },
      { min: 6500, color: '#f97316', label: '6,5k' },
      { min: 8000, color: '#ef4444', label: '8k+' },
    ],
  },
  zone: {
    label: 'vs zona',
    title: '€/mq rispetto alla media della zona',
    value: (p) => p.zoneDeviationPct,
    steps: [
      { min: -Infinity, color: '#22c55e', label: '−25%' },
      { min: -25, color: '#4ade80', label: '−15%' },
      { min: -15, color: '#bbf7d0', label: '−5%' },
      { min: -5, color: '#94a3b8', label: '±5%' },
      { min: 5, color: '#fdba74', label: '+5%' },
      { min: 15, color: '#f87171', label: '+15%' },
    ],
  },
  days: {
    label: 'Giorni online',
    title: 'Da quanto tempo è in vendita',
    value: ageDays,
    steps: [
      { min: -Infinity, color: '#22d3ee', label: '<30g' },
      { min: 30, color: '#2dd4bf', label: '30g' },
      { min: 90, color: '#a3e635', label: '90g' },
      { min: 180, color: '#facc15', label: '6m' },
      { min: 365, color: '#f97316', label: '1a' },
      { min: 730, color: '#ef4444', label: '2a+' },
    ],
  },
};

function colorOf(mode: Mode, v: number | null): string {
  if (v == null || Number.isNaN(v)) return '#334155';
  let c = SCALES[mode].steps[0].color;
  for (const s of SCALES[mode].steps) if (v >= s.min) c = s.color;
  return c;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

const eur = (n: number) => `€${Math.round(n).toLocaleString('it-IT')}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
const cleanTitle = (t: string) => t.replace(/^\[(PRE)?ASTA\]\s*/, '');
const isAuction = (p: MapPoint) => p.title.startsWith('[ASTA]');

/* ------------------------------------------------------------------ */
/* Mappe di base                                                        */
/* ------------------------------------------------------------------ */

type Base = 'scuro' | 'chiaro' | 'dettaglio';
// mappe OpenStreetMap; "Notte" è la mappa standard con i colori invertiti (filtro CSS sui riquadri)
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const BASES: Record<Base, { label: string; url: string; attribution: string; className?: string; subdomains?: string; maxZoom: number }> = {
  scuro: { label: 'Notte', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM_ATTR, className: 'vh-tiles-dark', maxZoom: 19 },
  chiaro: { label: 'Giorno', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM_ATTR, maxZoom: 19 },
  dettaglio: {
    label: 'Dettaglio',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution: `${OSM_ATTR} · stile HOT`,
    subdomains: 'abc',
    maxZoom: 19,
  },
};

const VIEWS: { value: QuickView; label: string }[] = [
  { value: 'all', label: 'Tutti' },
  { value: 'market', label: 'Mercato' },
  { value: 'auctions', label: 'Aste' },
  { value: 'reduced', label: 'Ribassati' },
  { value: 'new', label: 'Nuovi' },
  { value: 'favorites', label: 'Salvati' },
];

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

const GEO_LABEL: Record<string, string> = {
  CIVICO: '📍 sul civico indicato nell’annuncio',
  CIVICO_VICINO: '📍 sul civico più vicino della via indicata',
  VIA: '〰 sulla via indicata, senza civico',
  MANUALE: '📍 posizione inserita a mano',
  '': '◌ posizione indicativa della zona',
};

function popupHtml(p: MapPoint): string {
  const score = scoreOf(p);
  const sc = colorOf('score', score);
  const place = esc([p.quartiere || p.comune, p.omiZone].filter(Boolean).join(' · '));
  const dev = p.zoneDeviationPct;
  const days = ageDays(p);
  const auction = isAuction(p);
  return `
  <div class="vp">
    ${p.image ? `<div class="vp-img"><img src="${esc(p.image)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.parentNode.remove()"></div>` : ''}
    <div class="vp-body">
      <div class="vp-top">
        <span class="vp-place">${place}${auction ? ' <span class="vp-tag">ASTA</span>' : p.title.startsWith('[PREASTA]') ? ' <span class="vp-tag vp-tag-pre">PRE-ASTA</span>' : ''}${p.isDemoData ? ' <span class="vp-tag">DEMO</span>' : ''}</span>
        <span class="vp-score" style="--c:${sc}">${score}</span>
      </div>
      <div class="vp-title">${esc(cleanTitle(p.title))}</div>
      <div class="vp-price">${eur(p.price)}${p.contractType === 'AFFITTO' ? '<small>/mese</small>' : ''}</div>
      <div class="vp-meta">${p.surfaceSqm} mq · ${eur(p.pricePerSqm)}/mq${p.rooms ? ` · ${p.rooms} locali` : ''}</div>
      ${
        dev != null
          ? `<div class="vp-dev ${dev < 0 ? 'neg' : 'pos'}">${dev < 0 ? '▼' : '▲'} ${Math.abs(Math.round(dev))}% rispetto alla zona${p.zoneAvgSqm ? ` (${eur(p.zoneAvgSqm)}/mq)` : ''}</div>`
          : ''
      }
      <div class="vp-geo">${GEO_LABEL[p.geoPrecision || ''] || GEO_LABEL['']}</div>
      <div class="vp-meta">${days} giorni online${auction && p.auctionDate ? ` · asta il ${new Date(p.auctionDate).toLocaleDateString('it-IT')}` : ''}</div>
      <a class="vp-btn" href="/immobili/${p.id}">Apri la scheda →</a>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Componente                                                           */
/* ------------------------------------------------------------------ */

/** Punto (lon, lat) dentro un poligono o multipoligono GeoJSON (regola pari-dispari, buchi compresi). */
function inGeometry(g: GeoJSON.Geometry | null | undefined, x: number, y: number): boolean {
  if (!g) return false;
  const inRing = (ring: number[][]) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  // regola pari/dispari su tutti gli anelli, come il riempimento: le zone arrivano con buchi e pezzi separati nello stesso poligono
  const inPoly = (rings: number[][][]) => rings.reduce((c, r) => (inRing(r) ? !c : c), false);
  if (g.type === 'Polygon') return inPoly(g.coordinates);
  if (g.type === 'MultiPolygon') return g.coordinates.some(inPoly);
  return false;
}

export default function MapExplorer({ search }: { search: PropertySearch<MapPoint> }) {
  const { filters, setFilters, defaults, items, total, counts, loading, loadedAt, options } = search;

  const wrapRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseRef = useRef<L.TileLayer | null>(null);
  const pointsRef = useRef<L.LayerGroup | null>(null);
  const hexRef = useRef<L.LayerGroup | null>(null);
  const pulseRef = useRef<L.Marker | null>(null);
  const omiRef = useRef<L.GeoJSON | null>(null);
  const markers = useRef(new Map<string, L.CircleMarker>());

  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('vhouse.map.mode') as Mode) || 'score');
  const [hex, setHex] = useState(() => localStorage.getItem('vhouse.map.hex') === '1');
  const [base, setBase] = useState<Base>(() => {
    const b = localStorage.getItem('vhouse.map.base') as Base;
    if (b && b in BASES) return b;
    // senza una scelta salvata: mappa chiara con il tema chiaro, notte con il tema scuro
    return document.documentElement.classList.contains('theme-dark') ? 'scuro' : 'chiaro';
  });
  const [showOmi, setShowOmi] = useState(() => localStorage.getItem('vhouse.mapOmi') !== '0');
  const [omiInfo, setOmiInfo] = useState('');
  // solo i nomi dei quartieri sopra la mappa (senza confini né colori)
  const [showQNames, setShowQNames] = useState(() => localStorage.getItem('vhouse.map.qnames') === '1');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth >= 1100);
  const [view, setView] = useState<{ bounds: L.LatLngBounds | null; zoom: number }>({ bounds: null, zoom: 11 });
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [isFull, setIsFull] = useState(false);

  const pts = useMemo(() => items.filter((p) => p.latitude && p.longitude), [items]);
  // clic su una zona OMI: mostra solo gli immobili di quella zona (gli altri filtri restano)
  const zoneClickRef = useRef<(code: string) => void>(() => undefined);
  useEffect(() => {
    zoneClickRef.current = (code: string) => {
      const sel = (filters.omiZone || '').split(',').filter(Boolean);
      setFilters({ ...filters, omiZone: (sel.includes(code) ? sel.filter((x) => x !== code) : [...sel, code]).join(',') });
    };
  }, [filters, setFilters]);
  const selectedZoneRef = useRef('');
  // gli immobili sono disegnati su un canvas sopra le zone OMI: la zona sotto il mouse si cerca dalla posizione
  const overMarkerRef = useRef(false);
  const hexOnRef = useRef(hex);
  useEffect(() => {
    hexOnRef.current = hex;
  }, [hex]);
  useEffect(() => {
    selectedZoneRef.current = filters.omiZone || '';
    omiRef.current?.resetStyle();
  }, [filters.omiZone]);
  const chips = activeChips(filters);
  const fit = chips.length > 0 || filters.view !== 'all';
  const zoomBucket = view.zoom >= 15 ? 2 : view.zoom >= 13 ? 1 : 0;

  useEffect(() => {
    localStorage.setItem('vhouse.map.mode', mode);
    localStorage.setItem('vhouse.map.hex', hex ? '1' : '0');
    localStorage.setItem('vhouse.map.base', base);
    localStorage.setItem('vhouse.mapOmi', showOmi ? '1' : '0');
    localStorage.setItem('vhouse.map.qnames', showQNames ? '1' : '0');
  }, [mode, hex, base, showOmi, showQNames]);

  // mappa: creata una volta
  useEffect(() => {
    if (!mapEl.current || mapRef.current) return;
    const map = L.map(mapEl.current, { zoomControl: false, preferCanvas: true, attributionControl: true }).setView([41.9028, 12.4964], 11);
    map.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map);
    map.createPane('omi');
    map.getPane('omi')!.style.zIndex = '350';
    pointsRef.current = L.layerGroup().addTo(map);
    hexRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const upd = () => setView({ bounds: map.getBounds(), zoom: map.getZoom() });
    map.on('moveend', upd);
    // durante lo spostamento il mouse non è più sopra un immobile
    map.on('movestart zoomstart', () => {
      overMarkerRef.current = false;
    });
    upd();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapEl.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // nomi dei quartieri: testo semplice al centro di ogni quartiere, dallo zoom 12 (prima si sovrappongono)
  const qNamesRef = useRef<{ name: string; lat: number; lng: number }[] | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showQNames) return;
    if (!map.getPane('qnames')) {
      map.createPane('qnames');
      const pane = map.getPane('qnames')!;
      pane.style.zIndex = '450';
      pane.style.pointerEvents = 'none';
    }
    const layer = L.layerGroup().addTo(map);
    let alive = true;
    const draw = () => {
      layer.clearLayers();
      if (!qNamesRef.current || map.getZoom() < 12) return;
      const b = map.getBounds().pad(0.1);
      for (const q of qNamesRef.current) {
        if (!b.contains([q.lat, q.lng])) continue;
        L.marker([q.lat, q.lng], {
          pane: 'qnames',
          interactive: false,
          keyboard: false,
          icon: L.divIcon({ className: '', html: `<span class="vh-qname">${esc(q.name)}</span>`, iconSize: [0, 0] }),
        }).addTo(layer);
      }
    };
    if (qNamesRef.current) draw();
    else
      fetch('/api/locations')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d || !alive) return;
          qNamesRef.current = ((d.locations || []) as { type: string; name: string; latitude: number | null; longitude: number | null }[])
            .filter((l) => l.type === 'QUARTIERE' && l.latitude && l.longitude)
            .map((l) => ({ name: l.name, lat: l.latitude!, lng: l.longitude! }));
          draw();
        })
        .catch(() => undefined);
    map.on('moveend', draw);
    return () => {
      alive = false;
      map.off('moveend', draw);
      layer.remove();
    };
  }, [showQNames]);

  // mappa di base
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    baseRef.current?.remove();
    const b = BASES[base];
    baseRef.current = L.tileLayer(b.url, { attribution: b.attribution, subdomains: b.subdomains || 'abc', maxZoom: b.maxZoom, className: b.className || '' }).addTo(map);
    baseRef.current.bringToBack();
  }, [base]);

  // punti
  useEffect(() => {
    const layer = pointsRef.current;
    if (!layer) return;
    layer.clearLayers();
    markers.current.clear();
    // i pallini tolti non mandano mouseout: senza questo le zone OMI restavano senza etichetta
    overMarkerRef.current = false;
    if (hex) return;
    const scale = SCALES[mode];
    // i più interessanti per ultimi, così restano sopra
    const rank = (p: MapPoint) => (mode === 'zone' ? -(p.zoneDeviationPct ?? 99) : mode === 'days' ? ageDays(p) : (scale.value(p) ?? 0));
    const sorted = [...pts].sort((a, b) => rank(a) - rank(b));
    const r0 = [4.5, 6, 8][zoomBucket];
    for (const p of sorted) {
      const color = colorOf(mode, scale.value(p));
      const top = scoreOf(p) >= 75;
      const auction = isAuction(p);
      const m = L.circleMarker([p.latitude!, p.longitude!], {
        radius: r0 + (top ? 1.5 : 0),
        fillColor: color,
        fillOpacity: 0.92,
        color: auction ? '#f59e0b' : 'rgba(255,255,255,0.85)',
        weight: auction ? 2.5 : 1,
      });
      // passando sopra l'immobile: la foto (se c'è) e i dati principali
      m.bindTooltip(
        `${p.image ? `<div class="vh-tip-img"><img src="${esc(p.image)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></div>` : ''}<b>${eur(p.price)}</b> · ${p.surfaceSqm} mq · ${eur(p.pricePerSqm)}/mq`,
        { direction: 'top', offset: [0, -6], className: 'vh-tip' }
      );
      m.bindPopup(popupHtml(p), { className: 'vh-pop', maxWidth: 300, minWidth: 260 });
      m.on('mouseover', () => {
        overMarkerRef.current = true;
        setHoverId(p.id);
      });
      m.on('mouseout', () => {
        overMarkerRef.current = false;
        setHoverId(null);
      });
      m.addTo(layer);
      markers.current.set(p.id, m);
    }
  }, [pts, mode, hex, zoomBucket]);

  // esagoni: gli immobili raggruppati in celle, colore = mediana della misura scelta
  useEffect(() => {
    const layer = hexRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    if (!hex) return;
    const z = map.getZoom();
    const R = 30;
    const S3 = Math.sqrt(3);
    const cells = new Map<string, { q: number; r: number; items: MapPoint[] }>();
    for (const p of pts) {
      const pt = map.project([p.latitude!, p.longitude!], z);
      const qf = ((S3 / 3) * pt.x - pt.y / 3) / R;
      const rf = ((2 / 3) * pt.y) / R;
      // arrotondamento cubico
      let q = Math.round(qf), r = Math.round(rf);
      const s = Math.round(-qf - rf);
      const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s + qf + rf);
      if (dq > dr && dq > ds) q = -r - s;
      else if (dr > ds) r = -q - s;
      const k = `${q},${r}`;
      if (!cells.has(k)) cells.set(k, { q, r, items: [] });
      cells.get(k)!.items.push(p);
    }
    const maxN = Math.max(1, ...[...cells.values()].map((c) => c.items.length));
    for (const c of cells.values()) {
      const cx = R * S3 * (c.q + c.r / 2);
      const cy = R * 1.5 * c.r;
      const ring: L.LatLng[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        ring.push(map.unproject([cx + (R - 1) * Math.cos(a), cy + (R - 1) * Math.sin(a)], z));
      }
      const vals = c.items.map((p) => SCALES[mode].value(p)).filter((v): v is number => v != null);
      const med = median(vals);
      const color = colorOf(mode, med);
      const n = c.items.length;
      const sqm = median(c.items.map((p) => p.pricePerSqm).filter((v) => v > 0));
      const sc = median(c.items.map(scoreOf));
      const best = [...c.items].sort((a, b) => scoreOf(b) - scoreOf(a))[0];
      const poly = L.polygon(ring, {
        color,
        weight: 1,
        opacity: 0.9,
        fillColor: color,
        fillOpacity: 0.25 + 0.6 * Math.sqrt(n / maxN),
      });
      // la zona della cella: il quartiere e la zona OMI più frequenti
      const top = (vals: (string | null)[]) => {
        const c = new Map<string, number>();
        for (const v of vals) if (v) c.set(v, (c.get(v) || 0) + 1);
        return [...c.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || '';
      };
      const cellZone = [top(c.items.map((p) => p.quartiere || p.comune)), top(c.items.map((p) => p.omiZone))].filter(Boolean).join(' · zona OMI ');
      poly.bindTooltip(
        `${cellZone ? `<b>${esc(cellZone)}</b><br>` : ''}<b>${n} immobil${n === 1 ? 'e' : 'i'}</b><br>${sqm ? `mediana ${eur(sqm)}/mq` : ''}${sc != null ? ` · score ${Math.round(sc)}` : ''}${
          best ? `<br><span style="opacity:.75">migliore: ${esc(cleanTitle(best.title)).slice(0, 48)}</span>` : ''
        }<br><span style="opacity:.6">clic per avvicinare</span>`,
        { sticky: true, className: 'vh-tip' }
      );
      poly.on('click', () => map.setView(map.unproject([cx, cy], z), Math.min(z + 2, 18)));
      poly.addTo(layer);
    }
  }, [pts, mode, hex, view.zoom]);

  // centra sui risultati quando ci sono filtri attivi
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fit || !pts.length || !loadedAt) return;
    map.fitBounds(L.latLngBounds(pts.map((p) => [p.latitude!, p.longitude!] as L.LatLngTuple)), { padding: [60, 60], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo a ogni nuovo caricamento
  }, [loadedAt]);

  // evidenzia l'immobile sotto il mouse (nell'elenco o sulla mappa)
  useEffect(() => {
    const map = mapRef.current;
    pulseRef.current?.remove();
    pulseRef.current = null;
    const p = hoverId ? pts.find((x) => x.id === hoverId) : null;
    if (!map || !p) return;
    pulseRef.current = L.marker([p.latitude!, p.longitude!], {
      icon: L.divIcon({ className: '', html: '<div class="vh-pulse"></div>', iconSize: [44, 44], iconAnchor: [22, 22] }),
      interactive: false,
      keyboard: false,
    }).addTo(map);
  }, [hoverId, pts]);

  // zone OMI del riquadro visibile
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ctrl: AbortController | null = null;
    // zone caricate: la zona sotto il mouse si trova dalla posizione (il canvas degli immobili copre i poligoni)
    let zones: { layer: L.Polygon; feature: GeoJSON.Feature }[] = [];
    let hovered: { layer: L.Polygon; feature: GeoJSON.Feature } | null = null;
    // etichetta della zona: si apre al clic e si chiude al clic successivo (sempre visibile copriva gli immobili)
    const tip = L.tooltip({ direction: 'top', offset: [0, -10], className: 'vh-tip vh-tip-omi', opacity: 1, interactive: true });
    let tipCode = '';
    const isSel = (code: string) => selectedZoneRef.current.split(',').includes(code);
    const zoneAt = (ll: L.LatLng) => zones.find((z) => z.layer.getBounds().contains(ll) && inGeometry(z.feature.geometry, ll.lng, ll.lat)) || null;
    const closeTip = () => {
      tipCode = '';
      if (map.hasLayer(tip)) tip.remove();
    };
    const unhover = () => {
      if (hovered) hovered.layer.setStyle({ weight: isSel(String(hovered.feature.properties?.code || '')) ? 3 : 1 });
      hovered = null;
    };
    const openTip = (z: { feature: GeoJSON.Feature }, ll: L.LatLng) => {
      const p = z.feature.properties || {};
      const band = p.min && p.max ? `€${p.min.toLocaleString('it-IT')}–€${p.max.toLocaleString('it-IT')}/mq` : 'quotazione non disponibile';
      tipCode = String(p.code || '');
      tip.setContent(
        `<b>Zona OMI ${esc(tipCode)}</b> · ${esc(String(p.name || ''))}<br>${band}<br><button type="button" data-omi-filter="${esc(tipCode)}" class="vh-tip-btn">${
          isSel(tipCode) ? 'Togli la zona dal filtro' : 'Mostra solo gli immobili di questa zona'
        }</button><br><span style="opacity:.6">clic sulla mappa per chiudere</span>`
      );
      tip.setLatLng(ll);
      if (!map.hasLayer(tip)) tip.addTo(map);
    };
    let raf = 0;
    // eventi DOM sull'area della mappa: quelli di Leaflet li prende il canvas degli immobili
    const onMouse = (ev: MouseEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const e = { latlng: map.mouseEventToLatLng(ev) };
        if (overMarkerRef.current || hexOnRef.current) return unhover();
        const z = zoneAt(e.latlng);
        if (!z) return unhover();
        if (z !== hovered) {
          unhover();
          hovered = z;
          z.layer.setStyle({ weight: 3 });
        }
      });
    };
    let down: [number, number] | null = null;
    const onDown = (ev: MouseEvent) => {
      down = [ev.clientX, ev.clientY];
    };
    const onClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      // pulsante dell'etichetta: aggiunge o toglie la zona dal filtro
      const btn = target?.closest<HTMLElement>('[data-omi-filter]');
      if (btn) {
        zoneClickRef.current(btn.dataset.omiFilter || '');
        closeTip();
        return;
      }
      if (target?.closest('.vh-tip-omi')) return;
      if (overMarkerRef.current || hexOnRef.current) return;
      // trascinare la mappa non è un clic sulla zona
      if (down && Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return;
      // solo clic sulla mappa, non su pulsanti, popup o pannelli sopra di essa
      if (target?.closest('.leaflet-popup, .leaflet-control, button, a, input')) return;
      // etichetta aperta: il clic la chiude
      if (tipCode) return closeTip();
      const ll = map.mouseEventToLatLng(ev);
      const z = zoneAt(ll);
      if (z) openTip(z, ll);
    };
    const clear = () => {
      unhover();
      zones = [];
      omiRef.current?.remove();
      omiRef.current = null;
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
          if (fc.tooLarge) return setOmiInfo('avvicina la mappa');
          setOmiInfo(fc.features.length ? `${fc.features.length} zone` : 'nessuna zona');
          omiRef.current = L.geoJSON(fc, {
            pane: 'omi',
            style: (f) => {
              const p = f?.properties || {};
              const mid = p.min && p.max ? (p.min + p.max) / 2 : null;
              const sel = p.code && selectedZoneRef.current.split(',').includes(p.code);
              return { color: sel ? '#f59e0b' : '#5eead4', weight: sel ? 3 : 1, opacity: sel ? 1 : 0.7, fillColor: omiColor(mid), fillOpacity: mid ? 0.22 : 0.05 };
            },
            onEachFeature: (f, layer) => {
              zones.push({ layer: layer as L.Polygon, feature: f as GeoJSON.Feature });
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
      const el = map.getContainer();
      el.addEventListener('mousemove', onMouse);
      el.addEventListener('mouseleave', unhover);
      el.addEventListener('mousedown', onDown);
      el.addEventListener('click', onClick);
    } else {
      clear();
    }
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      ctrl?.abort();
      map.off('moveend', onMove);
      const el = map.getContainer();
      el.removeEventListener('mousemove', onMouse);
      el.removeEventListener('mouseleave', unhover);
      el.removeEventListener('mousedown', onDown);
      el.removeEventListener('click', onClick);
      unhover();
      closeTip();
    };
  }, [showOmi]);

  // schermo intero ed Esc
  useEffect(() => {
    const onFs = () => setIsFull(document.fullscreenElement === wrapRef.current);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFiltersOpen(false);
    };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // quello che si vede nel riquadro
  const inView = useMemo(() => {
    const b = view.bounds;
    const vis = b ? pts.filter((p) => b.contains([p.latitude!, p.longitude!])) : pts;
    const sqms = vis.map((p) => p.pricePerSqm).filter((v) => v > 0);
    const bins = new Array(10).fill(0) as number[];
    for (const v of sqms) bins[Math.min(9, Math.floor(v / 1000))]++;
    const top = [...vis].sort((a, b) => scoreOf(b) - scoreOf(a) || (a.zoneDeviationPct ?? 0) - (b.zoneDeviationPct ?? 0)).slice(0, 8);
    return {
      n: vis.length,
      sqm: median(sqms),
      score: median(vis.map(scoreOf)),
      auctions: vis.filter(isAuction).length,
      under: vis.filter((p) => p.zoneDeviationPct != null && p.zoneDeviationPct <= -10).length,
      bins,
      top,
    };
  }, [pts, view.bounds]);
  const maxBin = Math.max(1, ...inView.bins);

  function focus(p: MapPoint) {
    const map = mapRef.current;
    if (!map) return;
    if (hex) setHex(false);
    map.flyTo([p.latitude!, p.longitude!], Math.max(map.getZoom(), 16), { duration: 0.8 });
    map.once('moveend', () => setTimeout(() => markers.current.get(p.id)?.openPopup(), 50));
  }
  function fitAll() {
    const map = mapRef.current;
    if (!map || !pts.length) return;
    map.fitBounds(L.latLngBounds(pts.map((p) => [p.latitude!, p.longitude!] as L.LatLngTuple)), { padding: [60, 60], maxZoom: 15 });
  }
  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapRef.current?.requestFullscreen();
  }
  const reset = () => setFilters({ ...defaults, view: 'all', sortBy: filters.sortBy });

  const glass = 'pointer-events-auto rounded-2xl border border-white/10 bg-[#07101f]/80 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl';
  const btn = 'grid h-9 w-9 place-items-center rounded-xl text-slate-300 transition hover:bg-white/10 hover:text-white';

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden bg-[#050b16]">
      <div ref={mapEl} className="vh-map absolute inset-0" />

      {/* barra di caricamento */}
      {loading && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1200] h-0.5 overflow-hidden">
          <div className="vh-loadbar h-full w-1/3 bg-gradient-to-r from-transparent via-teal-300 to-transparent" />
        </div>
      )}

      <div className="dark-island pointer-events-none absolute inset-0 z-[1000] text-slate-100">
        {/* ricerca, viste e filtri attivi */}
        <div className="absolute left-3 top-[60px] flex max-w-[min(640px,calc(100%-1.5rem))] flex-col gap-2 xl:top-3">
          <div className={`${glass} p-2`}>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setFiltersOpen(true)}
                className="relative inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-teal-500 px-3.5 text-sm font-bold text-slate-950 shadow-[0_8px_24px_-8px_rgba(20,184,166,0.9)] transition hover:bg-teal-400"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Filtri
                {chips.length > 0 && <span className="rounded-full bg-slate-950 px-1.5 text-[11px] font-black text-teal-300">{chips.length}</span>}
              </button>
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-300" />
                <input
                  value={filters.q}
                  onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                  placeholder="Zona, via, comune, parola chiave…"
                  className="h-10 w-full rounded-xl border border-white/10 bg-white/5 pl-9 pr-8 text-sm text-white placeholder:text-slate-400 focus:border-teal-400 focus:outline-none"
                />
                {filters.q && (
                  <button onClick={() => setFilters({ ...filters, q: '' })} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-white" title="Cancella">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="vh-scroll mt-2 flex gap-1 overflow-x-auto">
              {VIEWS.map((v) => {
                const on = filters.view === v.value;
                const n = counts[v.value];
                return (
                  <button
                    key={v.value}
                    onClick={() => setFilters({ ...filters, view: v.value })}
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${on ? 'bg-white text-slate-950' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
                  >
                    {v.label}
                    {n != null && <span className={`ml-1 tabular-nums ${on ? 'text-slate-500' : 'text-slate-500'}`}>{n.toLocaleString('it-IT')}</span>}
                  </button>
                );
              })}
              <span className="mx-1 w-px shrink-0 bg-white/10" />
              {(
                [
                  ['VENDITA', 'Vendita'],
                  ['AFFITTO', 'Locazione'],
                ] as const
              ).map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => setFilters({ ...filters, contract: v })}
                  className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${filters.contract === v ? 'bg-teal-400/20 text-teal-200 ring-1 ring-inset ring-teal-400/40' : 'text-slate-300 hover:bg-white/10'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {chips.length > 0 && (
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
              {chips.map((c) => (
                <button
                  key={c.key}
                  onClick={() => setFilters(c.clear(filters))}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#07101f]/85 py-1 pl-3 pr-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur hover:border-rose-400/50"
                  title="Rimuovi filtro"
                >
                  {c.label}
                  <X className="h-3 w-3 text-slate-400" />
                </button>
              ))}
              <button onClick={reset} className="inline-flex items-center gap-1 rounded-full bg-[#07101f]/70 px-2.5 py-1 text-xs font-semibold text-slate-300 backdrop-blur hover:text-rose-300">
                <RotateCcw className="h-3 w-3" /> Azzera
              </button>
            </div>
          )}
        </div>

        {/* strumenti in alto a destra */}
        <div className={`vh-scroll absolute left-3 right-3 top-3 flex items-center gap-1 overflow-x-auto p-1 sm:left-auto ${glass}`}>
          <div className="flex rounded-xl bg-white/5 p-0.5">
            {(Object.keys(BASES) as Base[]).map((b) => (
              <button
                key={b}
                onClick={() => setBase(b)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${base === b ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'}`}
              >
                {BASES[b].label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setShowOmi(!showOmi)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[11px] font-bold transition ${showOmi ? 'bg-teal-400/20 text-teal-200' : 'text-slate-300 hover:bg-white/10'}`}
            title="Perimetri e quotazioni delle zone OMI"
          >
            <Layers className="h-4 w-4" /> OMI{showOmi && omiInfo ? <span className="font-normal text-teal-300/80">· {omiInfo}</span> : null}
          </button>
          <button
            onClick={() => setShowQNames(!showQNames)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[11px] font-bold transition ${showQNames ? 'bg-teal-400/20 text-teal-200' : 'text-slate-300 hover:bg-white/10'}`}
            title="Solo i nomi dei quartieri, senza confini né colori (visibili avvicinando la mappa)"
          >
            <Type className="h-4 w-4" /> Quartieri
          </button>
          <button onClick={fitAll} className={btn} title="Inquadra tutti i risultati">
            <Crosshair className="h-4 w-4" />
          </button>
          <button onClick={() => setPanelOpen(!panelOpen)} className={`${btn} ${panelOpen ? 'bg-white/10 text-white' : ''}`} title="Pannello: in questa vista">
            <ListOrdered className="h-4 w-4" />
          </button>
          <button onClick={toggleFull} className={btn} title={isFull ? 'Esci dallo schermo intero' : 'Schermo intero'}>
            {isFull ? <Minimize2 className="h-4 w-4" /> : <Expand className="h-4 w-4" />}
          </button>
        </div>

        {/* pannello: cosa c'è nel riquadro visibile */}
        {panelOpen && (
          <div className={`absolute bottom-24 right-3 top-[68px] flex w-[330px] flex-col overflow-hidden ${glass}`}>
            <div className="border-b border-white/10 p-4">
              <div className="flex items-baseline justify-between">
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-300">In questa vista</div>
                <button onClick={() => setPanelOpen(false)} className="rounded-md p-1 text-slate-400 hover:text-white" title="Chiudi">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold tabular-nums tracking-tight text-white">{inView.n.toLocaleString('it-IT')}</span>
                <span className="text-xs text-slate-400">immobili</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <Kpi label="€/mq mediano" value={inView.sqm ? eur(inView.sqm) : '–'} />
                <Kpi label="Score mediano" value={inView.score != null ? String(Math.round(inView.score)) : '–'} />
                <Kpi icon={<TrendingDown className="h-3 w-3 text-emerald-300" />} label="Sotto la zona ≥10%" value={inView.under.toLocaleString('it-IT')} />
                <Kpi icon={<Gavel className="h-3 w-3 text-amber-300" />} label="Aste" value={inView.auctions.toLocaleString('it-IT')} />
              </div>
              {/* distribuzione del €/mq */}
              <div className="mt-3">
                <div className="flex h-12 items-end gap-[3px]">
                  {inView.bins.map((n, i) => (
                    <div
                      key={i}
                      title={`${i}–${i + 1}k €/mq: ${n}`}
                      className="flex-1 rounded-t-sm transition-[height] duration-500"
                      style={{ height: `${Math.max(4, (n / maxBin) * 100)}%`, background: colorOf('sqm', i * 1000 + 500), opacity: n ? 0.9 : 0.2 }}
                    />
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-[9px] tabular-nums text-slate-500">
                  <span>0</span>
                  <span>€/mq</span>
                  <span>10k+</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 px-4 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
              <Sparkles className="h-3 w-3 text-amber-300" /> I migliori qui
            </div>
            <div className="vh-scroll flex-1 space-y-1 overflow-y-auto px-2 pb-2">
              {inView.top.length === 0 && <p className="px-2 py-6 text-center text-xs text-slate-500">Nessun immobile in questo riquadro: allontana la mappa.</p>}
              {inView.top.map((p) => {
                const s = scoreOf(p);
                return (
                  <button
                    key={p.id}
                    onMouseEnter={() => setHoverId(p.id)}
                    onMouseLeave={() => setHoverId(null)}
                    onClick={() => focus(p)}
                    className={`flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition ${hoverId === p.id ? 'bg-white/10' : 'hover:bg-white/5'}`}
                  >
                    <div className="relative h-12 w-14 shrink-0 overflow-hidden rounded-lg bg-white/5">
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element -- immagini esterne dei portali
                        <img src={p.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
                      ) : (
                        <MapPin className="absolute inset-0 m-auto h-4 w-4 text-slate-600" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-semibold text-white"><PropertyTitle title={p.title} /></div>
                      <div className="truncate text-[11px] text-slate-400">
                        {p.quartiere || p.comune} · {eur(p.price)}
                      </div>
                      <div className="text-[11px] tabular-nums text-slate-500">
                        {eur(p.pricePerSqm)}/mq
                        {p.zoneDeviationPct != null && (
                          <span className={p.zoneDeviationPct < 0 ? 'text-emerald-300' : 'text-rose-300'}>
                            {' '}
                            {p.zoneDeviationPct > 0 ? '+' : ''}
                            {Math.round(p.zoneDeviationPct)}%
                          </span>
                        )}
                      </div>
                    </div>
                    <span
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-black tabular-nums text-slate-950"
                      style={{ background: colorOf('score', s) }}
                    >
                      {s}
                    </span>
                  </button>
                );
              })}
            </div>
            {total > pts.length && !loading && (
              <div className="border-t border-white/10 px-4 py-2 text-[10px] leading-snug text-slate-400">
                Sulla mappa i {pts.length.toLocaleString('it-IT')} più recenti su {total.toLocaleString('it-IT')}: usa i filtri per vedere gli altri.
              </div>
            )}
          </div>
        )}

        {/* colori e legenda */}
        <div className="absolute bottom-4 left-1/2 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2">
          <div className={`flex flex-wrap items-center justify-center gap-2 px-2 py-2 ${glass}`}>
            <div className="flex rounded-xl bg-white/5 p-0.5">
              {(Object.keys(SCALES) as Mode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  title={SCALES[m].title}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${mode === m ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'}`}
                >
                  {SCALES[m].label}
                </button>
              ))}
            </div>
            <div className="flex items-end gap-0.5 px-1">
              {SCALES[mode].steps.map((s) => (
                <span key={s.label} className="flex flex-col items-center gap-0.5">
                  <span className="h-2 w-8 rounded-full" style={{ background: s.color }} />
                  <span className="text-[9px] tabular-nums text-slate-400">{s.label}</span>
                </span>
              ))}
            </div>
            <button
              onClick={() => setHex(!hex)}
              title="Raggruppa gli immobili in esagoni (colore = mediana)"
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${hex ? 'bg-amber-300 text-slate-950' : 'text-slate-300 hover:bg-white/10'}`}
            >
              <Hexagon className="h-3.5 w-3.5" /> Esagoni
            </button>
            <span className="hidden items-center gap-1 pr-1 text-[10px] text-slate-400 sm:inline-flex">
              <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-amber-400" /> asta
            </span>
          </div>
        </div>
      </div>

      {/* filtri: pannello a scomparsa sopra la mappa */}
      <div
        className={`absolute bottom-3 left-3 top-3 z-[1100] flex w-[340px] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl transition-all duration-300 ${
          filtersOpen ? 'translate-x-0 opacity-100' : 'pointer-events-none -translate-x-[110%] opacity-0'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#0B192C]">
            <SlidersHorizontal className="h-4 w-4 text-teal-600" /> Filtri
            {chips.length > 0 && <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[11px] font-bold text-white">{chips.length} attivi</span>}
          </h2>
          <div className="flex items-center gap-1">
            {chips.length > 0 && (
              <button onClick={() => setFilters({ ...EMPTY_FILTERS, sortBy: filters.sortBy })} className="inline-flex items-center gap-1 px-2 text-xs font-semibold text-slate-500 hover:text-rose-600">
                <RotateCcw className="h-3 w-3" /> Azzera
              </button>
            )}
            <button onClick={() => setFiltersOpen(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Chiudi (Esc)">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          <FilterPanel filters={filters} onChange={setFilters} options={options} />
        </div>
        <div className="border-t border-slate-100 p-3">
          <button onClick={() => setFiltersOpen(false)} className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700">
            {loading ? 'Cerco…' : `Mostra ${pts.length.toLocaleString('it-IT')} sulla mappa`}
          </button>
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-white/5 px-2.5 py-2">
      <div className="flex items-center gap-1 text-[10px] text-slate-400">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 text-sm font-bold tabular-nums text-white">{value}</div>
    </div>
  );
}
