'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  LngLatBounds,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Maximize2, Plus, Minus, LocateFixed, Radio } from 'lucide-react';

const CARTO_DARK_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const OSM_RASTER_FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png'],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    },
  },
  layers: [
    {
      id: 'osm-dark-tiles',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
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
  isRideActive?: boolean;
  olaMapsKey?: string;
  useOlaTiles?: boolean;
  focusPoint?: [number, number] | null;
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
    return { point: [81.0065, 26.8505], traveledCoords: [], bearing: 0 };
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
  progress = 0.05,
  isRideActive = false,
  olaMapsKey = 'YGcLkBJNujR6EeuCt3GVT4TfvAJi1DlB8Upv6xdM',
  useOlaTiles = false,
  focusPoint = null,
  heightClass = 'h-[340px] sm:h-[440px]',
  providerBadge = 'OLA MAPS ENGINE',
}: RealMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pickupMarkerRef = useRef<Marker | null>(null);
  const dropMarkerRef = useRef<Marker | null>(null);
  const vehicleMarkerRef = useRef<Marker | null>(null);
  const vehicleElRef = useRef<HTMLDivElement | null>(null);
  const fallbackStageRef = useRef<number>(0);

  const [followDriver, setFollowDriver] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  const activeCoords = coordinates.length >= 2 ? coordinates : [origin, destination];
  const { point: vehiclePoint, traveledCoords, bearing } = interpolateAlongRoute(activeCoords, progress);

  // Helper to add or update route layers cleanly
  const syncRouteLayers = (map: MapLibreMap) => {
    if (!map.isStyleLoaded()) return;

    const fullGeoJson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: activeCoords,
      },
    };

    const traveledGeoJson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: traveledCoords.length >= 2 ? traveledCoords : [origin, origin],
      },
    };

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
          'line-color': '#f59e0b',
          'line-width': 12,
          'line-opacity': 0.25,
          'line-blur': 4,
        },
      });
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route-full',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#fbbf24',
          'line-width': 5,
          'line-opacity': 0.95,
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
  };

  // Fit bounds helper
  const fitRouteBounds = () => {
    const map = mapRef.current;
    if (!map || activeCoords.length === 0) return;
    const bounds = new LngLatBounds();
    activeCoords.forEach(c => bounds.extend(c));
    bounds.extend(origin);
    bounds.extend(destination);
    map.fitBounds(bounds, {
      padding: { top: 65, bottom: 65, left: 55, right: 55 },
      duration: 800,
      maxZoom: 15,
    });
  };

  // 1. Initialize MapLibre map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const isVercelDomain =
      typeof window !== 'undefined' && window.location.hostname.includes('portex-theta.vercel.app');
    const shouldTryOlaInitially = useOlaTiles || isVercelDomain;

    const initialStyle: string | StyleSpecification = shouldTryOlaInitially
      ? `https://api.olamaps.io/tiles/vector/v1/styles/default-dark-standard/style.json?api_key=${olaMapsKey}`
      : CARTO_DARK_STYLE;

    if (!shouldTryOlaInitially) {
      fallbackStageRef.current = 1;
    }

    const map = new MapLibreMap({
      container: containerRef.current,
      style: initialStyle,
      center: origin,
      zoom: 12.5,
      pitch: 32,
      attributionControl: false,
      transformRequest: (url: string) => {
        if (url.includes('api.olamaps.io') && !url.includes('api_key=')) {
          return {
            url: `${url}${url.includes('?') ? '&' : '?'}api_key=${olaMapsKey}`,
          };
        }
        return { url };
      },
    });

    mapRef.current = map;

    map.on('load', () => {
      setMapReady(true);
      syncRouteLayers(map);
      fitRouteBounds();
    });

    map.on('style.load', () => {
      setMapReady(true);
      syncRouteLayers(map);
    });

    map.on('error', (e: any) => {
      const status = e?.error?.status;
      // Switch cleanly from Ola -> Carto Dark -> OSM Raster if style/tiles fail auth or network
      if (fallbackStageRef.current === 0 && (status === 401 || status === 403 || !map.isStyleLoaded())) {
        fallbackStageRef.current = 1;
        try {
          map.setStyle(CARTO_DARK_STYLE);
        } catch {
          // ignore
        }
      } else if (fallbackStageRef.current === 1 && !map.isStyleLoaded()) {
        fallbackStageRef.current = 2;
        try {
          map.setStyle(OSM_RASTER_FALLBACK_STYLE);
        } catch {
          // ignore
        }
      }
    });

    // Create Pickup Marker
    const safePickup = pickupLabel.replace(/[<>]/g, '');
    const pickupEl = document.createElement('div');
    pickupEl.className = 'flex flex-col items-center pointer-events-none';
    pickupEl.innerHTML = `
      <div class="w-6 h-6 rounded-full bg-emerald-500 border-2 border-white shadow-lg shadow-emerald-500/50 flex items-center justify-center">
        <div class="w-2 h-2 rounded-full bg-white"></div>
      </div>
      <div class="mt-1 px-2 py-0.5 rounded-md bg-black/90 border border-emerald-500/70 text-emerald-400 text-[9px] font-black whitespace-nowrap shadow-md">
        ${safePickup}
      </div>
    `;
    pickupMarkerRef.current = new Marker({ element: pickupEl, anchor: 'top' })
      .setLngLat(origin)
      .addTo(map);

    // Create Drop Marker
    const safeDrop = dropLabel.replace(/[<>]/g, '');
    const dropEl = document.createElement('div');
    dropEl.className = 'flex flex-col items-center pointer-events-none';
    dropEl.innerHTML = `
      <div class="w-6 h-6 rounded-full bg-amber-500 border-2 border-white shadow-lg shadow-amber-500/50 flex items-center justify-center">
        <div class="w-2 h-2 rounded-full bg-white"></div>
      </div>
      <div class="mt-1 px-2 py-0.5 rounded-md bg-black/90 border border-amber-500/70 text-amber-400 text-[9px] font-black whitespace-nowrap shadow-md">
        ${safeDrop}
      </div>
    `;
    dropMarkerRef.current = new Marker({ element: dropEl, anchor: 'top' })
      .setLngLat(destination)
      .addTo(map);

    // Create Live Moving Vehicle Marker
    const vehEl = document.createElement('div');
    vehEl.className = 'relative flex items-center justify-center pointer-events-none transition-transform duration-300';
    vehEl.innerHTML = `
      <div class="w-9 h-9 rounded-full bg-amber-400/25 animate-ping absolute"></div>
      <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 to-yellow-400 border-2 border-white shadow-xl flex items-center justify-center text-black">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5">
          <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
        </svg>
      </div>
    `;
    vehicleElRef.current = vehEl;
    vehicleMarkerRef.current = new Marker({ element: vehEl, anchor: 'center' })
      .setLngLat(vehiclePoint)
      .addTo(map);

    return () => {
      pickupMarkerRef.current?.remove();
      dropMarkerRef.current?.remove();
      vehicleMarkerRef.current?.remove();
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

    if (mapReady && map.isStyleLoaded()) {
      syncRouteLayers(map);
      fitRouteBounds();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coordinates, origin[0], origin[1], destination[0], destination[1], mapReady]);

  // 3. Update live moving vehicle marker & rotation smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (mapReady && map.isStyleLoaded()) {
      syncRouteLayers(map);
    }

    vehicleMarkerRef.current?.setLngLat(vehiclePoint);
    if (vehicleElRef.current) {
      vehicleElRef.current.style.transform = `rotate(${Math.round(bearing)}deg)`;
    }

    if (followDriver && isRideActive) {
      map.easeTo({
        center: vehiclePoint,
        zoom: 14.8,
        duration: 700,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, followDriver, isRideActive]);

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
      <div className="absolute top-3 left-3 z-10 bg-black/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-amber-500/35 flex items-center gap-2 max-w-[calc(100%-80px)]">
        <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
        <span className="text-[10px] font-black text-amber-300 truncate">
          {providerBadge}
        </span>
        <span className="text-[9px] font-mono text-zinc-400 border-l border-zinc-700 pl-2 hidden sm:inline">
          Key: YGcL...6xdM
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
          className="w-8 h-8 rounded-xl bg-black/85 hover:bg-zinc-900 text-amber-400 border border-amber-500/40 flex items-center justify-center shadow-md cursor-pointer"
          title="Fit Entire Route"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setFollowDriver(!followDriver)}
          className={`w-8 h-8 rounded-xl border flex items-center justify-center shadow-md cursor-pointer transition-colors ${
            followDriver
              ? 'bg-amber-400 text-black border-amber-300'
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
        <span className="text-amber-400 font-bold">{Math.round(bearing)}&deg;</span>
      </div>
    </div>
  );
}
