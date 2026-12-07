'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  LngLatBounds,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Maximize2, Plus, Minus, LocateFixed, Radio } from 'lucide-react';

// Use crisp OpenFreeMap dark vector street map (zero API key watermark) as automatic fallback
const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';

// Direct OpenStreetMap raster tiles (zero API key watermark) as final emergency fallback
const OSM_RASTER_FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-street-tiles',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
      paint: {
        'raster-brightness-max': 0.55,
        'raster-saturation': -0.45,
        'raster-contrast': 0.2,
      },
    },
  ],
};

interface RealMapCanvasProps {
  coordinates: [number, number][]; // [lng, lat]
  origin: [number, number];
  destination: [number, number];
  pickupLabel?: string;
  dropLabel?: string;
  progress?: number; // 0..1
  liveVehiclePoint?: [number, number] | null; // Explicit live GPS [lng, lat] when streaming
  isRideActive?: boolean;
  olaMapsKey?: string;
  useOlaTiles?: boolean;
  focusPoint?: [number, number] | null;
  userGpsPoint?: [number, number] | null;
  heightClass?: string;
  providerBadge?: string;
}

/**
 * Computes interpolated [lng, lat] and bearing along a polyline for progress in [0, 1].
 */
function interpolateAlongRoute(
  coords: [number, number][],
  progress: number
): { point: [number, number]; traveledCoords: [number, number][]; bearing: number } {
  if (!coords || coords.length === 0) {
    return { point: [80.9462, 26.8467], traveledCoords: [], bearing: 0 };
  }
  if (coords.length === 1) {
    return { point: coords[0], traveledCoords: [coords[0]], bearing: 0 };
  }

  const clamped = Math.min(Math.max(progress, 0), 1);
  const segLengths: number[] = [];
  let totalLen = 0;

  for (let i = 0; i < coords.length - 1; i++) {
    const dx = coords[i + 1][0] - coords[i][0];
    const dy = coords[i + 1][1] - coords[i][1];
    const len = Math.hypot(dx, dy);
    segLengths.push(len);
    totalLen += len;
  }

  if (totalLen === 0) {
    return { point: coords[0], traveledCoords: [coords[0]], bearing: 0 };
  }

  const targetDist = clamped * totalLen;
  let accum = 0;
  const traveledCoords: [number, number][] = [coords[0]];

  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (accum + segLen >= targetDist || i === segLengths.length - 1) {
      const ratio = segLen > 0 ? Math.min(Math.max((targetDist - accum) / segLen, 0), 1) : 0;
      const lng = coords[i][0] + (coords[i + 1][0] - coords[i][0]) * ratio;
      const lat = coords[i][1] + (coords[i + 1][1] - coords[i][1]) * ratio;
      const point: [number, number] = [lng, lat];
      traveledCoords.push(point);

      const dLng = coords[i + 1][0] - coords[i][0];
      const dLat = coords[i + 1][1] - coords[i][1];
      const bearing = (Math.atan2(dLng, dLat) * 180) / Math.PI;
      return { point, traveledCoords, bearing };
    }
    accum += segLen;
    traveledCoords.push(coords[i + 1]);
  }

  return { point: coords[coords.length - 1], traveledCoords: coords, bearing: 0 };
}

export default function RealMapCanvas({
  coordinates,
  origin,
  destination,
  pickupLabel = '1. PICKUP POINT',
  dropLabel = '2. DROP DESTINATION',
  progress = 0,
  liveVehiclePoint = null,
  isRideActive = false,
  olaMapsKey = '',
  useOlaTiles = false,
  focusPoint = null,
  userGpsPoint = null,
  heightClass = 'h-[340px] sm:h-[440px]',
  providerBadge = 'OLA MAPS ENGINE',
}: RealMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pickupMarkerRef = useRef<Marker | null>(null);
  const pickupLabelElRef = useRef<HTMLDivElement | null>(null);
  const dropMarkerRef = useRef<Marker | null>(null);
  const dropLabelElRef = useRef<HTMLDivElement | null>(null);
  const vehicleMarkerRef = useRef<Marker | null>(null);
  const vehicleInnerRef = useRef<HTMLDivElement | null>(null);
  const userGpsMarkerRef = useRef<Marker | null>(null);
  const fallbackStageRef = useRef<number>(0);
  const olaKeyRef = useRef<string>(olaMapsKey);
  olaKeyRef.current = olaMapsKey;

  const [followDriver, setFollowDriver] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  const activeCoords = coordinates.length >= 2 ? coordinates : [origin, destination];
  const { point: interpolatedPoint, traveledCoords, bearing } = interpolateAlongRoute(activeCoords, progress);
  const vehiclePoint: [number, number] =
    liveVehiclePoint && Number.isFinite(liveVehiclePoint[0]) && Number.isFinite(liveVehiclePoint[1])
      ? liveVehiclePoint
      : interpolatedPoint;

  // Refs to keep event listeners (load / style.load) synchronized with latest route state
  const latestRouteRef = useRef({
    activeCoords,
    traveledCoords,
    origin,
    destination,
  });
  latestRouteRef.current = { activeCoords, traveledCoords, origin, destination };

  // Helper to add or update route layers cleanly
  const syncRouteLayers = (map: MapLibreMap) => {
    if (!map.isStyleLoaded()) return;

    const { activeCoords: coords, traveledCoords: trav, origin: orig } = latestRouteRef.current;

    const fullGeoJson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: coords,
      },
    };

    const traveledGeoJson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: trav.length >= 2 ? trav : [orig, orig],
      },
    };

    try {
      const fullSrc = map.getSource('route-full') as GeoJSONSource | undefined;
      if (fullSrc) {
        fullSrc.setData(fullGeoJson);
      } else {
        map.addSource('route-full', { type: 'geojson', data: fullGeoJson });
        map.addLayer({
          id: 'route-halo',
          type: 'line',
          source: 'route-full',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#4f46e5',
            'line-width': 12,
            'line-opacity': 0.28,
            'line-blur': 4,
          },
        });
        map.addLayer({
          id: 'route-line',
          type: 'line',
          source: 'route-full',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#38bdf8',
            'line-width': 5,
            'line-opacity': 0.96,
          },
        });
      }

      const travSrc = map.getSource('route-traveled') as GeoJSONSource | undefined;
      if (travSrc) {
        travSrc.setData(traveledGeoJson);
      } else {
        map.addSource('route-traveled', { type: 'geojson', data: traveledGeoJson });
        map.addLayer({
          id: 'route-traveled-line',
          type: 'line',
          source: 'route-traveled',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#10b981',
            'line-width': 6,
            'line-opacity': 1,
          },
        });
      }
    } catch {
      // Style may be mid-swap
    }
  };

  // Fit bounds helper with safe minimum span so identical points don't zoom awkwardly
  const fitRouteBounds = () => {
    const map = mapRef.current;
    const { activeCoords: coords, origin: orig, destination: dest } = latestRouteRef.current;
    if (!map || coords.length === 0) return;

    const bounds = new LngLatBounds();
    coords.forEach(c => bounds.extend(c));
    bounds.extend(orig);
    bounds.extend(dest);

    // Ensure at least ~500m visual span around single point
    const ne = bounds.getNorthEast();
    const sw = bounds.getSouthWest();
    if (Math.abs(ne.lng - sw.lng) < 0.004 && Math.abs(ne.lat - sw.lat) < 0.004) {
      bounds.extend([orig[0] - 0.006, orig[1] - 0.005]);
      bounds.extend([orig[0] + 0.006, orig[1] + 0.005]);
    }

    map.fitBounds(bounds, {
      padding: { top: 65, bottom: 65, left: 55, right: 55 },
      duration: 750,
      maxZoom: 15,
    });
  };

  // 1. Initialize MapLibre map once with explicit self-hosted Next.js public Web Worker
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    // Critical for Next.js Turbopack: load worker directly from /public instead of chunk URL
    try {
      setWorkerUrl('/maplibre-gl-worker.mjs');
    } catch {
      // ignore if already configured
    }

    const isVercelDomain =
      typeof window !== 'undefined' && window.location.hostname.includes('portex-theta.vercel.app');
    const shouldTryOlaInitially = Boolean(olaMapsKey) && (useOlaTiles || isVercelDomain);

    const initialStyle: string | StyleSpecification = shouldTryOlaInitially
      ? `https://api.olamaps.io/tiles/vector/v1/styles/default-dark-standard/style.json?api_key=${olaMapsKey}`
      : OPENFREEMAP_DARK_STYLE;

    if (!shouldTryOlaInitially) {
      fallbackStageRef.current = 1;
    }

    const map = new MapLibreMap({
      container: containerRef.current,
      style: initialStyle,
      center: origin,
      zoom: 12.8,
      pitch: 30,
      attributionControl: false,
      transformRequest: (url: string) => {
        const key = olaKeyRef.current;
        if (url.includes('api.olamaps.io') && key && !url.includes('api_key=')) {
          return {
            url: `${url}${url.includes('?') ? '&' : '?'}api_key=${key}`,
          };
        }
        return { url };
      },
    });

    mapRef.current = map;

    map.on('load', () => {
      map.resize();
      setMapReady(true);
      syncRouteLayers(map);
      fitRouteBounds();
    });

    map.on('style.load', () => {
      map.resize();
      setMapReady(true);
      syncRouteLayers(map);
      fitRouteBounds();
    });

    map.on('error', (e: any) => {
      const msg = String(e?.error?.message || '').toLowerCase();
      const status = e?.error?.status;
      const isFatalStyleOrWorker = status === 401 || status === 403 || msg.includes('worker');

      if (fallbackStageRef.current === 0 && isFatalStyleOrWorker) {
        fallbackStageRef.current = 1;
        try {
          map.setStyle(OPENFREEMAP_DARK_STYLE);
        } catch {
          // ignore
        }
      } else if (fallbackStageRef.current === 1 && msg.includes('worker')) {
        fallbackStageRef.current = 2;
        try {
          map.setStyle(OSM_RASTER_FALLBACK_STYLE);
        } catch {
          // ignore
        }
      }
    });

    // Pickup Marker
    const safePickup = pickupLabel.replace(/[<>]/g, '');
    const pickupEl = document.createElement('div');
    pickupEl.className = 'flex flex-col items-center pointer-events-none';
    pickupEl.innerHTML = `
      <div class="w-6 h-6 rounded-full bg-emerald-500 border-2 border-white shadow-lg shadow-emerald-500/50 flex items-center justify-center">
        <div class="w-2 h-2 rounded-full bg-white"></div>
      </div>
    `;
    const pickupText = document.createElement('div');
    pickupText.className =
      'mt-1 px-2 py-0.5 rounded-md bg-black/90 border border-emerald-500/70 text-emerald-400 text-[9px] font-black whitespace-nowrap shadow-md';
    pickupText.textContent = safePickup;
    pickupEl.appendChild(pickupText);
    pickupLabelElRef.current = pickupText;
    pickupMarkerRef.current = new Marker({ element: pickupEl, anchor: 'top' })
      .setLngLat(origin)
      .addTo(map);

    // Drop Marker
    const safeDrop = dropLabel.replace(/[<>]/g, '');
    const dropEl = document.createElement('div');
    dropEl.className = 'flex flex-col items-center pointer-events-none';
    dropEl.innerHTML = `
      <div class="w-6 h-6 rounded-full bg-indigo-600 border-2 border-white shadow-lg shadow-indigo-500/50 flex items-center justify-center">
        <div class="w-2 h-2 rounded-full bg-white"></div>
      </div>
    `;
    const dropText = document.createElement('div');
    dropText.className =
      'mt-1 px-2 py-0.5 rounded-md bg-black/90 border border-indigo-500/70 text-sky-400 text-[9px] font-black whitespace-nowrap shadow-md';
    dropText.textContent = safeDrop;
    dropEl.appendChild(dropText);
    dropLabelElRef.current = dropText;
    dropMarkerRef.current = new Marker({ element: dropEl, anchor: 'top' })
      .setLngLat(destination)
      .addTo(map);

    // Live Moving Vehicle Marker (outer container owned by MapLibre for XY position; inner div handles bearing rotation)
    const vehEl = document.createElement('div');
    vehEl.className = 'relative flex items-center justify-center pointer-events-none';
    const vehInner = document.createElement('div');
    vehInner.className = 'relative flex items-center justify-center transition-transform duration-300';
    vehInner.innerHTML = `
      <div class="w-9 h-9 rounded-full bg-indigo-600/25 animate-ping absolute"></div>
      <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-600 to-teal-500 border-2 border-white shadow-xl flex items-center justify-center text-white">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5">
          <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
        </svg>
      </div>
    `;
    vehEl.appendChild(vehInner);
    vehicleInnerRef.current = vehInner;
    vehicleMarkerRef.current = new Marker({ element: vehEl, anchor: 'center' })
      .setLngLat(vehiclePoint)
      .addTo(map);

    // Ensure resize fits cleanly after fonts/layout stabilize
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver?.disconnect();
      pickupMarkerRef.current?.remove();
      dropMarkerRef.current?.remove();
      vehicleMarkerRef.current?.remove();
      userGpsMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Sync route polyline and origin/destination markers when route changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    pickupMarkerRef.current?.setLngLat(origin);
    dropMarkerRef.current?.setLngLat(destination);
    if (pickupLabelElRef.current) pickupLabelElRef.current.textContent = pickupLabel;
    if (dropLabelElRef.current) dropLabelElRef.current.textContent = dropLabel;

    if (mapReady && map.isStyleLoaded()) {
      syncRouteLayers(map);
      fitRouteBounds();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coordinates, origin[0], origin[1], destination[0], destination[1], pickupLabel, dropLabel, mapReady]);

  // 3. Update live moving vehicle marker position & inner bearing rotation safely
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (mapReady && map.isStyleLoaded()) {
      syncRouteLayers(map);
    }

    vehicleMarkerRef.current?.setLngLat(vehiclePoint);
    if (vehicleInnerRef.current) {
      vehicleInnerRef.current.style.transform = `rotate(${Math.round(bearing)}deg)`;
    }

    if (followDriver && isRideActive) {
      map.easeTo({
        center: vehiclePoint,
        zoom: 14.8,
        duration: 700,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, liveVehiclePoint?.[0], liveVehiclePoint?.[1], followDriver, isRideActive]);

  // Upgrade map style to Ola Maps vector tiles once key arrives on whitelisted domain
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !olaMapsKey) return;
    const isVercelDomain =
      typeof window !== 'undefined' && window.location.hostname.includes('portex-theta.vercel.app');
    if (isVercelDomain && fallbackStageRef.current !== 0) {
      fallbackStageRef.current = 0;
      try {
        map.setStyle(
          `https://api.olamaps.io/tiles/vector/v1/styles/default-dark-standard/style.json?api_key=${olaMapsKey}`
        );
      } catch {}
    }
  }, [olaMapsKey]);

  // Live Blue User GPS Marker (only rendered when browser/device grants real location)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!userGpsPoint) {
      userGpsMarkerRef.current?.remove();
      userGpsMarkerRef.current = null;
      return;
    }

    if (!userGpsMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'relative flex items-center justify-center pointer-events-none';
      el.innerHTML = `
        <div class="w-9 h-9 rounded-full bg-blue-500/30 animate-ping absolute"></div>
        <div class="w-4 h-4 rounded-full bg-blue-500 border-2 border-white shadow-lg shadow-blue-500/70"></div>
      `;
      userGpsMarkerRef.current = new Marker({ element: el, anchor: 'center' })
        .setLngLat(userGpsPoint)
        .addTo(map);
    } else {
      userGpsMarkerRef.current.setLngLat(userGpsPoint);
    }
  }, [userGpsPoint]);

  // 4. Focus on a clicked turn instruction intersection
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoint) return;
    setFollowDriver(false);
    map.flyTo({
      center: focusPoint,
      zoom: 15.8,
      pitch: 45,
      duration: 900,
    });
  }, [focusPoint]);

  return (
    <div className={`relative w-full ${heightClass} bg-[#090b10] rounded-3xl overflow-hidden border-2 border-zinc-800 shadow-2xl`}>
      <div ref={containerRef} className="w-full h-full" />

      {/* Top Left Attribution & Engine Pill */}
      <div className="absolute top-3 left-3 z-10 bg-black/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-indigo-500/35 flex items-center gap-2 max-w-[calc(100%-80px)]">
        <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
        <span className="text-[10px] font-black text-sky-300 truncate">
          {providerBadge}
        </span>
        <span className="text-[9px] font-mono text-zinc-400 border-l border-zinc-700 pl-2 hidden sm:inline">
          {olaMapsKey ? 'Ola Auth Active' : 'Routing Active'}
        </span>
      </div>

      {/* Top Right Map Controls */}
      <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          className="w-8 h-8 rounded-xl bg-black/85 hover:bg-zinc-900 text-white border border-zinc-700 flex items-center justify-center shadow-md cursor-pointer"
          title="Zoom In"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          className="w-8 h-8 rounded-xl bg-black/85 hover:bg-zinc-900 text-white border border-zinc-700 flex items-center justify-center shadow-md cursor-pointer"
          title="Zoom Out"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setFollowDriver(false);
            fitRouteBounds();
          }}
          className="w-8 h-8 rounded-xl bg-black/85 hover:bg-zinc-900 text-sky-400 border border-indigo-500/40 flex items-center justify-center shadow-md cursor-pointer"
          title="Fit Entire Route"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setFollowDriver(!followDriver)}
          className={`w-8 h-8 rounded-xl border flex items-center justify-center shadow-md cursor-pointer transition-colors ${
            followDriver
              ? 'bg-gradient-to-r from-indigo-600 to-teal-500 text-white border-indigo-300'
              : 'bg-black/85 hover:bg-zinc-900 text-zinc-300 border-zinc-700'
          }`}
          title={followDriver ? 'Following Vehicle' : 'Follow Driver Vehicle'}
        >
          <LocateFixed className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Bottom Right GPS Coordinates Pill */}
      <div className="absolute bottom-3 right-3 z-10 bg-black/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-zinc-800 text-[10px] font-mono text-zinc-300 flex items-center gap-2 pointer-events-none">
        <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
        <span>
          {vehiclePoint[1].toFixed(4)}&deg;N, {vehiclePoint[0].toFixed(4)}&deg;E
        </span>
        <span className="text-zinc-600">&bull;</span>
        <span className="text-sky-400 font-bold">{Math.round(bearing)}&deg;</span>
      </div>
    </div>
  );
}
