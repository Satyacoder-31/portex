'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Search,
  X,
  Navigation,
  Layers,
  LocateFixed,
  Compass,
  Plus,
  Minus,
  Maximize2,
  Bookmark,
  History,
  Route as RouteIcon,
  Shield,
  Truck,
  Menu,
  ChevronLeft,
  Utensils,
  ShoppingBag,
  Hospital,
  Building2,
  Fuel,
  Landmark,
  Pill,
  GraduationCap,
  MapPin,
  Sparkles,
  Trash2,
  User as UserIcon,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Mountain,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import FullInteractiveMap from '@/components/maps/FullInteractiveMap';
import LocationPermissionModal, {
  type LocationPermissionStatus,
} from '@/components/maps/LocationPermissionModal';
import BusinessDetailsCard from '@/components/maps/BusinessDetailsCard';
import DirectionsPlannerPanel, { type RouteStop } from '@/components/maps/DirectionsPlannerPanel';
import NavigationHud from '@/components/delivery/NavigationHud';
import { PLACE_CATEGORY_CHIPS, QUICK_EXPLORE_IDS, type CategoryChipItem } from '@/components/maps/placeCategories';
import type { OlaPlaceItem } from '@/lib/server/olaMaps/placesService';
import type { ParsedOlaRoute } from '@/lib/server/olaMaps/routingService';
import type { MapGeofence, MapRouteHistoryItem, SavedMapPlace } from '@/lib/server/dataStore';
import {
  cumulativeRouteMeters,
  formatRouteDistance,
  haversineMeters,
  nearestRouteIndex,
} from '@/lib/utils/routeGeometry';

interface MapStyleOption {
  id: string;
  name: string;
  description: string;
  is3DCapable: boolean;
}

type LeftPanelTab = 'explore' | 'directions' | 'saved' | 'history' | 'geofences' | 'driver';

function haversineMetersClient(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function MapsExploreWorkspace() {
  const { currentUser, userRole, deliveries, showToast } = usePortex();
  const userId = currentUser?.id || 'default-user';

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // Config & Official Ola Map Styles
  const [tileApiKey, setTileApiKey] = useState<string>('');
  const [mapStyles, setMapStyles] = useState<MapStyleOption[]>([
    { id: 'default-dark-standard', name: 'Street Dark', description: 'Dark vector street map', is3DCapable: false },
    { id: 'default-light-standard', name: 'Street Light', description: 'Daytime Google Maps style', is3DCapable: false },
    { id: 'default-dark-standard-satellite', name: 'Satellite', description: 'Satellite imagery overlay', is3DCapable: false },
    { id: 'default-dark-full', name: '3D Buildings', description: 'Full 3D buildings & pitch', is3DCapable: true },
  ]);
  const [activeStyleId, setActiveStyleId] = useState<string>('default-dark-standard');
  const [is3DEnabled, setIs3DEnabled] = useState<boolean>(false);
  const [showTrafficOverlay, setShowTrafficOverlay] = useState<boolean>(true);
  const [showPois, setShowPois] = useState<boolean>(true);
  const [showGeofences, setShowGeofences] = useState<boolean>(true);
  const [showLayersMenu, setShowLayersMenu] = useState<boolean>(false);

  // UI Panels
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<LeftPanelTab>('explore');
  const [showAllCategories, setShowAllCategories] = useState<boolean>(false);

  // Driver Mode vs Normal User Mode (only auto-enabled if authenticated as DRIVER, or explicit user toggle)
  const [driverMode, setDriverMode] = useState<boolean>(false);
  useEffect(() => {
    if (userRole === 'DRIVER' || currentUser?.role === 'DRIVER') {
      setDriverMode(true);
    }
  }, [userRole, currentUser?.role]);

  // Geolocation & Permissions
  const [permStatus, setPermStatus] = useState<LocationPermissionStatus>('checking');
  const [permModalOpen, setPermModalOpen] = useState<boolean>(false);
  const [permErrorMsg, setPermErrorMsg] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number; accuracy?: number; address?: string; heading?: number; speedKmph?: number } | null>(null);

  // Map Camera
  const [mapCenter, setMapCenter] = useState<[number, number]>([80.9462, 26.8467]); // Hazratganj Lucknow initial before GPS
  const [viewportCenter, setViewportCenter] = useState<{ lat: number; lng: number }>({ lat: 26.8467, lng: 80.9462 });
  const [showSearchAreaBtn, setShowSearchAreaBtn] = useState<boolean>(false);
  const [mapActionSignal, setMapActionSignal] = useState<{
    type: 'zoomIn' | 'zoomOut' | 'recenter' | 'north' | 'fitRoute' | 'flyTo';
    target?: [number, number];
    zoom?: number;
    nonce: number;
  } | null>(null);

  // Search & Discovery
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchSlotTarget, setSearchSlotTarget] = useState<'explore' | 'origin' | 'destination' | 'addWaypoint'>('explore');
  const [autocompleteResults, setAutocompleteResults] = useState<OlaPlaceItem[]>([]);
  const [showAutocomplete, setShowAutocomplete] = useState<boolean>(false);
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<CategoryChipItem | null>(PLACE_CATEGORY_CHIPS[0]);
  const [places, setPlaces] = useState<OlaPlaceItem[]>([]);
  const [placesLoading, setPlacesLoading] = useState<boolean>(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<OlaPlaceItem | null>(null);
  const [selectedPlaceElevation, setSelectedPlaceElevation] = useState<number | null>(null);
  const [clickedPin, setClickedPin] = useState<{ lat: number; lng: number; address?: string; elevation?: number | null } | null>(null);

  // Routing & Navigation
  const [originStop, setOriginStop] = useState<RouteStop | null>(null);
  const [destinationStop, setDestinationStop] = useState<RouteStop | null>(null);
  const [waypoints, setWaypoints] = useState<RouteStop[]>([]);
  const [travelMode, setTravelMode] = useState<'driving' | 'bike' | 'walking'>('driving');
  const [routePreference, setRoutePreference] = useState<'fastest' | 'shortest'>('fastest');
  const [routes, setRoutes] = useState<ParsedOlaRoute[]>([]);
  const [activeRouteIdx, setActiveRouteIdx] = useState<number>(0);
  const [loadingRoute, setLoadingRoute] = useState<boolean>(false);
  const [isNavigating, setIsNavigating] = useState<boolean>(false);
  const [isNavPaused, setIsNavPaused] = useState<boolean>(false);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [nearestRoadInfo, setNearestRoadInfo] = useState<{ lat: number; lng: number; distanceMeters: number } | null>(null);
  const [speedLimitInfo, setSpeedLimitInfo] = useState<string | null>(null);

  // Google Maps-style guidance state: measured along the active route from the vehicle's position
  const activeRoute = routes[activeRouteIdx] || null;
  const navRouteCoordinates = useMemo(() => activeRoute?.coordinates ?? [], [activeRoute]);
  const navSteps = useMemo(() => activeRoute?.steps ?? [], [activeRoute]);
  const navVehicle = useMemo(() => {
    if (navRouteCoordinates.length === 0) {
      return { point: [NaN, NaN] as [number, number], isGps: false };
    }
    if (userLocation) {
      const point: [number, number] = [userLocation.lng, userLocation.lat];
      const nearest = navRouteCoordinates[nearestRouteIndex(navRouteCoordinates, point)];
      // Only follow the phone when it is actually on the planned corridor; otherwise start at the route
      if (haversineMeters(point, nearest) <= 300) return { point, isGps: true };
    }
    return { point: navRouteCoordinates[0], isGps: false };
  }, [navRouteCoordinates, userLocation]);
  const navVehiclePoint = navVehicle.point;
  const navRouteMilestones = useMemo(() => cumulativeRouteMeters(navRouteCoordinates), [navRouteCoordinates]);
  const navGuidance = useMemo(() => {
    if (!activeRoute || navRouteCoordinates.length < 2) return null;

    const vehicleIdx = nearestRouteIndex(navRouteCoordinates, navVehiclePoint);
    const totalMeters = navRouteMilestones[navRouteMilestones.length - 1] ?? 0;
    const remainingMeters = Math.max(totalMeters - (navRouteMilestones[vehicleIdx] ?? 0), 0);

    // The step in progress is the last maneuver whose position has been reached
    let stepIdx = 0;
    for (let i = 0; i < navSteps.length; i++) {
      if (nearestRouteIndex(navRouteCoordinates, navSteps[i].location) > vehicleIdx) break;
      stepIdx = i;
    }

    const nextTurn = navSteps[stepIdx + 1] ?? null;
    const turnIdx = nextTurn ? nearestRouteIndex(navRouteCoordinates, nextTurn.location) : navRouteCoordinates.length - 1;
    const distanceToTurnMeters =
      turnIdx >= vehicleIdx
        ? Math.max((navRouteMilestones[turnIdx] ?? 0) - (navRouteMilestones[vehicleIdx] ?? 0), 0)
        : haversineMeters(navVehiclePoint, navRouteCoordinates[navRouteCoordinates.length - 1]);
    const fractionRemaining = totalMeters > 0 ? remainingMeters / totalMeters : 1;

    return {
      stepIdx,
      nextTurn,
      thenTurn: navSteps[stepIdx + 2] ?? null,
      distanceToTurnMeters,
      remainingMeters,
      remainingSeconds: activeRoute.durationSeconds * fractionRemaining,
    };
  }, [activeRoute, navRouteCoordinates, navRouteMilestones, navSteps, navVehiclePoint]);

  const mapDriverPose =
    isNavigating && Number.isFinite(navVehiclePoint[0]) && Number.isFinite(navVehiclePoint[1])
      ? {
          lat: navVehiclePoint[1],
          lng: navVehiclePoint[0],
          heading: navVehicle.isGps ? userLocation?.heading : undefined,
        }
      : driverMode && userLocation
      ? { lat: userLocation.lat, lng: userLocation.lng, heading: userLocation.heading }
      : null;

  // Saved Places, Search History, Route History, Geofences
  const [savedPlaces, setSavedPlaces] = useState<SavedMapPlace[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [routeHistory, setRouteHistory] = useState<MapRouteHistoryItem[]>([]);
  const [geofences, setGeofences] = useState<MapGeofence[]>([]);

  // New Geofence Form
  const [newFenceName, setNewFenceName] = useState('');
  const [newFenceType, setNewFenceType] = useState<MapGeofence['zoneType']>('DELIVERY_ZONE');
  const [newFenceRadius, setNewFenceRadius] = useState<number>(1500);

  const fireMapSignal = (
    type: 'zoomIn' | 'zoomOut' | 'recenter' | 'north' | 'fitRoute' | 'flyTo',
    target?: [number, number],
    zoom?: number
  ) => {
    setMapActionSignal({ type, target, zoom, nonce: Date.now() + Math.random() });
  };

  // 1. Load safe Ola Maps tile config + User saved places/geofences/history
  useEffect(() => {
    fetch('/api/olamaps/config')
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          if (data.tileApiKey) setTileApiKey(data.tileApiKey);
          if (Array.isArray(data.styles) && data.styles.length > 0) setMapStyles(data.styles);
        }
      })
      .catch(() => {});

    // Load local search history
    try {
      const savedHist = localStorage.getItem(`portex_map_searches_${userId}`);
      if (savedHist) setRecentSearches(JSON.parse(savedHist));
      const localSaved = localStorage.getItem(`portex_map_saved_${userId}`);
      if (localSaved) setSavedPlaces(JSON.parse(localSaved));
      const localGeo = localStorage.getItem(`portex_map_geofences_${userId}`);
      if (localGeo) setGeofences(JSON.parse(localGeo));
    } catch {}

    fetch(`/api/olamaps/user-data?userId=${encodeURIComponent(userId)}`)
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          if (Array.isArray(data.savedPlaces) && data.savedPlaces.length > 0) setSavedPlaces(data.savedPlaces);
          if (Array.isArray(data.geofences) && data.geofences.length > 0) setGeofences(data.geofences);
          if (Array.isArray(data.routeHistory)) setRouteHistory(data.routeHistory);
        }
      })
      .catch(() => {});
  }, [userId]);

  // 2. Check Geolocation Availability & Permissions on mount
  useEffect(() => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setPermStatus('unavailable');
      setPermErrorMsg('Geolocation is not supported by your browser.');
      return;
    }

    let cleanupListener: (() => void) | undefined;

    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then(result => {
          const handleState = (state: PermissionState) => {
            if (state === 'granted') {
              setPermStatus('granted');
              setPermModalOpen(false);
              setPermErrorMsg(null);
              requestCurrentLocation(false);
            } else if (state === 'denied') {
              setPermStatus('denied');
              setPermErrorMsg('Location access was denied in browser settings.');
              setPermModalOpen(false);
            } else {
              setPermStatus('prompt');
              const dismissed = sessionStorage.getItem('portex_loc_prompt_dismissed');
              if (!dismissed) setPermModalOpen(true);
            }
          };

          handleState(result.state);
          const onChange = () => handleState(result.state);
          result.addEventListener?.('change', onChange);
          cleanupListener = () => result.removeEventListener?.('change', onChange);
        })
        .catch(() => {
          setPermStatus('prompt');
          const dismissed = sessionStorage.getItem('portex_loc_prompt_dismissed');
          if (!dismissed) setPermModalOpen(true);
        });
    } else {
      setPermStatus('prompt');
      const dismissed = sessionStorage.getItem('portex_loc_prompt_dismissed');
      if (!dismissed) setPermModalOpen(true);
    }

    return () => cleanupListener?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 3. Watch live GPS ONLY when actively navigating or Driver Mode live tracking is active
  useEffect(() => {
    const shouldTrack = (isNavigating && !isNavPaused) || (driverMode && permStatus === 'granted');
    if (!shouldTrack || typeof window === 'undefined' || !('geolocation' in navigator)) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    let lastRoadCheck = 0;
    watchIdRef.current = navigator.geolocation.watchPosition(
      pos => {
        const { latitude, longitude, accuracy, heading, speed } = pos.coords;
        setPermStatus('granted');
        const speedKmph = typeof speed === 'number' && !Number.isNaN(speed) ? Math.round(speed * 3.6) : undefined;
        setUserLocation(prev => ({
          ...prev,
          lat: latitude,
          lng: longitude,
          accuracy: Math.round(accuracy),
          heading: typeof heading === 'number' && !Number.isNaN(heading) ? heading : prev?.heading,
          speedKmph,
        }));

        // Throttled Nearest Road + Speed Limit query during active navigation/driver mode (every 10s max)
        const now = Date.now();
        if (now - lastRoadCheck > 10000) {
          lastRoadCheck = now;
          fetch('/api/olamaps/roads', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'nearest', lat: latitude, lng: longitude }),
          })
            .then(r => r.json())
            .then(d => {
              if (d.success && d.roadPoint) setNearestRoadInfo(d.roadPoint);
            })
            .catch(() => {});
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [isNavigating, isNavPaused, driverMode, permStatus]);

  const requestCurrentLocation = (showErrorModalOnFail = true) => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setPermStatus('unavailable');
      if (showErrorModalOnFail) setPermModalOpen(true);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async pos => {
        const { latitude, longitude, accuracy, heading, speed } = pos.coords;
        setPermStatus('granted');
        setPermModalOpen(false);
        setPermErrorMsg(null);

        setUserLocation({
          lat: latitude,
          lng: longitude,
          accuracy: Math.round(accuracy),
          heading: typeof heading === 'number' && !Number.isNaN(heading) ? heading : 0,
          speedKmph: typeof speed === 'number' && !Number.isNaN(speed) ? Math.round(speed * 3.6) : 0,
        });
        setMapCenter([longitude, latitude]);
        setViewportCenter({ lat: latitude, lng: longitude });
        // Guidance owns the camera while navigating; a one-off fly-to would break the follow view
        if (!isNavigating) fireMapSignal('flyTo', [longitude, latitude], 14.5);

        // Reverse geocode via Ola Maps API
        try {
          const rev = await fetch(`/api/olamaps/geocode?lat=${latitude}&lng=${longitude}`).then(r => r.json());
          if (rev.success && rev.result?.formattedAddress) {
            setUserLocation(prev => (prev ? { ...prev, address: rev.result.formattedAddress } : prev));
            if (!originStop) {
              setOriginStop({
                id: 'current-gps',
                name: rev.result.formattedAddress,
                lat: latitude,
                lng: longitude,
              });
            }
          }
        } catch {}

        // Refresh active category places around real detected GPS
        if (selectedCategory) {
          fetchNearbyByCategory(selectedCategory, latitude, longitude);
        }
      },
      err => {
        if (err.code === err.PERMISSION_DENIED) {
          setPermStatus('denied');
          setPermErrorMsg('Location access was denied. Enable it in browser site settings or search manually.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setPermStatus('unavailable');
          setPermErrorMsg('GPS position is currently unavailable.');
        } else {
          setPermStatus('unavailable');
          setPermErrorMsg('Location lookup timed out.');
        }
        if (showErrorModalOnFail) setPermModalOpen(true);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  // 4. Fetch Nearby Shops / Businesses using Ola Maps Places API
  const fetchNearbyByCategory = async (cat: CategoryChipItem, lat: number, lng: number) => {
    setPlacesLoading(true);
    setPlacesError(null);
    try {
      const endpoint = cat.olaType
        ? `/api/olamaps/places/nearby?lat=${lat}&lng=${lng}&types=${encodeURIComponent(cat.olaType)}&radius=5000&limit=16`
        : `/api/olamaps/places/search?input=${encodeURIComponent(cat.searchQuery)}&lat=${lat}&lng=${lng}&radius=8000`;

      const res = await fetch(endpoint);
      const data = await res.json();
      if (data.success && Array.isArray(data.places)) {
        setPlaces(data.places);
      } else {
        setPlaces([]);
        setPlacesError(data.error || 'Could not load nearby places.');
      }
    } catch {
      setPlacesError('Network error while loading Ola Places.');
    } finally {
      setPlacesLoading(false);
    }
  };

  // Load initial nearby restaurants around default center on first render
  useEffect(() => {
    if (selectedCategory) {
      fetchNearbyByCategory(selectedCategory, viewportCenter.lat, viewportCenter.lng);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 5. Debounced Search Autocomplete
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setAutocompleteResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const refLat = userLocation?.lat ?? viewportCenter.lat;
        const refLng = userLocation?.lng ?? viewportCenter.lng;
        const res = await fetch(
          `/api/olamaps/places/autocomplete?input=${encodeURIComponent(trimmed)}&lat=${refLat}&lng=${refLng}`
        );
        const data = await res.json();
        if (data.success && Array.isArray(data.predictions)) {
          setAutocompleteResults(data.predictions);
        }
      } catch {
        // ignore transient typing errors
      } finally {
        setSearchLoading(false);
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [searchQuery, userLocation?.lat, userLocation?.lng, viewportCenter.lat, viewportCenter.lng]);

  const recordSearchHistory = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches(prev => {
      const next = [clean, ...prev.filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, 15);
      try {
        localStorage.setItem(`portex_map_searches_${userId}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleSelectSuggestion = async (item: OlaPlaceItem) => {
    setShowAutocomplete(false);
    setSearchQuery(item.name);
    recordSearchHistory(item.name);

    let fullPlace = item;
    if ((item.lat === undefined || item.lng === undefined) && item.placeId) {
      try {
        const det = await fetch(`/api/olamaps/places/details?place_id=${encodeURIComponent(item.placeId)}`).then(r => r.json());
        if (det.success && det.place) {
          fullPlace = { ...item, ...det.place };
        }
      } catch {}
    }

    if (fullPlace.lat === undefined || fullPlace.lng === undefined) {
      try {
        const geo = await fetch(`/api/olamaps/geocode?address=${encodeURIComponent(item.address || item.name)}`).then(r => r.json());
        if (geo.success && geo.results?.[0]) {
          fullPlace = { ...fullPlace, lat: geo.results[0].lat, lng: geo.results[0].lng };
        }
      } catch {}
    }

    if (fullPlace.lat === undefined || fullPlace.lng === undefined) {
      showToast('Coordinates not returned for this place.');
      return;
    }

    if (searchSlotTarget === 'origin') {
      setOriginStop({ id: fullPlace.placeId, name: fullPlace.name, lat: fullPlace.lat, lng: fullPlace.lng });
      setSearchSlotTarget('explore');
      setActiveTab('directions');
      fireMapSignal('flyTo', [fullPlace.lng, fullPlace.lat], 14.5);
      return;
    }

    if (searchSlotTarget === 'destination') {
      setDestinationStop({ id: fullPlace.placeId, name: fullPlace.name, lat: fullPlace.lat, lng: fullPlace.lng });
      setSearchSlotTarget('explore');
      setActiveTab('directions');
      fireMapSignal('flyTo', [fullPlace.lng, fullPlace.lat], 14.5);
      return;
    }

    if (searchSlotTarget === 'addWaypoint') {
      setWaypoints(prev => [
        ...prev,
        { id: `wp-${Date.now()}`, name: fullPlace.name, lat: fullPlace.lat!, lng: fullPlace.lng! },
      ]);
      setSearchSlotTarget('explore');
      setActiveTab('directions');
      return;
    }

    handleSelectPlace(fullPlace);
  };

  const handleFullTextSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setShowAutocomplete(false);
    recordSearchHistory(q);
    setPlacesLoading(true);
    setActiveTab('explore');
    setSidebarOpen(true);

    try {
      const refLat = userLocation?.lat ?? viewportCenter.lat;
      const refLng = userLocation?.lng ?? viewportCenter.lng;
      const res = await fetch(
        `/api/olamaps/places/search?input=${encodeURIComponent(q)}&lat=${refLat}&lng=${refLng}`
      );
      const data = await res.json();
      if (data.success && Array.isArray(data.places) && data.places.length > 0) {
        setPlaces(data.places);
        const first = data.places[0];
        if (first.lat !== undefined && first.lng !== undefined) {
          handleSelectPlace(first);
        }
      } else {
        // Fallback to Forward Geocoding for pure addresses/PIN codes
        const geo = await fetch(`/api/olamaps/geocode?address=${encodeURIComponent(q)}`).then(r => r.json());
        if (geo.success && geo.results?.[0]) {
          const g = geo.results[0];
          const synth: OlaPlaceItem = {
            placeId: g.placeId || `geo-${Date.now()}`,
            name: g.name || q,
            address: g.formattedAddress,
            lat: g.lat,
            lng: g.lng,
            types: g.types || ['address'],
            primaryCategory: 'Geocoded Location',
            source: 'OLA_MAPS',
          };
          setPlaces([synth]);
          handleSelectPlace(synth);
        } else {
          setPlaces([]);
          showToast('No locations found for that query.');
        }
      }
    } catch {
      showToast('Search failed. Please try again.');
    } finally {
      setPlacesLoading(false);
    }
  };

  const handleSelectPlace = async (place: OlaPlaceItem) => {
    setClickedPin(null);
    setSelectedPlace(place);
    setSelectedPlaceElevation(null);

    if (place.lat !== undefined && place.lng !== undefined) {
      fireMapSignal('flyTo', [place.lng, place.lat], 15.5);

      fetch('/api/olamaps/roads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'elevation', lat: place.lat, lng: place.lng }),
      })
        .then(r => r.json())
        .then(d => {
          if (d.success && typeof d.elevationMeters === 'number') {
            setSelectedPlaceElevation(d.elevationMeters);
          }
        })
        .catch(() => {});
    }

    if (place.placeId?.startsWith('ola-platform:')) {
      try {
        const det = await fetch(`/api/olamaps/places/details?place_id=${encodeURIComponent(place.placeId)}`).then(r => r.json());
        if (det.success && det.place) {
          setSelectedPlace(prev => (prev && prev.placeId === place.placeId ? { ...prev, ...det.place } : prev));
        }
      } catch {}
    }
  };

  const handleMapClickCoordinate = async (lat: number, lng: number) => {
    setSelectedPlace(null);
    setClickedPin({ lat, lng, address: 'Resolving address via Ola Maps...' });

    try {
      const [rev, elev] = await Promise.all([
        fetch(`/api/olamaps/geocode?lat=${lat}&lng=${lng}`).then(r => r.json()),
        fetch('/api/olamaps/roads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'elevation', lat, lng }),
        }).then(r => r.json()),
      ]);

      setClickedPin({
        lat,
        lng,
        address: rev.success && rev.result?.formattedAddress ? rev.result.formattedAddress : `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        elevation: elev.success ? elev.elevationMeters : null,
      });
    } catch {
      setClickedPin({ lat, lng, address: `${lat.toFixed(5)}, ${lng.toFixed(5)}` });
    }
  };

  // 6. Routing & Multi-Stop Optimization
  const calculateRoute = async (overrideOrigin?: RouteStop | null, overrideDest?: RouteStop | null) => {
    const o = overrideOrigin ?? originStop;
    const d = overrideDest ?? destinationStop;
    if (!o || !d) return;

    setLoadingRoute(true);
    setSpeedLimitInfo(null);
    try {
      const res = await fetch('/api/olamaps/directions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'directions',
          origin: [o.lng, o.lat],
          destination: [d.lng, d.lat],
          waypoints: waypoints.map(w => [w.lng, w.lat]),
          mode: travelMode,
          alternatives: true,
          preference: routePreference,
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.routes) && data.routes.length > 0) {
        setRoutes(data.routes);
        setActiveRouteIdx(0);
        setActiveStepIdx(0);

        const primary: ParsedOlaRoute = data.routes[0];
        // Query Speed Limits along first 3 points if available
        if (primary.coordinates.length >= 2) {
          fetch('/api/olamaps/roads', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'speedLimits', points: primary.coordinates.slice(0, 4) }),
          })
            .then(r => r.json())
            .then(sl => {
              if (sl.success && sl.speedLimits?.[0]?.speedLimitKmph) {
                setSpeedLimitInfo(`Limit ${sl.speedLimits[0].speedLimitKmph} km/h`);
              }
            })
            .catch(() => {});
        }

        // Persist route to Route History
        fetch('/api/olamaps/user-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'routeHistory',
            userId,
            originName: o.name,
            destinationName: d.name,
            origin: [o.lng, o.lat],
            destination: [d.lng, d.lat],
            distanceMeters: primary.distanceMeters,
            durationSeconds: primary.durationSeconds,
            mode: travelMode,
          }),
        })
          .then(r => r.json())
          .then(h => {
            if (h.success && Array.isArray(h.routeHistory)) setRouteHistory(h.routeHistory);
          })
          .catch(() => {});
      } else {
        showToast(data.error || 'Could not compute route between these stops.');
      }
    } catch {
      showToast('Failed to fetch Ola Maps directions.');
    } finally {
      setLoadingRoute(false);
    }
  };

  const handleOptimizeStops = async () => {
    if (!originStop || !destinationStop || waypoints.length === 0) return;
    setLoadingRoute(true);
    try {
      const stops: [number, number][] = [
        [originStop.lng, originStop.lat],
        ...waypoints.map(w => [w.lng, w.lat] as [number, number]),
        [destinationStop.lng, destinationStop.lat],
      ];
      const res = await fetch('/api/olamaps/directions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'optimize', stops }),
      });
      const data = await res.json();
      if (data.success && data.route) {
        setRoutes([data.route]);
        setActiveRouteIdx(0);
        showToast('Route stop sequence optimized via Ola Route Optimizer!');
      } else {
        showToast(data.error || 'Route Optimizer unavailable; calculating standard multi-stop route.');
        await calculateRoute();
      }
    } catch {
      showToast('Optimization failed.');
    } finally {
      setLoadingRoute(false);
    }
  };

  const handleGetDirectionsToPlace = (place: OlaPlaceItem) => {
    if (place.lat === undefined || place.lng === undefined) return;
    const dest: RouteStop = { id: place.placeId, name: place.name, lat: place.lat, lng: place.lng };
    const orig: RouteStop = originStop || {
      id: 'origin-fallback',
      name: userLocation?.address || 'Current Location',
      lat: userLocation?.lat ?? viewportCenter.lat,
      lng: userLocation?.lng ?? viewportCenter.lng,
    };
    setOriginStop(orig);
    setDestinationStop(dest);
    setActiveTab('directions');
    setSidebarOpen(true);
    calculateRoute(orig, dest);
  };

  // Save Places & Geofences
  const handleSavePlace = async (place: OlaPlaceItem, label: SavedMapPlace['label']) => {
    if (place.lat === undefined || place.lng === undefined) return;
    const newItem: SavedMapPlace = {
      id: `sp-${Date.now()}`,
      userId,
      label,
      name: place.name,
      address: place.address,
      lat: place.lat,
      lng: place.lng,
      category: place.primaryCategory,
      placeId: place.placeId,
      createdAt: new Date().toISOString(),
    };
    const next = [newItem, ...savedPlaces];
    setSavedPlaces(next);
    try {
      localStorage.setItem(`portex_map_saved_${userId}`, JSON.stringify(next));
    } catch {}

    showToast(`Saved "${place.name}" under ${label}!`);

    fetch('/api/olamaps/user-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'savedPlace', ...newItem }),
    }).catch(() => {});
  };

  const handleDeleteSavedPlace = (id: string) => {
    const next = savedPlaces.filter(p => p.id !== id);
    setSavedPlaces(next);
    try {
      localStorage.setItem(`portex_map_saved_${userId}`, JSON.stringify(next));
    } catch {}
    fetch(`/api/olamaps/user-data?userId=${encodeURIComponent(userId)}&type=savedPlace&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }).catch(() => {});
  };

  const handleCreateGeofence = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetLat = clickedPin?.lat ?? selectedPlace?.lat ?? userLocation?.lat ?? viewportCenter.lat;
    const targetLng = clickedPin?.lng ?? selectedPlace?.lng ?? userLocation?.lng ?? viewportCenter.lng;
    const newFence: MapGeofence = {
      id: `gf-${Date.now()}`,
      userId,
      name: newFenceName.trim() || `Zone ${geofences.length + 1}`,
      zoneType: newFenceType,
      centerLat: targetLat,
      centerLng: targetLng,
      radiusMeters: newFenceRadius,
      active: true,
      createdAt: new Date().toISOString(),
    };
    const next = [newFence, ...geofences];
    setGeofences(next);
    setNewFenceName('');
    setShowGeofences(true);
    try {
      localStorage.setItem(`portex_map_geofences_${userId}`, JSON.stringify(next));
    } catch {}
    showToast(`Geofence "${newFence.name}" (${newFence.radiusMeters}m) created!`);

    fetch('/api/olamaps/user-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'geofence', ...newFence }),
    }).catch(() => {});
  };

  const handleDeleteGeofence = (id: string) => {
    const next = geofences.filter(g => g.id !== id);
    setGeofences(next);
    try {
      localStorage.setItem(`portex_map_geofences_${userId}`, JSON.stringify(next));
    } catch {}
    fetch(`/api/olamaps/user-data?userId=${encodeURIComponent(userId)}&type=geofence&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }).catch(() => {});
  };

  const activeDriverTrip = deliveries.find(
    d => (d.status === 'DRIVER_ASSIGNED' || d.status === 'IN_TRANSIT' || d.status === 'OUT_FOR_DELIVERY')
  );

  const quickNavItems = [
    { id: 'explore', label: 'Explore', Icon: Compass },
    { id: 'nearby', label: 'Nearby', Icon: MapPin },
    { id: 'restaurant', label: 'Restaurants', Icon: Utensils },
    { id: 'shopping_mall', label: 'Shopping', Icon: ShoppingBag },
    { id: 'hospital', label: 'Hospitals', Icon: Hospital },
    { id: 'lodging', label: 'Hotels', Icon: Building2 },
    { id: 'petrol_pump', label: 'Petrol Pumps', Icon: Fuel },
    { id: 'atm', label: 'ATMs & Banks', Icon: Landmark },
    { id: 'pharmacy', label: 'Pharmacies', Icon: Pill },
    { id: 'school', label: 'Schools & Colleges', Icon: GraduationCap },
    { id: 'govt', label: 'Govt Offices', Icon: Landmark },
    { id: 'tourist', label: 'Attractions', Icon: Sparkles },
  ];

  const handleQuickCategorySelect = (itemId: string) => {
    setActiveTab('explore');
    if (itemId === 'explore' || itemId === 'nearby') {
      const cat = PLACE_CATEGORY_CHIPS[0];
      setSelectedCategory(cat);
      fetchNearbyByCategory(cat, userLocation?.lat ?? viewportCenter.lat, userLocation?.lng ?? viewportCenter.lng);
      return;
    }
    const found = PLACE_CATEGORY_CHIPS.find(c => c.id === itemId);
    if (found) {
      setSelectedCategory(found);
      fetchNearbyByCategory(found, userLocation?.lat ?? viewportCenter.lat, userLocation?.lng ?? viewportCenter.lng);
    }
  };

  return (
    <div
      ref={workspaceRef}
      className="relative w-full h-[calc(100dvh-68px)] min-h-[480px] sm:min-h-[600px] md:h-[calc(100vh-68px)] bg-[#0B1424] overflow-hidden flex select-none pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0"
    >
      {/* Location Permission Workflow Modal */}
      <LocationPermissionModal
        open={permModalOpen}
        status={permStatus}
        errorMessage={permErrorMsg}
        onAllow={() => requestCurrentLocation(true)}
        onNotNow={() => {
          setPermModalOpen(false);
          try {
            sessionStorage.setItem('portex_loc_prompt_dismissed', '1');
          } catch {}
        }}
        onManualSearchFocus={() => searchInputRef.current?.focus()}
      />

      {/* LEFT GOOGLE MAPS-STYLE NAVIGATION PANEL */}
      <aside
        className={`z-30 bg-[#0c0c11]/95 backdrop-blur-2xl border-r border-zinc-800 flex flex-col transition-all duration-200 absolute top-0 left-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] h-auto sm:relative sm:bottom-auto sm:h-full ${
          sidebarOpen
            ? 'w-[92%] max-w-[390px] shrink-0 shadow-2xl sm:max-w-none sm:w-[375px] sm:shadow-none lg:w-[400px]'
            : 'w-0 overflow-hidden border-r-0'
        }`}
      >
        {/* Mobile-only drawer header: one tap back to the map */}
        <div className="sm:hidden flex items-center justify-between px-3 py-2 border-b border-zinc-800/80 bg-black/30">
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
            Maps panel
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] text-[11px] font-black flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> View Map
          </button>
        </div>

        {/* Top Mode Tabs */}
        <div className="p-2.5 border-b border-zinc-800/80 grid grid-cols-6 gap-1 bg-black/40">
          {[
            { id: 'explore' as const, label: 'Explore', Icon: Compass },
            { id: 'directions' as const, label: 'Routes', Icon: Navigation },
            { id: 'saved' as const, label: 'Saved', Icon: Bookmark },
            { id: 'history' as const, label: 'History', Icon: History },
            { id: 'geofences' as const, label: 'Zones', Icon: Shield },
            { id: 'driver' as const, label: 'Driver', Icon: Truck },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-1 text-[10px] font-bold cursor-pointer transition-all ${
                activeTab === id
                  ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black shadow-sm'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Left Drawer Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {activeTab === 'explore' && (
            <>
              {/* Quick Sidebar Categories Grid */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                    Discover Categories
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllCategories(!showAllCategories)}
                    className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer"
                  >
                    {showAllCategories ? 'Show Less' : `All Categories (${PLACE_CATEGORY_CHIPS.length})`}
                  </button>
                </div>

                {!showAllCategories ? (
                  <div className="grid grid-cols-3 gap-1.5">
                    {quickNavItems.map(({ id, label, Icon }) => {
                      const active = selectedCategory?.id === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleQuickCategorySelect(id)}
                          className={`p-2 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 truncate cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#FF9800]/20 border-[#FF9800]/60 text-sky-300'
                              : 'bg-zinc-900/70 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                          <span className="truncate">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {(
                      [
                        'Food & Restaurants',
                        'Shopping',
                        'Healthcare',
                        'Transportation',
                        'Financial',
                        'Education',
                        'Other Services',
                      ] as const
                    ).map(group => (
                      <div key={group} className="space-y-1">
                        <span className="text-[10px] font-black uppercase text-sky-400 block">{group}</span>
                        <div className="flex flex-wrap gap-1">
                          {PLACE_CATEGORY_CHIPS.filter(c => c.group === group).map(chip => (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={() => {
                                setSelectedCategory(chip);
                                fetchNearbyByCategory(
                                  chip,
                                  userLocation?.lat ?? viewportCenter.lat,
                                  userLocation?.lng ?? viewportCenter.lng
                                );
                              }}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer border ${
                                selectedCategory?.id === chip.id
                                  ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] border-[#FF9800]/50'
                                  : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                              }`}
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Nearby Results Panel */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white">
                    {selectedCategory ? `Nearby ${selectedCategory.label}` : 'Search Results'} ({places.length})
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400">Sorted by distance</span>
                </div>

                {placesLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3, 4].map(n => (
                      <div key={n} className="h-20 rounded-2xl bg-zinc-900/70 border border-zinc-800 animate-pulse" />
                    ))}
                  </div>
                ) : placesError ? (
                  <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-2">
                    <p>{placesError}</p>
                    <button
                      type="button"
                      onClick={() =>
                        selectedCategory &&
                        fetchNearbyByCategory(
                          selectedCategory,
                          userLocation?.lat ?? viewportCenter.lat,
                          userLocation?.lng ?? viewportCenter.lng
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-rose-500 text-white font-bold text-xs cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : places.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl bg-zinc-900/50 border border-zinc-800 text-xs text-zinc-400">
                    No places returned for this area. Move map and click <strong>Search This Area</strong> or try another category.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {places.map(place => {
                      const isSel = selectedPlace?.placeId === place.placeId;
                      return (
                        <div
                          key={place.placeId}
                          onClick={() => handleSelectPlace(place)}
                          className={`p-3 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                            isSel
                              ? 'bg-[#FF9800]/15 border-[#FF9800]/60 shadow-md'
                              : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-black text-xs text-white leading-snug">{place.name}</h4>
                            {place.distanceMeters !== undefined && (
                              <span className="text-[10px] font-mono font-bold text-emerald-400 shrink-0">
                                {place.distanceMeters < 1000
                                  ? `${place.distanceMeters} m`
                                  : `${(place.distanceMeters / 1000).toFixed(1)} km`}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 line-clamp-2">{place.address}</p>
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 font-semibold">
                              {place.primaryCategory}
                              {place.rating ? ` • ${place.rating} ★` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleGetDirectionsToPlace(place);
                              }}
                              className="text-[11px] font-black text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Navigation className="w-3 h-3" /> Directions
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'directions' && (
            <DirectionsPlannerPanel
              originStop={originStop}
              destinationStop={destinationStop}
              waypoints={waypoints}
              mode={travelMode}
              preference={routePreference}
              routes={routes}
              activeRouteIdx={activeRouteIdx}
              loadingRoute={loadingRoute}
              isNavigating={isNavigating}
              isNavPaused={isNavPaused}
              voiceEnabled={voiceEnabled}
              activeStepIdx={isNavigating && navGuidance ? navGuidance.stepIdx : activeStepIdx}
              nearestRoadInfo={nearestRoadInfo}
              speedLimitInfo={speedLimitInfo}
              userSpeedKmph={userLocation?.speedKmph}
              onModeChange={m => setTravelMode(m)}
              onPreferenceChange={p => setRoutePreference(p)}
              onUseCurrentLocationAsOrigin={() => {
                if (userLocation) {
                  setOriginStop({
                    id: 'gps-orig',
                    name: userLocation.address || 'Current GPS Location',
                    lat: userLocation.lat,
                    lng: userLocation.lng,
                  });
                } else {
                  requestCurrentLocation(true);
                }
              }}
              onSearchStopRequest={slot => {
                setSearchSlotTarget(slot);
                searchInputRef.current?.focus();
                showToast(
                  slot === 'origin'
                    ? 'Search and pick starting point above'
                    : slot === 'destination'
                    ? 'Search and pick destination above'
                    : 'Search and pick intermediate stop above'
                );
              }}
              onRemoveWaypoint={id => setWaypoints(prev => prev.filter(w => w.id !== id))}
              onMoveWaypoint={(idx, dir) => {
                setWaypoints(prev => {
                  const arr = [...prev];
                  const target = idx + dir;
                  if (target < 0 || target >= arr.length) return prev;
                  [arr[idx], arr[target]] = [arr[target], arr[idx]];
                  return arr;
                });
              }}
              onOptimizeStops={handleOptimizeStops}
              onCalculateRoute={() => calculateRoute()}
              onSelectRouteIndex={idx => setActiveRouteIdx(idx)}
              onClearRoute={() => {
                setRoutes([]);
                setIsNavigating(false);
                setIsNavPaused(false);
                setWaypoints([]);
              }}
              onStartNavigation={() => {
                setIsNavigating(true);
                setIsNavPaused(false);
                // On phones the planner is a full-width drawer; reveal the guidance map immediately
                if (typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches) {
                  setSidebarOpen(false);
                }
                // The navigation watch requests GPS itself, so guidance opens without a location modal
                showToast('Turn-by-turn navigation started.');
              }}
              onTogglePauseNavigation={() => setIsNavPaused(p => !p)}
              onStopNavigation={() => {
                setIsNavigating(false);
                setIsNavPaused(false);
              }}
              onToggleVoice={() => setVoiceEnabled(v => !v)}
              onFocusStep={loc => fireMapSignal('flyTo', loc, 16)}
            />
          )}

          {activeTab === 'saved' && (
            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400">
                Saved Places ({savedPlaces.length})
              </h3>
              {savedPlaces.length === 0 ? (
                <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-400 text-center space-y-2">
                  <Bookmark className="w-6 h-6 text-sky-400 mx-auto" />
                  <p>Select any shop, restaurant, or pin on the map and tap <strong>Save Place</strong> to store Home, Work, or Favourites.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {savedPlaces.map(sp => (
                    <div key={sp.id} className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-black">
                          {sp.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedPlace(sp.id)}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <h4 className="text-xs font-black text-white">{sp.name}</h4>
                      <p className="text-[11px] text-zinc-400 line-clamp-2">{sp.address}</p>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => fireMapSignal('flyTo', [sp.lng, sp.lat], 15.5)}
                          className="text-[11px] font-bold text-blue-400 hover:underline cursor-pointer"
                        >
                          View on Map
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleGetDirectionsToPlace({
                              placeId: sp.placeId || sp.id,
                              name: sp.name,
                              address: sp.address,
                              lat: sp.lat,
                              lng: sp.lng,
                              types: [],
                              primaryCategory: sp.label,
                              source: 'OLA_MAPS',
                            })
                          }
                          className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer"
                        >
                          Navigate
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-zinc-400">
                    Recent Searches ({recentSearches.length})
                  </span>
                  {recentSearches.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setRecentSearches([]);
                        localStorage.removeItem(`portex_map_searches_${userId}`);
                      }}
                      className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
                {recentSearches.length === 0 ? (
                  <p className="text-xs text-zinc-500">No recent searches yet.</p>
                ) : (
                  <div className="space-y-1">
                    {recentSearches.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setSearchQuery(q);
                          searchInputRef.current?.focus();
                        }}
                        className="w-full p-2.5 rounded-xl bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800 text-left text-xs text-zinc-200 flex items-center gap-2 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span className="truncate">{q}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-zinc-800">
                <span className="text-xs font-black uppercase tracking-wider text-zinc-400 block">
                  Route History ({routeHistory.length})
                </span>
                {routeHistory.length === 0 ? (
                  <p className="text-xs text-zinc-500">No routes calculated yet.</p>
                ) : (
                  <div className="space-y-2">
                    {routeHistory.map(rh => (
                      <button
                        key={rh.id}
                        type="button"
                        onClick={() => {
                          const o = { id: `${rh.id}-o`, name: rh.originName, lat: rh.origin[1], lng: rh.origin[0] };
                          const d = { id: `${rh.id}-d`, name: rh.destinationName, lat: rh.destination[1], lng: rh.destination[0] };
                          setOriginStop(o);
                          setDestinationStop(d);
                          setActiveTab('directions');
                          calculateRoute(o, d);
                        }}
                        className="w-full p-3 rounded-2xl bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800 text-left space-y-1 cursor-pointer"
                      >
                        <p className="text-xs font-bold text-white truncate">
                          {rh.originName} &rarr; {rh.destinationName}
                        </p>
                        <div className="flex items-center justify-between text-[10px] text-zinc-400">
                          <span className="uppercase font-bold text-sky-400">{rh.mode}</span>
                          <span>
                            {(rh.distanceMeters / 1000).toFixed(1)} km &bull; {Math.round(rh.durationSeconds / 60)} min
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'geofences' && (
            <div className="space-y-4">
              <form onSubmit={handleCreateGeofence} className="p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-2.5 text-xs">
                <h3 className="font-black text-sky-400 flex items-center gap-1.5">
                  <Shield className="w-4 h-4" /> Create Circular Geofence
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Centers on clicked pin, selected place, or current map view. Live entry/exit evaluated client &amp; server side.
                </p>
                <input
                  type="text"
                  value={newFenceName}
                  onChange={e => setNewFenceName(e.target.value)}
                  placeholder="Zone Name (e.g. Hazratganj Hub Zone)"
                  className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newFenceType}
                    onChange={e => setNewFenceType(e.target.value as any)}
                    className="px-2.5 py-2 rounded-xl bg-black border border-zinc-800 text-white"
                  >
                    <option value="DELIVERY_ZONE">Delivery Zone</option>
                    <option value="SERVICE_AREA">Service Area</option>
                    <option value="DRIVER_ZONE">Driver Zone</option>
                    <option value="RESTRICTED">Restricted Area</option>
                  </select>
                  <select
                    value={newFenceRadius}
                    onChange={e => setNewFenceRadius(Number(e.target.value))}
                    className="px-2.5 py-2 rounded-xl bg-black border border-zinc-800 text-white"
                  >
                    <option value={500}>500 m radius</option>
                    <option value={1500}>1.5 km radius</option>
                    <option value={3000}>3 km radius</option>
                    <option value={5000}>5 km radius</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black cursor-pointer"
                >
                  Save &amp; Render Geofence
                </button>
              </form>

              <div className="space-y-2">
                <span className="text-xs font-black uppercase text-zinc-400 block">
                  Saved Geofences ({geofences.length})
                </span>
                {geofences.map(gf => {
                  const inside =
                    userLocation !== null &&
                    haversineMetersClient(userLocation.lat, userLocation.lng, gf.centerLat, gf.centerLng) <=
                      gf.radiusMeters;
                  return (
                    <div key={gf.id} className="p-3 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">{gf.name}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteGeofence(gf.id)}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">
                          {gf.zoneType.replace(/_/g, ' ')} &bull; {gf.radiusMeters}m
                        </span>
                        {userLocation && (
                          <span className={`font-black ${inside ? 'text-emerald-400' : 'text-zinc-400'}`}>
                            {inside ? '● INSIDE ZONE' : '○ OUTSIDE ZONE'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => fireMapSignal('flyTo', [gf.centerLng, gf.centerLat], 14)}
                        className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer"
                      >
                        Center on Map
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'driver' && (
            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-[#FFB52E]/20 to-slate-900 border border-[#FF9800]/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-sky-300 flex items-center gap-1.5">
                    <Truck className="w-4 h-4" /> Driver Live Cockpit
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !driverMode;
                      setDriverMode(next);
                      if (next && permStatus !== 'granted') requestCurrentLocation(true);
                    }}
                    className={`px-3 py-1 rounded-full text-[10px] font-black cursor-pointer ${
                      driverMode ? 'bg-emerald-500 text-black' : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {driverMode ? 'DRIVER MODE ON' : 'ENABLE DRIVER MODE'}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-300">
                  Streams GPS heading, speed, nearest-road snap telemetry, and multi-stop delivery navigation.
                </p>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2.5 rounded-xl bg-black/60 border border-zinc-800">
                    <span className="text-[10px] text-zinc-400 block">Live Speed</span>
                    <span className="font-mono font-black text-sky-400 text-sm">
                      {userLocation?.speedKmph ?? 0} km/h
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/60 border border-zinc-800">
                    <span className="text-[10px] text-zinc-400 block">Heading</span>
                    <span className="font-mono font-black text-white text-sm">
                      {Math.round(userLocation?.heading ?? 0)}&deg;
                    </span>
                  </div>
                </div>

                {nearestRoadInfo && (
                  <p className="text-[11px] text-emerald-300 font-mono">
                    Snapped Road: {nearestRoadInfo.lat.toFixed(5)}, {nearestRoadInfo.lng.toFixed(5)} (±
                    {nearestRoadInfo.distanceMeters.toFixed(1)}m)
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <Link
                    href="/driver"
                    className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-center"
                  >
                    Open Dispatch &amp; OTP Terminal
                  </Link>
                </div>
              </div>

              {activeDriverTrip && (
                <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2">
                  <span className="text-[10px] font-black uppercase text-emerald-400 block">
                    Active PORTEX Trip: #{activeDriverTrip.trackingNumber}
                  </span>
                  <p className="font-bold text-white">{activeDriverTrip.packageType}</p>
                  <p className="text-[11px] text-zinc-400">From: {activeDriverTrip.pickup.address}</p>
                  <p className="text-[11px] text-zinc-400">To: {activeDriverTrip.drop.address}</p>
                  <button
                    type="button"
                    onClick={() => {
                      const orig = {
                        id: 'drv-orig',
                        name: activeDriverTrip.pickup.address,
                        lat: activeDriverTrip.pickup.lat,
                        lng: activeDriverTrip.pickup.lng,
                      };
                      const dest = {
                        id: 'drv-dest',
                        name: activeDriverTrip.drop.address,
                        lat: activeDriverTrip.drop.lat,
                        lng: activeDriverTrip.drop.lng,
                      };
                      setOriginStop(orig);
                      setDestinationStop(dest);
                      setActiveTab('directions');
                      calculateRoute(orig, dest);
                    }}
                    className="w-full py-2 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-bold cursor-pointer"
                  >
                    Load Trip Route on Full Map
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* MAIN FULL-SCREEN INTERACTIVE MAP AREA */}
      <div className="relative flex-1 h-full min-w-0">
        <FullInteractiveMap
          tileApiKey={tileApiKey}
          activeStyleId={activeStyleId}
          is3DEnabled={is3DEnabled}
          showTrafficOverlay={showTrafficOverlay}
          showPois={showPois}
          showGeofences={showGeofences}
          center={mapCenter}
          userLocation={userLocation}
          driverPose={mapDriverPose}
          places={places}
          savedPlaces={savedPlaces}
          selectedPlace={selectedPlace}
          clickedPin={clickedPin}
          routes={routes}
          activeRouteIdx={activeRouteIdx}
          routeOrigin={originStop ? [originStop.lng, originStop.lat] : null}
          routeDestination={destinationStop ? [destinationStop.lng, destinationStop.lat] : null}
          routeWaypoints={waypoints.map(w => [w.lng, w.lat])}
          geofences={geofences}
          categoryColor={selectedCategory?.color}
          mapActionSignal={mapActionSignal}
          navigation={
            isNavigating && navGuidance
              ? { distanceToNextTurnMeters: navGuidance.distanceToTurnMeters }
              : null
          }
          destinationLabel={destinationStop?.name ?? ''}
          onSelectPlace={handleSelectPlace}
          onSelectRouteIndex={idx => setActiveRouteIdx(idx)}
          onMapClickCoordinate={handleMapClickCoordinate}
          onViewportMoved={(lat, lng) => {
            setViewportCenter({ lat, lng });
            setShowSearchAreaBtn(true);
          }}
        />

        {/* GOOGLE MAPS-STYLE GUIDANCE OVERLAY WHILE NAVIGATION IS RUNNING */}
        {isNavigating && activeRoute && navGuidance && (
          <NavigationHud
            leg="destination"
            destinationName={destinationStop?.name}
            currentRoad={navSteps[navGuidance.stepIdx]?.roadName ?? ''}
            nextTurn={navGuidance.nextTurn}
            thenTurn={navGuidance.thenTurn}
            steps={navSteps}
            currentStepIdx={navGuidance.stepIdx}
            distanceToTurnMeters={navGuidance.distanceToTurnMeters}
            remainingMeters={navGuidance.remainingMeters}
            remainingSeconds={navGuidance.remainingSeconds}
            summary={`${formatRouteDistance(activeRoute.distanceMeters)} • ${Math.max(
              1,
              Math.round(activeRoute.durationSeconds / 60)
            )} min • ${navSteps.length} steps`}
            speedKmph={userLocation?.speedKmph ?? 0}
            gpsGranted={permStatus === 'granted'}
            onEnableGps={() => requestCurrentLocation(true)}
            onExit={() => {
              setIsNavigating(false);
              setIsNavPaused(false);
            }}
            onFocusStep={location => fireMapSignal('flyTo', location, 17)}
          />
        )}

        {/* FLOATING TOP SEARCH BAR & CONTROLS OVERLAY */}
        <div
          className={`absolute top-3 left-3 right-3 z-20 flex-col gap-2 pointer-events-none ${
            isNavigating ? 'hidden' : 'flex'
          }`}
        >
          <div className="flex items-center gap-2 pointer-events-auto flex-wrap">
            {/* Sidebar Collapse Button */}
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-3 rounded-2xl bg-[#0c0c11]/95 hover:bg-zinc-900 text-white border border-zinc-700/80 shadow-xl backdrop-blur-xl cursor-pointer shrink-0"
              title={sidebarOpen ? 'Hide side panel' : 'Open Explore panel'}
            >
              {sidebarOpen ? <ChevronLeft className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            {/* Google Maps-Style Floating Search Bar */}
            <div className="relative flex-1 min-w-[220px] max-w-xl">
              <form
                onSubmit={handleFullTextSearch}
                className="flex items-center bg-[#0c0c11]/95 backdrop-blur-xl border border-[#FF9800]/35 rounded-2xl shadow-2xl px-3 py-1.5 gap-2"
              >
                <Search className="w-4 h-4 text-sky-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setShowAutocomplete(true)}
                  onChange={e => {
                    setSearchQuery(e.target.value);
                    setShowAutocomplete(true);
                  }}
                  placeholder={
                    searchSlotTarget === 'origin'
                      ? 'Search starting location...'
                      : searchSlotTarget === 'destination'
                      ? 'Search destination...'
                      : searchSlotTarget === 'addWaypoint'
                      ? 'Search stop to add...'
                      : 'Search shops, hospitals, cities, PIN codes, landmarks...'
                  }
                  className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-zinc-400 focus:outline-none py-1"
                />
                {searchLoading && <RefreshCw className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />}
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setAutocompleteResults([]);
                    }}
                    className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('directions');
                    setSidebarOpen(true);
                  }}
                  className="p-1.5 rounded-xl bg-sky-500/20 hover:bg-[#FF9800] text-sky-300 hover:text-white transition-colors cursor-pointer shrink-0"
                  title="Directions & Route Planner"
                >
                  <Navigation className="w-4 h-4" />
                </button>
              </form>

              {/* Autocomplete & Recent Searches Dropdown */}
              {showAutocomplete && (autocompleteResults.length > 0 || (searchQuery.length < 2 && recentSearches.length > 0)) && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-2xl bg-[#0e0e14]/98 backdrop-blur-2xl border border-zinc-700 shadow-2xl max-h-72 overflow-y-auto z-50 divide-y divide-zinc-800/70">
                  {autocompleteResults.length > 0
                    ? autocompleteResults.map(item => (
                        <button
                          key={item.placeId}
                          type="button"
                          onClick={() => handleSelectSuggestion(item)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-zinc-800/80 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{item.name}</p>
                            <p className="text-[11px] text-zinc-400 truncate">{item.address}</p>
                          </div>
                          {item.distanceMeters !== undefined && (
                            <span className="text-[10px] font-mono text-sky-400 shrink-0">
                              {(item.distanceMeters / 1000).toFixed(1)} km
                            </span>
                          )}
                        </button>
                      ))
                    : recentSearches.slice(0, 5).map((term, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setSearchQuery(term);
                            setShowAutocomplete(true);
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-zinc-800/80 flex items-center gap-2 text-xs text-zinc-300 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="truncate">{term}</span>
                        </button>
                      ))}
                </div>
              )}
            </div>

            {/* Action Pills: Current Location, Layers, Location Permission Status, Profile */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => requestCurrentLocation(true)}
                className={`px-3 py-2.5 rounded-2xl border shadow-xl backdrop-blur-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  permStatus === 'granted'
                    ? 'bg-[#0c0c11]/95 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#0c0c11]/95 border-[#FF9800]/40 text-sky-300'
                }`}
                title="Detect Current Location"
              >
                <LocateFixed className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap text-[11px] sm:text-xs">
                  {permStatus === 'granted'
                    ? userLocation?.accuracy
                      ? `GPS ±${userLocation.accuracy}m`
                      : 'GPS Active'
                    : permStatus === 'denied'
                    ? 'Location Blocked'
                    : 'Allow GPS'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowLayersMenu(!showLayersMenu)}
                className={`px-3 py-2.5 rounded-2xl border shadow-xl backdrop-blur-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  showLayersMenu
                    ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] border-[#FF9800]/50 font-black'
                    : 'bg-[#0c0c11]/95 border-zinc-700 text-white'
                }`}
                title="Map Styles & Layers"
              >
                <Layers className="w-4 h-4" />
                <span className="hidden sm:inline">Layers</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDriverMode(!driverMode);
                  if (!driverMode) {
                    setActiveTab('driver');
                    setSidebarOpen(true);
                  }
                }}
                className={`px-3 py-2.5 rounded-2xl border shadow-xl backdrop-blur-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  driverMode
                    ? 'bg-emerald-500 text-black border-emerald-400 font-black'
                    : 'bg-[#0c0c11]/95 border-zinc-700 text-zinc-200'
                }`}
                title="Toggle Driver Mode"
              >
                <Truck className="w-4 h-4" />
                <span className="hidden xl:inline">{driverMode ? 'Driver Mode' : 'User Mode'}</span>
              </button>

              <Link
                href="/dashboard"
                className="p-2.5 rounded-2xl bg-[#0c0c11]/95 hover:bg-zinc-900 border border-zinc-700 text-zinc-200 shadow-xl"
                title="Account & Settings"
              >
                <UserIcon className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Interactive Category Chips Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pointer-events-auto no-scrollbar">
            {PLACE_CATEGORY_CHIPS.filter(c => QUICK_EXPLORE_IDS.includes(c.id)).map(chip => {
              const active = selectedCategory?.id === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(chip);
                    fetchNearbyByCategory(
                      chip,
                      userLocation?.lat ?? viewportCenter.lat,
                      userLocation?.lng ?? viewportCenter.lng
                    );
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border shadow-md backdrop-blur-xl cursor-pointer transition-all ${
                    active
                      ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] border-[#FF9800]/50 font-black'
                      : 'bg-[#0c0c11]/90 hover:bg-zinc-900 text-zinc-200 border-zinc-700/80'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Search This Area Floating Pill */}
          {showSearchAreaBtn && selectedCategory && (
            <div className="flex justify-center pointer-events-none">
              <button
                type="button"
                onClick={() => {
                  setShowSearchAreaBtn(false);
                  fetchNearbyByCategory(selectedCategory, viewportCenter.lat, viewportCenter.lng);
                }}
                className="pointer-events-auto px-4 py-1.5 rounded-full bg-white text-slate-900 font-black text-xs shadow-2xl border border-sky-400 hover:bg-[#FF9800] hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search this area</span>
              </button>
            </div>
          )}

          {/* Persistent non-intrusive Location Status Banner when denied, unavailable, or dismissed */}
          {(permStatus === 'denied' || permStatus === 'unavailable' || (permStatus === 'prompt' && !permModalOpen)) && (
            <div className="pointer-events-auto self-start max-w-xl px-3.5 py-2 rounded-2xl bg-[#0e0e14]/95 border border-[#FF9800]/40 backdrop-blur-xl shadow-xl flex items-center gap-2.5 text-xs">
              <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="text-zinc-200 truncate">
                {permStatus === 'denied'
                  ? 'Location blocked in browser settings.'
                  : permStatus === 'unavailable'
                  ? 'GPS unavailable right now.'
                  : 'Allow location to see nearby shops & live navigation.'}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (permStatus === 'denied' || permStatus === 'unavailable') {
                    setPermModalOpen(true);
                  } else {
                    requestCurrentLocation(true);
                  }
                }}
                className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-[11px] shrink-0 cursor-pointer"
              >
                {permStatus === 'denied' ? 'How to Allow' : 'Enable GPS'}
              </button>
              <button
                type="button"
                onClick={() => searchInputRef.current?.focus()}
                className="px-2.5 py-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Search City
              </button>
            </div>
          )}
        </div>

        {/* FLOATING MAP LAYERS POPOVER */}
        {showLayersMenu && !isNavigating && (
          <div className="absolute top-16 right-14 z-30 w-72 p-4 rounded-3xl bg-[#0e0e14]/95 backdrop-blur-2xl border border-[#FF9800]/35 shadow-2xl text-white space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-sky-400">
                Ola Maps Styles &amp; Layers
              </span>
              <button type="button" onClick={() => setShowLayersMenu(false)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {mapStyles.map(st => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setActiveStyleId(st.id);
                    if (st.is3DCapable) setIs3DEnabled(true);
                  }}
                  className={`p-2 rounded-xl border text-left text-[11px] cursor-pointer ${
                    activeStyleId === st.id
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-black'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  {st.name}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-zinc-800 text-xs">
              {[
                { label: '3D Map Tilt & Buildings', val: is3DEnabled, toggle: () => setIs3DEnabled(v => !v) },
                { label: 'Traffic Congestion Overlay', val: showTrafficOverlay, toggle: () => setShowTrafficOverlay(v => !v) },
                { label: 'Business / POI Markers', val: showPois, toggle: () => setShowPois(v => !v) },
                { label: 'Geofence Boundaries', val: showGeofences, toggle: () => setShowGeofences(v => !v) },
              ].map(opt => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={opt.toggle}
                  className="w-full py-1.5 px-2.5 rounded-xl bg-zinc-900/70 hover:bg-zinc-800 flex items-center justify-between cursor-pointer"
                >
                  <span className="text-zinc-200">{opt.label}</span>
                  <span className={`text-[10px] font-black ${opt.val ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    {opt.val ? 'ON' : 'OFF'}
                  </span>
                </button>
              ))}
            </div>

            {showTrafficOverlay && (
              <div className="p-2 rounded-xl bg-black/50 border border-zinc-800 text-[10px] space-y-1">
                <span className="font-bold text-zinc-400 block">Traffic Legend (from Ola Advisory):</span>
                <div className="flex items-center justify-between">
                  <span className="text-emerald-400">● Low</span>
                  <span className="text-orange-400">● Moderate</span>
                  <span className="text-red-400">● Heavy</span>
                  <span className="text-red-700 font-black">● Severe</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* RIGHT FLOATING MAP CONTROLS (overview) */}
        <div
          className={
            isNavigating
              ? 'hidden'
              : 'absolute bottom-24 sm:bottom-8 right-3 z-20 flex flex-col gap-1.5'
          }
        >
          <button
            type="button"
            onClick={() => fireMapSignal('zoomIn')}
            className="w-10 h-10 rounded-2xl bg-[#0c0c11]/95 hover:bg-zinc-900 text-white border border-zinc-700 flex items-center justify-center shadow-xl cursor-pointer"
            title="Zoom In"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => fireMapSignal('zoomOut')}
            className="w-10 h-10 rounded-2xl bg-[#0c0c11]/95 hover:bg-zinc-900 text-white border border-zinc-700 flex items-center justify-center shadow-xl cursor-pointer"
            title="Zoom Out"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => fireMapSignal('north')}
            className="w-10 h-10 rounded-2xl bg-[#0c0c11]/95 hover:bg-zinc-900 text-sky-400 border border-zinc-700 flex items-center justify-center shadow-xl cursor-pointer"
            title="Reset Compass North"
          >
            <Compass className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (userLocation) fireMapSignal('recenter', [userLocation.lng, userLocation.lat], 15);
              else requestCurrentLocation(true);
            }}
            className="w-10 h-10 rounded-2xl bg-[#0c0c11]/95 hover:bg-zinc-900 text-blue-400 border border-blue-500/40 flex items-center justify-center shadow-xl cursor-pointer"
            title="My Current Location"
          >
            <LocateFixed className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!document.fullscreenElement) {
                workspaceRef.current?.requestFullscreen().catch(() => {});
              } else {
                document.exitFullscreen().catch(() => {});
              }
            }}
            className="w-10 h-10 rounded-2xl bg-[#0c0c11]/95 hover:bg-zinc-900 text-zinc-300 border border-zinc-700 flex items-center justify-center shadow-xl cursor-pointer"
            title="Toggle Fullscreen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>

        {/* GUIDANCE CAMERA CONTROLS: NORTH-UP TOGGLE + RESUME FOLLOWING */}
        {isNavigating && (
          <div className="absolute right-3 top-56 z-30 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => fireMapSignal('north')}
              className="w-10 h-10 rounded-full bg-white dark:bg-[#202124] text-blue-600 dark:text-[#8ab4f8] border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shadow-lg cursor-pointer"
              title="North up"
            >
              <Compass className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => fireMapSignal('recenter')}
              className="w-10 h-10 rounded-full bg-white dark:bg-[#202124] text-blue-600 dark:text-[#8ab4f8] border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shadow-lg cursor-pointer"
              title="Recenter on the route"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* SELECTED PLACE GOOGLE MAPS-STYLE INFO CARD */}
        {!isNavigating && selectedPlace && (
          <div className="absolute bottom-4 left-3 right-16 sm:right-auto sm:w-[390px] z-30">
            <BusinessDetailsCard
              place={selectedPlace}
              elevationMeters={selectedPlaceElevation}
              alternatives={places.filter(p => p.placeId !== selectedPlace.placeId).slice(0, 3)}
              isSaved={savedPlaces.some(sp => sp.placeId === selectedPlace.placeId || sp.name === selectedPlace.name)}
              onClose={() => setSelectedPlace(null)}
              onGetDirections={handleGetDirectionsToPlace}
              onSavePlace={handleSavePlace}
              onSelectAlternative={handleSelectPlace}
            />
          </div>
        )}

        {/* CLICKED MAP PIN REVERSE-GEOCODE CARD */}
        {!isNavigating && !selectedPlace && clickedPin && (
          <div className="absolute bottom-4 left-3 right-16 sm:right-auto sm:w-[370px] z-30 p-4 rounded-3xl bg-[#0e0e14]/95 backdrop-blur-2xl border border-[#FF9800]/40 shadow-2xl text-white space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-black uppercase text-sky-400 block">
                  Dropped Map Pin (Reverse Geocoded)
                </span>
                <p className="text-xs font-bold text-white mt-0.5 leading-snug">
                  {clickedPin.address}
                </p>
                <div className="flex items-center gap-3 text-[10px] font-mono text-zinc-400 mt-1">
                  <span>{clickedPin.lat.toFixed(5)}, {clickedPin.lng.toFixed(5)}</span>
                  {typeof clickedPin.elevation === 'number' && (
                    <span className="flex items-center gap-1 text-cyan-300">
                      <Mountain className="w-3 h-3" /> {clickedPin.elevation}m
                    </span>
                  )}
                </div>
              </div>
              <button type="button" onClick={() => setClickedPin(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleGetDirectionsToPlace({
                    placeId: `pin-${Date.now()}`,
                    name: clickedPin.address?.split(',')[0] || 'Dropped Pin',
                    address: clickedPin.address || '',
                    lat: clickedPin.lat,
                    lng: clickedPin.lng,
                    types: [],
                    primaryCategory: 'Dropped Pin',
                    source: 'OLA_MAPS',
                  })
                }
                className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" /> Directions Here
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSavePlace(
                    {
                      placeId: `pin-${Date.now()}`,
                      name: clickedPin.address?.split(',')[0] || 'Saved Pin',
                      address: clickedPin.address || '',
                      lat: clickedPin.lat,
                      lng: clickedPin.lng,
                      types: [],
                      primaryCategory: 'Custom Pin',
                      source: 'OLA_MAPS',
                    },
                    'Favourite'
                  )
                }
                className="py-2 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs cursor-pointer"
              >
                Save Pin
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
