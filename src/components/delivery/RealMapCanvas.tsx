'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  LngLatBounds,
  setWorkerUrl,
  type EaseToOptions,
  type GeoJSONSource,
  type PaddingOptions,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LocateFixed, Maximize2, Minus, Plus, Radio } from 'lucide-react';
import { bearingAlongRoute, interpolateAlongRoute } from '@/lib/utils/routeGeometry';

export type MapTheme = 'light' | 'dark';

// Crisp OpenFreeMap vector street maps (zero API key watermark). Liberty mirrors Google Maps' daytime look.
const OPENFREEMAP_STYLES: Record<MapTheme, string> = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/liberty',
};

// Official Ola Maps vector styles, usable only from the domain the tile key is locked to
const OLA_TILE_DOMAIN = 'portex-theta.vercel.app';
const OLA_MAP_STYLES: Record<MapTheme, string> = {
  dark: 'default-dark-standard',
  light: 'default-light-standard',
};

const OVERVIEW_PITCH = 30;
const OVERVIEW_PADDING = { top: 65, bottom: 65, left: 55, right: 55 };
const NO_PADDING: PaddingOptions = { top: 0, bottom: 0, left: 0, right: 0 };

// Google Maps-style guidance camera: tilted, heading-up and close enough to read individual streets
const NAVIGATION_PITCH = 58;
const NAVIGATION_PADDING_RATIO = 0.3;

// Camera target for guidance; its padding is always a full inset so it can be eased or jumped to alike
type NavigationCamera = Omit<EaseToOptions, 'padding'> & { padding: PaddingOptions };

function buildOsmRasterFallbackStyle(theme: MapTheme): StyleSpecification {
  return {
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
        paint:
          theme === 'dark'
            ? { 'raster-brightness-max': 0.55, 'raster-saturation': -0.45, 'raster-contrast': 0.2 }
            : { 'raster-saturation': -0.25 },
      },
    ],
  };
}

interface RoutePalette {
  haloColor: string;
  haloWidth: number;
  haloOpacity: number;
  haloBlur: number;
  lineColor: string;
  lineWidth: number;
  lineOpacity: number;
  traveledColor: string;
  traveledWidth: number;
}

// Overview keeps the indigo/teal glow; guidance switches to Google's blue route on a white casing
// with the distance already driven drawn in grey.
type RoutePaletteKey = 'overview' | 'navigationLight' | 'navigationDark';
const ROUTE_PALETTES: Record<RoutePaletteKey, RoutePalette> = {
  overview: {
    haloColor: '#4f46e5',
    haloWidth: 12,
    haloOpacity: 0.28,
    haloBlur: 4,
    lineColor: '#38bdf8',
    lineWidth: 5,
    lineOpacity: 0.96,
    traveledColor: '#10b981',
    traveledWidth: 6,
  },
  navigationLight: {
    haloColor: '#ffffff',
    haloWidth: 13,
    haloOpacity: 0.9,
    haloBlur: 0,
    lineColor: '#1a73e8',
    lineWidth: 9,
    lineOpacity: 1,
    traveledColor: '#bdc1c6',
    traveledWidth: 9,
  },
  navigationDark: {
    haloColor: '#ffffff',
    haloWidth: 13,
    haloOpacity: 0.5,
    haloBlur: 0,
    lineColor: '#7cacf8',
    lineWidth: 9,
    lineOpacity: 1,
    traveledColor: '#5f6368',
    traveledWidth: 9,
  },
};

/** Google-style auto zoom: the view tightens as the next turn gets closer and relaxes on long straights. */
function navigationZoom(distanceToTurnMeters: number): number {
  if (distanceToTurnMeters < 180) return 17.6;
  if (distanceToTurnMeters < 700) return 17.1;
  return 16.5;
}

function angleDifference(a: number, b: number): number {
  return Math.abs((((a - b) + 540) % 360) - 180);
}

function setMarkerVisible(marker: Marker | null, visible: boolean) {
  marker?.getElement().style.setProperty('display', visible ? '' : 'none');
}

const isOlaTileDomain = () =>
  typeof window !== 'undefined' && window.location.hostname.includes(OLA_TILE_DOMAIN);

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
  /** Google Maps-style guidance camera: tilts, rotates and zooms in on the vehicle, then follows it. */
  navigation?: { distanceToNextTurnMeters: number } | null;
  /** Live GPS heading in degrees clockwise from north; falls back to the route's own bearing. */
  vehicleHeading?: number | null;
  /** Palette of the base map. Defaults to the dark street style. */
  theme?: MapTheme;
  /** Panels floated above the map (navigation HUD, route action bar). */
  children?: React.ReactNode;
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
  navigation = null,
  vehicleHeading = null,
  theme = 'dark',
  children,
}: RealMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pickupMarkerRef = useRef<Marker | null>(null);
  const pickupLabelElRef = useRef<HTMLDivElement | null>(null);
  const dropMarkerRef = useRef<Marker | null>(null);
  const dropLabelElRef = useRef<HTMLDivElement | null>(null);
  const navDestMarkerRef = useRef<Marker | null>(null);
  const navDestLabelElRef = useRef<HTMLElement | null>(null);
  const vehicleMarkerRef = useRef<Marker | null>(null);
  const vehicleInnerRef = useRef<HTMLDivElement | null>(null);
  const userGpsMarkerRef = useRef<Marker | null>(null);
  const compassNeedleRef = useRef<HTMLDivElement | null>(null);
  const fallbackStageRef = useRef<number>(0);
  const appliedThemeRef = useRef<MapTheme>(theme);
  const navCameraPrimedRef = useRef(false);
  const wasNavigatingRef = useRef(false);
  const olaKeyRef = useRef<string>(olaMapsKey);
  olaKeyRef.current = olaMapsKey;

  const [followDriver, setFollowDriver] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [headingUp, setHeadingUp] = useState(true);

  const navigating = Boolean(navigation);
  const distanceToTurnMeters = navigation?.distanceToNextTurnMeters ?? Infinity;

  const activeCoords = coordinates.length >= 2 ? coordinates : [origin, destination];
  const { point: interpolatedPoint, traveledCoords, bearing } = interpolateAlongRoute(activeCoords, progress);
  const vehiclePoint: [number, number] =
    liveVehiclePoint && Number.isFinite(liveVehiclePoint[0]) && Number.isFinite(liveVehiclePoint[1])
      ? liveVehiclePoint
      : interpolatedPoint;
  const [vehicleLng, vehicleLat] = vehiclePoint;

  // Direction of travel for the guidance camera and the vehicle arrow
  const routeBearing = useMemo(
    () => bearingAlongRoute(activeCoords, vehiclePoint),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeCoords, vehicleLng, vehicleLat]
  );
  // A GPS heading is only trusted while it broadly agrees with the route, so a spinning compass at
  // standstill cannot swing the view away from the road ahead.
  const gpsHeading =
    typeof vehicleHeading === 'number' &&
    Number.isFinite(vehicleHeading) &&
    angleDifference(vehicleHeading, routeBearing) < 100
      ? vehicleHeading
      : null;
  const navigationBearing = headingUp ? (gpsHeading ?? routeBearing) : 0;
  const navZoom = navigationZoom(distanceToTurnMeters);
  const paletteKey: RoutePaletteKey = navigating
    ? theme === 'light'
      ? 'navigationLight'
      : 'navigationDark'
    : 'overview';

  // Entering guidance always re-centers on the vehicle; leaving it hands the map back to the driver
  const [guidanceTracked, setGuidanceTracked] = useState(navigating);
  if (guidanceTracked !== navigating) {
    setGuidanceTracked(navigating);
    setFollowDriver(navigating);
    if (navigating) setHeadingUp(true);
  }

  // Refs to keep event listeners (load / style.load / resize) synchronized with latest route state
  const latestRouteRef = useRef({
    activeCoords,
    traveledCoords,
    origin,
    destination,
    navigating,
    navigationBearing,
    navZoom,
    vehiclePoint,
    theme,
    followDriver,
    paletteKey,
  });
  latestRouteRef.current = {
    activeCoords,
    traveledCoords,
    origin,
    destination,
    navigating,
    navigationBearing,
    navZoom,
    vehiclePoint,
    theme,
    followDriver,
    paletteKey,
  };

  const olaStyleUrl = () => {
    const styleId = OLA_MAP_STYLES[latestRouteRef.current.theme];
    return `https://api.olamaps.io/tiles/vector/v1/styles/${styleId}/style.json?api_key=${olaKeyRef.current}`;
  };

  // Re-paint the route line whenever the mode (overview / guidance) or theme changes
  const applyRoutePaint = (map: MapLibreMap) => {
    if (!map.getLayer('route-line')) return;
    const palette = ROUTE_PALETTES[latestRouteRef.current.paletteKey];
    map.setPaintProperty('route-halo', 'line-color', palette.haloColor);
    map.setPaintProperty('route-halo', 'line-width', palette.haloWidth);
    map.setPaintProperty('route-halo', 'line-opacity', palette.haloOpacity);
    map.setPaintProperty('route-halo', 'line-blur', palette.haloBlur);
    map.setPaintProperty('route-line', 'line-color', palette.lineColor);
    map.setPaintProperty('route-line', 'line-width', palette.lineWidth);
    map.setPaintProperty('route-line', 'line-opacity', palette.lineOpacity);
    map.setPaintProperty('route-traveled-line', 'line-color', palette.traveledColor);
    map.setPaintProperty('route-traveled-line', 'line-width', palette.traveledWidth);
  };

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

      applyRoutePaint(map);
    } catch {
      // Style may be mid-swap
    }
  };

  // Bounds around the whole route, with a safe minimum span so identical points don't zoom awkwardly
  const routeBounds = () => {
    const { activeCoords: coords, origin: orig, destination: dest } = latestRouteRef.current;
    if (coords.length === 0) return null;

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

    return bounds;
  };

  const fitRouteBounds = () => {
    const map = mapRef.current;
    const bounds = routeBounds();
    if (!map || !bounds) return;
    map.fitBounds(bounds, {
      padding: OVERVIEW_PADDING,
      duration: 750,
      maxZoom: 15,
    });
  };

  // Leave the guidance camera (tilt, rotation, offset) and frame the whole route in one motion
  const returnToOverview = () => {
    const map = mapRef.current;
    const bounds = routeBounds();
    if (!map || !bounds) return;

    const framed = map.cameraForBounds(bounds, {
      padding: OVERVIEW_PADDING,
      maxZoom: 15,
      absolutePadding: true,
    });
    if (!framed) {
      fitRouteBounds();
      return;
    }
    map.easeTo({
      center: framed.center,
      zoom: framed.zoom,
      bearing: 0,
      pitch: OVERVIEW_PITCH,
      padding: NO_PADDING,
      duration: 1000,
    });
  };

  // Guidance camera: the vehicle sits in the lower third of the map, leaving the road ahead visible
  const navigationCamera = (map: MapLibreMap): NavigationCamera => {
    const {
      navigationBearing: navBearing,
      navZoom: zoom,
      vehiclePoint: point,
    } = latestRouteRef.current;
    return {
      center: point,
      bearing: navBearing,
      pitch: NAVIGATION_PITCH,
      zoom,
      padding: {
        top: Math.round(map.getContainer().clientHeight * NAVIGATION_PADDING_RATIO),
        bottom: 0,
        left: 0,
        right: 0,
      },
    };
  };

  // Show the Google-style pin + navigation arrow while guiding, the dot markers otherwise
  const syncNavigationMarkers = (guiding: boolean) => {
    setMarkerVisible(pickupMarkerRef.current, !guiding);
    setMarkerVisible(dropMarkerRef.current, !guiding);
    setMarkerVisible(navDestMarkerRef.current, guiding);
    setMarkerVisible(userGpsMarkerRef.current, !guiding);
    vehicleMarkerRef.current
      ?.getElement()
      .querySelectorAll<HTMLElement>('[data-vehicle-variant]')
      .forEach(el => {
        const isNavigationArrow = el.dataset.vehicleVariant === 'navigation';
        el.style.display = isNavigationArrow === guiding ? '' : 'none';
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

    const shouldTryOlaInitially = Boolean(olaMapsKey) && (useOlaTiles || isOlaTileDomain());

    const initialStyle: string | StyleSpecification = shouldTryOlaInitially
      ? olaStyleUrl()
      : OPENFREEMAP_STYLES[theme];

    if (!shouldTryOlaInitially) {
      fallbackStageRef.current = 1;
    }
    appliedThemeRef.current = theme;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: initialStyle,
      center: origin,
      zoom: 12.8,
      pitch: OVERVIEW_PITCH,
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

    const onStyleReady = () => {
      map.resize();
      setMapReady(true);
      syncRouteLayers(map);
      // A guidance camera survives style swaps; only the overview re-frames the route
      if (!latestRouteRef.current.navigating) fitRouteBounds();
    };

    map.on('load', onStyleReady);
    map.on('style.load', onStyleReady);

    map.on('error', (e: any) => {
      const msg = String(e?.error?.message || '').toLowerCase();
      const status = e?.error?.status;
      const isFatalStyleOrWorker = status === 401 || status === 403 || msg.includes('worker');

      if (fallbackStageRef.current === 0 && isFatalStyleOrWorker) {
        fallbackStageRef.current = 1;
        appliedThemeRef.current = latestRouteRef.current.theme;
        try {
          map.setStyle(OPENFREEMAP_STYLES[latestRouteRef.current.theme]);
        } catch {
          // ignore
        }
      } else if (fallbackStageRef.current === 1 && msg.includes('worker')) {
        fallbackStageRef.current = 2;
        try {
          map.setStyle(buildOsmRasterFallbackStyle(latestRouteRef.current.theme));
        } catch {
          // ignore
        }
      }
    });

    // Letting go of the map in guidance mode pauses following, like Google Maps' "recenter" flow
    map.on('dragstart', () => {
      if (latestRouteRef.current.navigating) setFollowDriver(false);
    });

    // Keep the compass needle pointing at true north while the view rotates
    map.on('rotate', () => {
      if (compassNeedleRef.current) {
        compassNeedleRef.current.style.transform = `rotate(${-map.getBearing()}deg)`;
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

    // Destination pin for guidance mode
    const navDestEl = document.createElement('div');
    navDestEl.className = 'pointer-events-none';
    navDestEl.innerHTML = `
      <div class="relative">
        <svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44" style="filter:drop-shadow(0 3px 4px rgba(0,0,0,0.35))">
          <path d="M17 42 C17 42 3 27.5 3 15.5 C3 7.5 9.3 1.5 17 1.5 C24.7 1.5 31 7.5 31 15.5 C31 27.5 17 42 17 42 Z" fill="#ea4335" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"></path>
          <circle cx="17" cy="15.5" r="5" fill="#ffffff"></circle>
        </svg>
        <div data-nav-dest-label class="absolute left-full bottom-[24px] ml-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#202124] text-slate-800 dark:text-zinc-100 text-[10px] font-semibold whitespace-nowrap shadow-md"></div>
      </div>
    `;
    navDestLabelElRef.current = navDestEl.querySelector<HTMLElement>('[data-nav-dest-label]');
    navDestMarkerRef.current = new Marker({ element: navDestEl, anchor: 'bottom' })
      .setLngLat(destination)
      .addTo(map);

    // Live Moving Vehicle Marker (outer container owned by MapLibre for XY position; inner div handles bearing rotation)
    const vehEl = document.createElement('div');
    vehEl.className = 'relative flex items-center justify-center pointer-events-none';
    const vehInner = document.createElement('div');
    vehInner.className = 'relative flex items-center justify-center transition-transform duration-300';
    vehInner.innerHTML = `
      <div data-vehicle-variant="overview" class="relative flex items-center justify-center">
        <div class="w-9 h-9 rounded-full bg-indigo-600/25 animate-ping absolute"></div>
        <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-600 to-teal-500 border-2 border-white shadow-xl flex items-center justify-center text-white">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5">
            <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
          </svg>
        </div>
      </div>
      <div data-vehicle-variant="navigation" class="relative flex items-center justify-center" style="display:none">
        <div class="w-14 h-14 rounded-full bg-blue-500/25 animate-ping absolute"></div>
        <svg xmlns="http://www.w3.org/2000/svg" width="42" height="42" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.35))">
          <path d="M12 2.4 L20.6 21.4 L12 17 L3.4 21.4 Z" fill="#4285f4" stroke="#ffffff" stroke-width="1.7" stroke-linejoin="round"></path>
        </svg>
      </div>
    `;
    vehEl.appendChild(vehInner);
    vehicleInnerRef.current = vehInner;
    vehicleMarkerRef.current = new Marker({ element: vehEl, anchor: 'center' })
      .setLngLat(vehiclePoint)
      .addTo(map);
    syncNavigationMarkers(navigating);

    // Ensure resize fits cleanly after fonts/layout stabilize
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
            // The lower-third offset is measured in pixels, so re-pin the vehicle after layout changes
            if (latestRouteRef.current.navigating && latestRouteRef.current.followDriver) {
              map.jumpTo(navigationCamera(map));
            }
          })
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver?.disconnect();
      pickupMarkerRef.current?.remove();
      dropMarkerRef.current?.remove();
      navDestMarkerRef.current?.remove();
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
    navDestMarkerRef.current?.setLngLat(destination);
    if (pickupLabelElRef.current) pickupLabelElRef.current.textContent = pickupLabel;
    if (dropLabelElRef.current) dropLabelElRef.current.textContent = dropLabel;
    if (navDestLabelElRef.current) navDestLabelElRef.current.textContent = dropLabel;

    if (mapReady && map.isStyleLoaded()) {
      syncRouteLayers(map);
      if (!navigating) fitRouteBounds();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coordinates, origin[0], origin[1], destination[0], destination[1], pickupLabel, dropLabel, mapReady, navigating]);

  // 3. Update live moving vehicle marker position & inner bearing rotation safely
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (mapReady && map.isStyleLoaded()) {
      syncRouteLayers(map);
    }

    vehicleMarkerRef.current?.setLngLat(vehiclePoint);
    if (vehicleInnerRef.current) {
      const heading = navigating ? (gpsHeading ?? routeBearing) : bearing;
      vehicleInnerRef.current.style.transform = `rotate(${Math.round(heading)}deg)`;
    }

    if (!navigating && followDriver && isRideActive) {
      map.easeTo({
        center: vehiclePoint,
        zoom: 14.8,
        duration: 700,
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, vehicleLng, vehicleLat, followDriver, isRideActive, navigating, routeBearing, gpsHeading]);

  // 4. Guidance camera: follow the vehicle with a close, tilted, heading-up view
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !navigating || !followDriver) return;

    map.easeTo({ ...navigationCamera(map), duration: navCameraPrimedRef.current ? 900 : 1400 });
    navCameraPrimedRef.current = true;
  }, [navigating, mapReady, followDriver, vehicleLng, vehicleLat, navigationBearing, navZoom]);

  // 5. Switch markers, route styling and camera whenever guidance starts or stops
  useEffect(() => {
    const map = mapRef.current;
    const stoppedGuidance = wasNavigatingRef.current && !navigating;
    wasNavigatingRef.current = navigating;

    if (!map) return;
    syncNavigationMarkers(navigating);
    if (map.isStyleLoaded()) applyRoutePaint(map);
    if (stoppedGuidance) {
      navCameraPrimedRef.current = false;
      if (mapReady) returnToOverview();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigating, mapReady]);

  // Upgrade map style to Ola Maps vector tiles once key arrives on whitelisted domain
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !olaMapsKey) return;
    if (isOlaTileDomain() && fallbackStageRef.current !== 0) {
      fallbackStageRef.current = 0;
      appliedThemeRef.current = latestRouteRef.current.theme;
      try {
        map.setStyle(olaStyleUrl());
      } catch {}
    }
  }, [olaMapsKey]);

  // Swap the base map when the app theme flips so the ride map never clashes with the page
  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedThemeRef.current === theme) return;

    const useOlaTilesNow = isOlaTileDomain() && Boolean(olaKeyRef.current);
    fallbackStageRef.current = useOlaTilesNow ? 0 : 1;
    appliedThemeRef.current = theme;
    try {
      map.setStyle(useOlaTilesNow ? olaStyleUrl() : OPENFREEMAP_STYLES[theme]);
    } catch {
      // ignore
    }
  }, [theme]);

  // Re-apply the route palette if the theme changes while guiding
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    applyRoutePaint(map);
  }, [paletteKey, mapReady]);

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
    // The navigation arrow already carries the GPS position while guiding
    setMarkerVisible(userGpsMarkerRef.current, !navigating);
  }, [userGpsPoint, navigating]);

  // 6. Focus on a clicked turn instruction intersection
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoint) return;
    setFollowDriver(false);
    map.flyTo({
      center: focusPoint,
      zoom: navigating ? 16.8 : 15.8,
      pitch: navigating ? NAVIGATION_PITCH : 45,
      duration: 900,
    });
  }, [focusPoint, navigating]);

  const hasOverlay = React.Children.count(children) > 0;

  return (
    <div className={`relative w-full ${heightClass} bg-[#090b10] rounded-3xl overflow-hidden border-2 border-zinc-800 shadow-2xl`}>
      <div ref={containerRef} className="w-full h-full" />

      {navigating ? (
        <>
          {/* Compass: tap to switch between heading-up and north-up */}
          <button
            type="button"
            onClick={() => setHeadingUp(value => !value)}
            className="absolute top-3 right-3 z-30 w-10 h-10 rounded-full bg-white dark:bg-[#202124] border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shadow-lg cursor-pointer"
            title={headingUp ? 'Switch to north-up view' : 'Switch to heading-up view'}
            aria-label={headingUp ? 'Switch to north-up view' : 'Switch to heading-up view'}
          >
            <div ref={compassNeedleRef} className="transition-transform duration-200">
              <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24">
                <path d="M12 2 L15.5 12 L8.5 12 Z" fill="#ea4335"></path>
                <path d="M12 22 L15.5 12 L8.5 12 Z" fill="#9aa0a6"></path>
              </svg>
            </div>
          </button>

          {/* Recenter: appears once the driver has panned the map away from the vehicle */}
          {!followDriver && (
            <button
              type="button"
              onClick={() => {
                setHeadingUp(true);
                setFollowDriver(true);
              }}
              className="absolute top-16 right-3 z-30 w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-lg cursor-pointer"
              title="Recenter on vehicle"
              aria-label="Recenter on vehicle"
            >
              <LocateFixed className="w-5 h-5" />
            </button>
          )}
        </>
      ) : (
        <>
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

          {/* Bottom Right GPS Coordinates Pill (yielded to any bottom overlay such as the Start bar) */}
          {!hasOverlay && (
            <div className="absolute bottom-3 right-3 z-10 bg-black/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-zinc-800 text-[10px] font-mono text-zinc-300 flex items-center gap-2 pointer-events-none">
              <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
              <span>
                {vehiclePoint[1].toFixed(4)}&deg;N, {vehiclePoint[0].toFixed(4)}&deg;E
              </span>
              <span className="text-zinc-600">&bull;</span>
              <span className="text-sky-400 font-bold">{Math.round(bearing)}&deg;</span>
            </div>
          )}
        </>
      )}

      {/* Floating panels supplied by the ride view (guidance HUD or route Start bar) */}
      {hasOverlay && <div className="absolute inset-0 z-20 pointer-events-none">{children}</div>}
    </div>
  );
}
