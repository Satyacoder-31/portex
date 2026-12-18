'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  LngLatBounds,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { OlaPlaceItem } from '@/lib/server/olaMaps/placesService';
import type { ParsedOlaRoute } from '@/lib/server/olaMaps/routingService';
import type { MapGeofence, SavedMapPlace } from '@/lib/server/dataStore';
import { angleDifference, bearingAlongRoute, navigationZoom } from '@/lib/utils/routeGeometry';

const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const NAVIGATION_PITCH = 58;
const NAVIGATION_PADDING_RATIO = 0.3;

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
      id: 'osm-fallback',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

function createCirclePolygon(
  centerLng: number,
  centerLat: number,
  radiusMeters: number,
  steps = 64
): [number, number][] {
  const coords: [number, number][] = [];
  const earthRadius = 6371000;
  const latRad = (centerLat * Math.PI) / 180;
  const dLat = radiusMeters / earthRadius;
  const dLng = radiusMeters / (earthRadius * Math.cos(latRad));

  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    coords.push([
      centerLng + (dLng * Math.cos(theta) * 180) / Math.PI,
      centerLat + (dLat * Math.sin(theta) * 180) / Math.PI,
    ]);
  }
  return coords;
}

export interface FullInteractiveMapProps {
  tileApiKey: string;
  activeStyleId: string;
  is3DEnabled: boolean;
  showTrafficOverlay: boolean;
  showPois: boolean;
  showGeofences: boolean;
  center: [number, number]; // [lng, lat]
  zoom?: number;
  userLocation: { lat: number; lng: number; accuracy?: number } | null;
  driverPose: { lat: number; lng: number; heading?: number } | null;
  places: OlaPlaceItem[];
  savedPlaces: SavedMapPlace[];
  selectedPlace: OlaPlaceItem | null;
  clickedPin: { lat: number; lng: number; address?: string } | null;
  routes: ParsedOlaRoute[];
  activeRouteIdx: number;
  routeOrigin: [number, number] | null;
  routeDestination: [number, number] | null;
  routeWaypoints: [number, number][];
  geofences: MapGeofence[];
  categoryColor?: string;
  mapActionSignal?: { type: 'zoomIn' | 'zoomOut' | 'recenter' | 'north' | 'fitRoute' | 'flyTo'; target?: [number, number]; zoom?: number; nonce: number } | null;
  /** Google Maps-style guidance: tilted, heading-up and close to the vehicle, following the active route. */
  navigation?: { distanceToNextTurnMeters: number } | null;
  /** Destination name rendered next to the guidance pin. */
  destinationLabel?: string;
  onSelectPlace: (place: OlaPlaceItem) => void;
  onSelectSavedPlace?: (saved: SavedMapPlace) => void;
  onSelectRouteIndex: (idx: number) => void;
  onMapClickCoordinate: (lat: number, lng: number) => void;
  onViewportMoved: (lat: number, lng: number, zoom: number) => void;
}

export default function FullInteractiveMap({
  tileApiKey,
  activeStyleId,
  is3DEnabled,
  showTrafficOverlay,
  showPois,
  showGeofences,
  center,
  zoom = 13,
  userLocation,
  driverPose,
  places,
  savedPlaces,
  selectedPlace,
  clickedPin,
  routes,
  activeRouteIdx,
  routeOrigin,
  routeDestination,
  routeWaypoints,
  geofences,
  categoryColor = '#4f46e5',
  mapActionSignal,
  navigation = null,
  destinationLabel = '',
  onSelectPlace,
  onSelectRouteIndex,
  onMapClickCoordinate,
  onViewportMoved,
}: FullInteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const driverMarkerRef = useRef<Marker | null>(null);
  const driverInnerRef = useRef<HTMLDivElement | null>(null);
  const selectedMarkerRef = useRef<Marker | null>(null);
  const routeMarkersRef = useRef<Marker[]>([]);
  const fallbackStageRef = useRef<number>(0);
  const currentStyleIdRef = useRef<string>(activeStyleId);
  const tileKeyRef = useRef<string>(tileApiKey);
  tileKeyRef.current = tileApiKey;
  const appliedOlaStyleRef = useRef<string>('');

  const [styleReady, setStyleReady] = useState(false);
  const [followVehicle, setFollowVehicle] = useState(false);
  const [headingUp, setHeadingUp] = useState(true);

  const navigating = Boolean(navigation);
  const activeRoute = routes[activeRouteIdx];
  const navCoordinates = useMemo(() => activeRoute?.coordinates ?? [], [activeRoute]);
  const navVehicleLng = driverPose?.lng ?? navCoordinates[0]?.[0] ?? NaN;
  const navVehicleLat = driverPose?.lat ?? navCoordinates[0]?.[1] ?? NaN;
  const navVehiclePoint = useMemo<[number, number]>(
    () => [navVehicleLng, navVehicleLat],
    [navVehicleLng, navVehicleLat]
  );

  // Direction of travel for the guidance camera: the GPS heading when it agrees with the road,
  // otherwise the polyline's own bearing so a jittery compass cannot swing the view.
  const routeBearing = useMemo(
    () =>
      Number.isFinite(navVehicleLng) && Number.isFinite(navVehicleLat) && navCoordinates.length >= 2
        ? bearingAlongRoute(navCoordinates, navVehiclePoint)
        : 0,
    [navCoordinates, navVehicleLng, navVehicleLat, navVehiclePoint]
  );
  const gpsHeading =
    typeof driverPose?.heading === 'number' &&
    Number.isFinite(driverPose.heading) &&
    angleDifference(driverPose.heading, routeBearing) < 100
      ? driverPose.heading
      : null;
  const navigationBearing = headingUp ? (gpsHeading ?? routeBearing) : 0;
  const navZoom = navigationZoom(navigation?.distanceToNextTurnMeters ?? Infinity);

  // Entering guidance always re-centers on the vehicle; leaving hands the map back to the driver
  const [guidanceTracked, setGuidanceTracked] = useState(navigating);
  if (guidanceTracked !== navigating) {
    setGuidanceTracked(navigating);
    setFollowVehicle(navigating);
    if (navigating) setHeadingUp(true);
  }

  const latestPropsRef = useRef({
    places,
    savedPlaces,
    selectedPlace,
    routes,
    activeRouteIdx,
    navigating,
    showTrafficOverlay,
    showPois,
    showGeofences,
    geofences,
    categoryColor,
    onSelectPlace,
    onSelectRouteIndex,
    onMapClickCoordinate,
    onViewportMoved,
  });
  latestPropsRef.current = {
    places,
    savedPlaces,
    selectedPlace,
    routes,
    activeRouteIdx,
    navigating,
    showTrafficOverlay,
    showPois,
    showGeofences,
    geofences,
    categoryColor,
    onSelectPlace,
    onSelectRouteIndex,
    onMapClickCoordinate,
    onViewportMoved,
  };

  // Google-style guidance paint: blue route on a white casing, no glow and no alternatives.
  const applyNavigationPaint = (map: MapLibreMap) => {
    if (!map.getLayer('routes-active')) return;
    const guiding = latestPropsRef.current.navigating;
    try {
      map.setPaintProperty('routes-casing', 'line-opacity', guiding ? 0.9 : 0);
      map.setPaintProperty('routes-active-glow', 'line-opacity', guiding ? 0 : 0.25);
      map.setPaintProperty('routes-active', 'line-color', guiding ? '#4285f4' : '#3b82f6');
      map.setPaintProperty('routes-active', 'line-width', guiding ? 9 : 6);
      map.setLayoutProperty('routes-alt', 'visibility', guiding ? 'none' : 'visible');
      ['poi-clusters', 'poi-cluster-count', 'poi-points', 'poi-labels'].forEach(layer => {
        if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', guiding ? 'none' : 'visible');
      });
      ['geofences-fill', 'geofences-outline'].forEach(layer => {
        if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', guiding ? 'none' : 'visible');
      });
    } catch {
      // Style may be mid-swap
    }
  };

  const syncVehicleVariant = (guiding: boolean) => {
    const el = driverMarkerRef.current?.getElement();
    if (!el) return;
    el.querySelectorAll<HTMLElement>('[data-vehicle-variant]').forEach(variant => {
      const isNavigationArrow = variant.dataset.vehicleVariant === 'navigation';
      variant.style.display = isNavigationArrow === guiding ? '' : 'none';
    });
  };

  const syncAllLayers = (map: MapLibreMap) => {
    if (!map.isStyleLoaded()) return;

    const {
      places: curPlaces,
      savedPlaces: curSaved,
      selectedPlace: curSelected,
      routes: curRoutes,
      activeRouteIdx: curRouteIdx,
      showTrafficOverlay: curTraffic,
      showPois: curShowPois,
      showGeofences: curShowGeo,
      geofences: curGeofences,
      categoryColor: curColor,
    } = latestPropsRef.current;

    try {
      // 1. GEOFENCES POLYGONS
      const gfFeatures: GeoJSON.Feature<GeoJSON.Polygon>[] = curShowGeo
        ? curGeofences
            .filter(g => g.active)
            .map(g => ({
              type: 'Feature',
              properties: { id: g.id, name: g.name, zoneType: g.zoneType },
              geometry: {
                type: 'Polygon',
                coordinates: [createCirclePolygon(g.centerLng, g.centerLat, g.radiusMeters)],
              },
            }))
        : [];
      const gfData: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: gfFeatures };
      const gfSrc = map.getSource('geofences-src') as GeoJSONSource | undefined;
      if (gfSrc) {
        gfSrc.setData(gfData);
      } else {
        map.addSource('geofences-src', { type: 'geojson', data: gfData });
        map.addLayer({
          id: 'geofences-fill',
          type: 'fill',
          source: 'geofences-src',
          paint: {
            'fill-color': [
              'match',
              ['get', 'zoneType'],
              'RESTRICTED',
              '#ef4444',
              'DRIVER_ZONE',
              '#10b981',
              '#4f46e5',
            ],
            'fill-opacity': 0.14,
          },
        });
        map.addLayer({
          id: 'geofences-outline',
          type: 'line',
          source: 'geofences-src',
          paint: {
            'line-color': [
              'match',
              ['get', 'zoneType'],
              'RESTRICTED',
              '#ef4444',
              'DRIVER_ZONE',
              '#10b981',
              '#4f46e5',
            ],
            'line-width': 2,
            'line-dasharray': [3, 2],
          },
        });
      }

      // 2. ROUTES & ALTERNATIVES
      const routeFeatures: GeoJSON.Feature<GeoJSON.LineString>[] = curRoutes.map((r, i) => ({
        type: 'Feature',
        properties: { routeIdx: i, isActive: i === curRouteIdx ? 1 : 0 },
        geometry: { type: 'LineString', coordinates: r.coordinates },
      }));
      const routesData: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: routeFeatures };
      const routeSrc = map.getSource('routes-src') as GeoJSONSource | undefined;
      if (routeSrc) {
        routeSrc.setData(routesData);
      } else {
        map.addSource('routes-src', { type: 'geojson', data: routesData });
        map.addLayer({
          id: 'routes-alt',
          type: 'line',
          source: 'routes-src',
          filter: ['==', ['get', 'isActive'], 0],
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#64748b', 'line-width': 5, 'line-opacity': 0.72 },
        });
        map.addLayer({
          id: 'routes-casing',
          type: 'line',
          source: 'routes-src',
          filter: ['==', ['get', 'isActive'], 1],
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#ffffff', 'line-width': 13, 'line-opacity': 0 },
        });
        map.addLayer({
          id: 'routes-active-glow',
          type: 'line',
          source: 'routes-src',
          filter: ['==', ['get', 'isActive'], 1],
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#3b82f6', 'line-width': 12, 'line-opacity': 0.25, 'line-blur': 3 },
        });
        map.addLayer({
          id: 'routes-active',
          type: 'line',
          source: 'routes-src',
          filter: ['==', ['get', 'isActive'], 1],
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#3b82f6', 'line-width': 6, 'line-opacity': 0.96 },
        });
      }

      // 3. TRAFFIC CONGESTION OVERLAY SEGMENTS (real travel_advisory only)
      const activeRoute = curRoutes[curRouteIdx];
      const trafficFeatures: GeoJSON.Feature<GeoJSON.LineString>[] =
        curTraffic && activeRoute?.trafficSegments?.length
          ? activeRoute.trafficSegments.map(seg => ({
              type: 'Feature',
              properties: { level: seg.level },
              geometry: { type: 'LineString', coordinates: seg.coordinates },
            }))
          : [];
      const trafficData: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: trafficFeatures,
      };
      const trafficSrc = map.getSource('traffic-src') as GeoJSONSource | undefined;
      if (trafficSrc) {
        trafficSrc.setData(trafficData);
      } else {
        map.addSource('traffic-src', { type: 'geojson', data: trafficData });
        map.addLayer({
          id: 'traffic-overlay',
          type: 'line',
          source: 'traffic-src',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': [
              'match',
              ['get', 'level'],
              0,
              '#10b981', // Green low
              1,
              '#f97316', // Orange moderate
              2,
              '#ef4444', // Red heavy
              3,
              '#991b1b', // Dark red severe
              '#10b981',
            ],
            'line-width': 5,
            'line-opacity': 0.95,
          },
        });
      }

      // 4. CLUSTERED POI & SAVED PLACES MARKERS
      const poiFeatures: GeoJSON.Feature<GeoJSON.Point>[] = curShowPois
        ? [
            ...curPlaces
              .filter(p => typeof p.lat === 'number' && typeof p.lng === 'number')
              .map(p => ({
                type: 'Feature' as const,
                properties: {
                  placeId: p.placeId,
                  name: p.name,
                  category: p.primaryCategory,
                  color: curSelected?.placeId === p.placeId ? '#38bdf8' : curColor,
                  isSelected: curSelected?.placeId === p.placeId ? 1 : 0,
                  isSaved: 0,
                },
                geometry: { type: 'Point' as const, coordinates: [p.lng as number, p.lat as number] },
              })),
            ...curSaved.map(sp => ({
              type: 'Feature' as const,
              properties: {
                placeId: sp.placeId || sp.id,
                name: `${sp.label}: ${sp.name}`,
                category: sp.label,
                color: '#10b981',
                isSelected: 0,
                isSaved: 1,
              },
              geometry: { type: 'Point' as const, coordinates: [sp.lng, sp.lat] },
            })),
          ]
        : [];

      const poiData: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: poiFeatures };
      const poiSrc = map.getSource('pois-src') as GeoJSONSource | undefined;
      if (poiSrc) {
        poiSrc.setData(poiData);
      } else {
        map.addSource('pois-src', {
          type: 'geojson',
          data: poiData,
          cluster: true,
          clusterMaxZoom: 15,
          clusterRadius: 48,
        });

        map.addLayer({
          id: 'poi-clusters',
          type: 'circle',
          source: 'pois-src',
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': ['step', ['get', 'point_count'], '#4f46e5', 6, '#3b82f6', 15, '#ec4899'],
            'circle-radius': ['step', ['get', 'point_count'], 16, 6, 20, 15, 24],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#ffffff',
          },
        });

        map.addLayer({
          id: 'poi-cluster-count',
          type: 'symbol',
          source: 'pois-src',
          filter: ['has', 'point_count'],
          layout: {
            'text-field': '{point_count_abbreviated}',
            'text-size': 12,
          },
          paint: { 'text-color': '#000000' },
        });

        map.addLayer({
          id: 'poi-points',
          type: 'circle',
          source: 'pois-src',
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-radius': ['case', ['==', ['get', 'isSelected'], 1], 11, 7.5],
            'circle-color': ['get', 'color'],
            'circle-stroke-width': ['case', ['==', ['get', 'isSelected'], 1], 3, 2],
            'circle-stroke-color': '#ffffff',
          },
        });

        map.addLayer({
          id: 'poi-labels',
          type: 'symbol',
          source: 'pois-src',
          filter: ['!', ['has', 'point_count']],
          layout: {
            'text-field': ['get', 'name'],
            'text-size': 11,
            'text-offset': [0, 1.35],
            'text-anchor': 'top',
            'text-max-width': 12,
          },
          paint: {
            'text-color': '#ffffff',
            'text-halo-color': '#0B1424',
            'text-halo-width': 1.5,
          },
        });
      }
      applyNavigationPaint(map);
    } catch {
      // ignore style transition errors
    }
  };

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    try {
      setWorkerUrl('/maplibre-gl-worker.mjs');
    } catch {
      // ignore
    }

    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    const olaStyleUrl = `https://api.olamaps.io/tiles/vector/v1/styles/${activeStyleId}/style.json?api_key=${tileApiKey}`;
    const initialStyle: string | StyleSpecification =
      !isLocalhost && tileApiKey ? olaStyleUrl : OPENFREEMAP_DARK_STYLE;

    if (isLocalhost || !tileApiKey) {
      fallbackStageRef.current = 1;
    } else {
      appliedOlaStyleRef.current = activeStyleId;
      fallbackStageRef.current = 0;
    }

    const map = new MapLibreMap({
      container: containerRef.current,
      style: initialStyle,
      center,
      zoom,
      pitch: is3DEnabled ? 48 : 0,
      attributionControl: false,
      transformRequest: (url: string) => {
        const key = tileKeyRef.current;
        if (url.includes('api.olamaps.io') && key && !url.includes('api_key=')) {
          return { url: `${url}${url.includes('?') ? '&' : '?'}api_key=${key}` };
        }
        return { url };
      },
    });

    mapRef.current = map;

    map.on('load', () => {
      map.resize();
      setStyleReady(true);
      syncAllLayers(map);
    });

    map.on('style.load', () => {
      map.resize();
      setStyleReady(true);
      syncAllLayers(map);
    });

    map.on('error', (e: any) => {
      const msg = String(e?.error?.message || '').toLowerCase();
      const status = e?.error?.status;
      if (fallbackStageRef.current === 0 && (status === 401 || status === 403)) {
        fallbackStageRef.current = 1;
        try {
          map.setStyle(OPENFREEMAP_DARK_STYLE);
        } catch {}
      } else if (fallbackStageRef.current === 1 && msg.includes('worker')) {
        fallbackStageRef.current = 2;
        try {
          map.setStyle(OSM_RASTER_FALLBACK_STYLE);
        } catch {}
      }
    });

    // Letting go of the map in guidance mode pauses following, like Google Maps' "recenter" flow
    map.on('dragstart', () => setFollowVehicle(false));

    // Cluster click -> smooth zoom in
    map.on('click', 'poi-clusters', async (e) => {
      const features = map.queryRenderedFeatures(e.point, { layers: ['poi-clusters'] });
      const clusterId = features[0]?.properties?.cluster_id;
      const src = map.getSource('pois-src') as GeoJSONSource | undefined;
      if (src && clusterId !== undefined) {
        try {
          const nextZoom = await src.getClusterExpansionZoom(clusterId);
          const geom = features[0].geometry as GeoJSON.Point;
          map.easeTo({ center: geom.coordinates as [number, number], zoom: nextZoom });
        } catch {}
      }
    });

    // Unclustered POI click -> open Business Info Card
    map.on('click', 'poi-points', (e) => {
      const props = e.features?.[0]?.properties;
      if (!props?.placeId) return;
      const match = latestPropsRef.current.places.find(p => p.placeId === props.placeId);
      if (match) {
        latestPropsRef.current.onSelectPlace(match);
        return;
      }
      const savedMatch = latestPropsRef.current.savedPlaces.find(
        sp => sp.placeId === props.placeId || sp.id === props.placeId
      );
      if (savedMatch) {
        latestPropsRef.current.onSelectPlace({
          placeId: savedMatch.placeId || savedMatch.id,
          name: savedMatch.name,
          address: savedMatch.address,
          lat: savedMatch.lat,
          lng: savedMatch.lng,
          types: [savedMatch.label.toLowerCase()],
          primaryCategory: savedMatch.label,
          source: 'OLA_MAPS',
        });
      }
    });

    // Alternative route click -> switch route
    map.on('click', 'routes-alt', (e) => {
      const rIdx = e.features?.[0]?.properties?.routeIdx;
      if (typeof rIdx === 'number') {
        latestPropsRef.current.onSelectRouteIndex(rIdx);
      }
    });

    // Empty map click -> Reverse Geocode
    map.on('click', (e) => {
      const interactiveLayers = ['poi-clusters', 'poi-points', 'routes-alt'].filter(l => map.getLayer(l));
      const hit = interactiveLayers.length ? map.queryRenderedFeatures(e.point, { layers: interactiveLayers }) : [];
      if (hit.length > 0) return;
      latestPropsRef.current.onMapClickCoordinate(e.lngLat.lat, e.lngLat.lng);
    });

    map.on('mouseenter', 'poi-points', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'poi-points', () => {
      map.getCanvas().style.cursor = '';
    });
    map.on('mouseenter', 'poi-clusters', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'poi-clusters', () => {
      map.getCanvas().style.cursor = '';
    });

    map.on('moveend', (e: any) => {
      // Only prompt "Search This Area" for manual pan/zoom moves
      if (e?.originalEvent) {
        const c = map.getCenter();
        latestPropsRef.current.onViewportMoved(c.lat, c.lng, map.getZoom());
      }
    });

    const resizeObs =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.resize()) : null;
    if (resizeObs && containerRef.current) resizeObs.observe(containerRef.current);

    return () => {
      resizeObs?.disconnect();
      userMarkerRef.current?.remove();
      driverMarkerRef.current?.remove();
      selectedMarkerRef.current?.remove();
      routeMarkersRef.current.forEach(m => m.remove());
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch to / change Ola Maps Style dynamically once key arrives or style toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !tileApiKey) return;

    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocalhost) return;

    if (appliedOlaStyleRef.current !== activeStyleId || fallbackStageRef.current !== 0) {
      appliedOlaStyleRef.current = activeStyleId;
      currentStyleIdRef.current = activeStyleId;
      fallbackStageRef.current = 0;
      try {
        map.setStyle(
          `https://api.olamaps.io/tiles/vector/v1/styles/${activeStyleId}/style.json?api_key=${tileApiKey}`
        );
      } catch {}
    }
  }, [activeStyleId, tileApiKey]);

  // 3D Pitch toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ pitch: is3DEnabled ? 52 : 0, duration: 500 });
  }, [is3DEnabled]);

  // Sync GeoJSON overlays when data changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    syncAllLayers(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    styleReady,
    places,
    savedPlaces,
    selectedPlace,
    routes,
    activeRouteIdx,
    showTrafficOverlay,
    showPois,
    showGeofences,
    geofences,
    categoryColor,
  ]);

  // Fit bounds when routes arrive, unless guidance already owns the camera
  useEffect(() => {
    const map = mapRef.current;
    const active = routes[activeRouteIdx];
    if (!map || !active || active.coordinates.length < 2 || navigating) return;
    const bounds = new LngLatBounds();
    active.coordinates.forEach(c => bounds.extend(c));
    map.fitBounds(bounds, {
      padding: { top: 95, bottom: 95, left: 75, right: 75 },
      // Leaving guidance hands the map back north-up instead of keeping the last heading
      bearing: 0,
      pitch: is3DEnabled ? 48 : 0,
      duration: 750,
      maxZoom: 15.5,
    });
  }, [routes, activeRouteIdx, navigating, is3DEnabled]);

  // Repaint the active route whenever guidance starts or stops
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || !map.isStyleLoaded()) return;
    applyNavigationPaint(map);
  }, [navigating, styleReady]);

  // Guidance camera: follow the vehicle with a close, tilted, heading-up view
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || !navigating || !followVehicle) return;
    if (!Number.isFinite(navVehicleLng) || !Number.isFinite(navVehicleLat)) return;

    map.easeTo({
      center: [navVehicleLng, navVehicleLat],
      bearing: navigationBearing,
      pitch: NAVIGATION_PITCH,
      zoom: navZoom,
      padding: {
        top: Math.round(map.getContainer().clientHeight * NAVIGATION_PADDING_RATIO),
        bottom: 0,
        left: 0,
        right: 0,
      },
      duration: 900,
    });
  }, [navigating, styleReady, followVehicle, navVehicleLng, navVehicleLat, navigationBearing, navZoom]);

  // Live Blue User GPS Marker (hidden while the guidance arrow carries the position)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userLocation) return;

    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'relative flex items-center justify-center pointer-events-none';
      el.innerHTML = `
        <div class="w-10 h-10 rounded-full bg-blue-500/30 animate-ping absolute"></div>
        <div class="w-4 h-4 rounded-full bg-blue-500 border-[2.5px] border-white shadow-lg shadow-[#FF9800]/70"></div>
      `;
      userMarkerRef.current = new Marker({ element: el, anchor: 'center' })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
    }
    userMarkerRef.current.getElement().style.setProperty('display', navigating ? 'none' : '');
  }, [userLocation, navigating]);

  // Live Driver Marker (with separate inner bearing rotator and a Google-style guidance arrow)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!driverPose) {
      driverMarkerRef.current?.remove();
      driverMarkerRef.current = null;
      return;
    }

    if (!driverMarkerRef.current) {
      const outer = document.createElement('div');
      outer.className = 'relative flex items-center justify-center pointer-events-none';
      const inner = document.createElement('div');
      inner.className = 'relative flex items-center justify-center transition-transform duration-300';
      inner.innerHTML = `
        <div data-vehicle-variant="overview" class="relative flex items-center justify-center">
          <div class="w-9 h-9 rounded-full bg-[#FF9800]/25 animate-ping absolute"></div>
          <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-[#FF9800] to-[#F57C00] border-2 border-white shadow-xl flex items-center justify-center text-[#0B1424]">
            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5">
              <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
            </svg>
          </div>
        </div>
        <div data-vehicle-variant="navigation" style="display:none" class="relative flex items-center justify-center">
          <div class="w-14 h-14 rounded-full bg-blue-500/25 animate-ping absolute"></div>
          <svg xmlns="http://www.w3.org/2000/svg" width="42" height="42" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.35))">
            <path d="M12 2.4 L20.6 21.4 L12 17 L3.4 21.4 Z" fill="#4285f4" stroke="#ffffff" stroke-width="1.7" stroke-linejoin="round"></path>
          </svg>
        </div>
      `;
      outer.appendChild(inner);
      driverInnerRef.current = inner;
      driverMarkerRef.current = new Marker({ element: outer, anchor: 'center' })
        .setLngLat([driverPose.lng, driverPose.lat])
        .addTo(map);
    } else {
      driverMarkerRef.current.setLngLat([driverPose.lng, driverPose.lat]);
    }

    syncVehicleVariant(navigating);
    if (driverInnerRef.current) {
      const heading = navigating ? navigationBearing : driverPose.heading;
      if (heading !== undefined) {
        driverInnerRef.current.style.transform = `rotate(${Math.round(heading)}deg)`;
      }
    }
  }, [driverPose, navigating, navigationBearing]);

  // Clicked / Selected Pin Marker (suppressed during guidance)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (navigating) {
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      return;
    }

    const targetLat = selectedPlace?.lat ?? clickedPin?.lat;
    const targetLng = selectedPlace?.lng ?? clickedPin?.lng;
    if (targetLat === undefined || targetLng === undefined) {
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      return;
    }

    if (!selectedMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'pointer-events-none flex flex-col items-center';
      el.innerHTML = `
        <div class="w-7 h-7 rounded-full bg-rose-500 border-2 border-white shadow-xl flex items-center justify-center text-white font-black text-xs">
          ★
        </div>
      `;
      selectedMarkerRef.current = new Marker({ element: el, anchor: 'bottom' })
        .setLngLat([targetLng, targetLat])
        .addTo(map);
    } else {
      selectedMarkerRef.current.setLngLat([targetLng, targetLat]);
    }
  }, [selectedPlace, clickedPin, navigating]);

  // Route A/B pins for planning, a Google-style destination pin during guidance
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    routeMarkersRef.current.forEach(m => m.remove());
    routeMarkersRef.current = [];

    const addPin = (lngLat: [number, number], text: string, bg: string) => {
      const el = document.createElement('div');
      el.className = 'pointer-events-none';
      el.innerHTML = `<div class="px-2 py-1 rounded-full ${bg} text-white border-2 border-white shadow-lg text-[10px] font-black">${text}</div>`;
      routeMarkersRef.current.push(new Marker({ element: el, anchor: 'center' }).setLngLat(lngLat).addTo(map));
    };

    if (navigating) {
      if (routeDestination) {
        const el = document.createElement('div');
        el.className = 'pointer-events-none';
        const safeLabel = destinationLabel.replace(/[<>]/g, '');
        el.innerHTML = `
          <div class="relative flex flex-col items-center">
            <svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44" style="filter:drop-shadow(0 3px 4px rgba(0,0,0,0.35))">
              <path d="M17 42 C17 42 3 27.5 3 15.5 C3 7.5 9.3 1.5 17 1.5 C24.7 1.5 31 7.5 31 15.5 C31 27.5 17 42 17 42 Z" fill="#ea4335" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"></path>
              <circle cx="17" cy="15.5" r="5" fill="#ffffff"></circle>
            </svg>
            ${
              safeLabel
                ? `<div class="mt-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#202124] text-slate-800 dark:text-zinc-100 text-[10px] font-semibold whitespace-nowrap shadow-md">${safeLabel}</div>`
                : ''
            }
          </div>
        `;
        routeMarkersRef.current.push(
          new Marker({ element: el, anchor: 'bottom' }).setLngLat(routeDestination).addTo(map)
        );
      }
      return;
    }

    if (routeOrigin) addPin(routeOrigin, 'A', 'bg-emerald-500');
    routeWaypoints.forEach((wp, i) => addPin(wp, `${i + 1}`, 'bg-[#FF9800] text-[#0B1424]'));
    if (routeDestination) addPin(routeDestination, 'B', 'bg-rose-500');
  }, [routeOrigin, routeDestination, routeWaypoints, navigating, destinationLabel]);

  // Imperative Camera Control Signals
  /* eslint-disable react-hooks/set-state-in-effect -- external map-control buttons update the local camera mode */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapActionSignal) return;
    if (mapActionSignal.type === 'zoomIn') {
      if (navigating) setFollowVehicle(false);
      map.zoomIn();
    } else if (mapActionSignal.type === 'zoomOut') {
      if (navigating) setFollowVehicle(false);
      map.zoomOut();
    } else if (mapActionSignal.type === 'north') {
      setHeadingUp(false);
      map.easeTo({ bearing: 0, pitch: navigating ? NAVIGATION_PITCH : is3DEnabled ? 48 : 0 });
    } else if (mapActionSignal.type === 'recenter' || mapActionSignal.type === 'flyTo') {
      if (mapActionSignal.type === 'recenter') {
        setHeadingUp(true);
        setFollowVehicle(true);
      } else if (navigating) {
        setFollowVehicle(false);
      }
      if (mapActionSignal.target) {
        map.flyTo({ center: mapActionSignal.target, zoom: mapActionSignal.zoom || 15, duration: 800 });
      }
    } else if (mapActionSignal.type === 'fitRoute') {
      if (navigating) setFollowVehicle(false);
      const active = routes[activeRouteIdx];
      if (active && active.coordinates.length >= 2) {
        const b = new LngLatBounds();
        active.coordinates.forEach(c => b.extend(c));
        map.fitBounds(b, { padding: 80, duration: 700, maxZoom: 15.5 });
      }
    }
  }, [mapActionSignal, is3DEnabled, routes, activeRouteIdx, navigating]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return <div ref={containerRef} className="w-full h-full bg-[#0B1424]" />;
}
