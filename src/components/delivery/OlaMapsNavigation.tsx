'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Navigation,
  KeyRound,
  CheckCircle2,
  Phone,
  Radio,
  Volume2,
  VolumeX,
  MapPin,
  Sparkles,
  Route as RouteIcon,
  ChevronDown,
  ChevronUp,
  Flag,
  LocateFixed,
  ShieldAlert,
  Compass,
} from 'lucide-react';
import { DeliveryBooking } from '@/types';
import confetti from 'canvas-confetti';
import { usePortex } from '@/lib/store/portexStore';
import RealMapCanvas from '@/components/delivery/RealMapCanvas';
import NavigationHud from '@/components/delivery/NavigationHud';
import { renderManeuverIcon } from '@/components/delivery/maneuverIcons';
import {
  cumulativeRouteMeters,
  haversineMeters,
  interpolateAlongRoute,
  nearestRouteIndex,
} from '@/lib/utils/routeGeometry';
import LocationPermissionModal, {
  type LocationPermissionStatus,
} from '@/components/maps/LocationPermissionModal';
import type { RouteDirectionStep } from '@/app/api/maps/directions/route';

interface OlaMapsNavigationProps {
  booking: DeliveryBooking & {
    driverLat?: number;
    driverLng?: number;
    driverHeading?: number;
    driverSpeedKmph?: number;
    stops?: Array<{ lat: number; lng: number; address?: string; stopType?: string }>;
    pricing?: any;
  };
  isDriverView?: boolean;
  onPickupOtpSubmit?: (otp: string) => Promise<boolean> | boolean;
  onDropOtpSubmit?: (otp: string) => Promise<boolean> | boolean;
  onArrivedAtDrop?: () => void;
}

function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters)} m`;
}

export default function OlaMapsNavigation({
  booking,
  isDriverView = true,
  onPickupOtpSubmit,
  onDropOtpSubmit,
  onArrivedAtDrop,
}: OlaMapsNavigationProps) {
  const [pickupOtp, setPickupOtp] = useState('');
  const [dropOtp, setDropOtp] = useState('');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speed, setSpeed] = useState(0);
  const [isSimulating, setIsSimulating] = useState(false);
  const [showDirectionsList, setShowDirectionsList] = useState(true);
  const [focusPoint, setFocusPoint] = useState<[number, number] | null>(null);
  // Google Maps-style guidance mode, started from the ride map's Start button; a driver's choice
  // sticks for the ride across reloads and page switches
  const [navMode, setNavMode] = useState(() => {
    if (typeof window === 'undefined' || !isDriverView) return false;
    try {
      return sessionStorage.getItem(`portex_nav_mode_${booking.id}`) === '1';
    } catch {
      return false;
    }
  });
  const [driverHeading, setDriverHeading] = useState<number | null>(null);
  const { theme } = usePortex();

  const [progress, setProgress] = useState(
    booking.status === 'DELIVERED'
      ? 1.0
      : booking.status === 'OUT_FOR_DELIVERY'
      ? 0.98
      : 0.0
  );

  const [lastSpokenStep, setLastSpokenStep] = useState<number>(-1);

  const defaultOrigin: [number, number] = [booking.pickup.lng || 81.0065, booking.pickup.lat || 26.8505];
  const defaultDest: [number, number] = [booking.drop.lng || 80.9452, booking.drop.lat || 26.8854];

  const [originCoord, setOriginCoord] = useState<[number, number]>(defaultOrigin);
  const [destCoord, setDestCoord] = useState<[number, number]>(defaultDest);
  const [routeCoordinates, setRouteCoordinates] = useState<[number, number][]>([defaultOrigin, defaultDest]);
  const [routeDistanceMeters, setRouteDistanceMeters] = useState<number>((booking.distanceKm || 8.4) * 1000);
  const [routeDurationSeconds, setRouteDurationSeconds] = useState<number>((booking.durationMins || 22) * 60);
  const [routeProvider, setRouteProvider] = useState<'OLA_MAPS' | 'OSRM_LIVE' | 'FALLBACK'>('OSRM_LIVE');
  const [olaHttpStatus, setOlaHttpStatus] = useState<number>(0);
  const [routeLoading, setRouteLoading] = useState<boolean>(true);
  const [tileApiKey, setTileApiKey] = useState<string>('');
  const [permStatus, setPermStatus] = useState<LocationPermissionStatus>('checking');
  const [permModalOpen, setPermModalOpen] = useState<boolean>(false);
  const [permErrorMsg, setPermErrorMsg] = useState<string | null>(null);
  const [driverGpsPoint, setDriverGpsPoint] = useState<[number, number] | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [routeDeviationMeters, setRouteDeviationMeters] = useState<number | null>(null);
  const [reroutingNotice, setReroutingNotice] = useState<string | null>(null);
  const lastRerouteAtRef = React.useRef<number>(0);
  const lastRouteFetchRef = React.useRef<{ lat: number; lng: number; leg: string; at: number } | null>(null);

  const requestDriverGps = (showErrorModal = true) => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setPermStatus('unavailable');
      setPermErrorMsg('Geolocation is not supported by this browser.');
      if (showErrorModal) setPermModalOpen(true);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude, accuracy, speed: gpsSpeed, heading } = pos.coords;
        setPermStatus('granted');
        setPermModalOpen(false);
        setPermErrorMsg(null);
        setDriverGpsPoint([longitude, latitude]);
        setGpsAccuracy(Math.round(accuracy));
        setDriverHeading(typeof heading === 'number' && Number.isFinite(heading) ? heading : null);
        if (typeof gpsSpeed === 'number' && !Number.isNaN(gpsSpeed)) {
          setSpeed(Math.round(gpsSpeed * 3.6));
        }
        setFocusPoint([longitude, latitude]);
      },
      err => {
        if (err.code === err.PERMISSION_DENIED) {
          setPermStatus('denied');
          setPermErrorMsg('Location access was denied. Allow GPS in browser settings or retry.');
        } else {
          setPermStatus('unavailable');
          setPermErrorMsg('Unable to acquire GPS signal right now.');
        }
        if (showErrorModal) setPermModalOpen(true);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  useEffect(() => {
    fetch('/api/olamaps/config')
      .then(r => r.json())
      .then(d => {
        if (d.success && d.tileApiKey) setTileApiKey(d.tileApiKey);
      })
      .catch(() => {});
  }, []);

  // Check geolocation permission on driver HUD mount and prompt cleanly if ungranted
  useEffect(() => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setPermStatus('unavailable');
      return;
    }

    let cleanupListener: (() => void) | undefined;

    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then(result => {
          const syncState = (state: PermissionState) => {
            if (state === 'granted') {
              setPermStatus('granted');
              setPermModalOpen(false);
              setPermErrorMsg(null);
              requestDriverGps(false);
            } else if (state === 'denied') {
              setPermStatus('denied');
              setPermErrorMsg('Location access is currently blocked in browser settings.');
            } else {
              setPermStatus('prompt');
              const dismissed = sessionStorage.getItem('portex_loc_prompt_dismissed');
              if (!dismissed && isDriverView) setPermModalOpen(true);
            }
          };

          syncState(result.state);
          const onChange = () => syncState(result.state);
          result.addEventListener?.('change', onChange);
          cleanupListener = () => result.removeEventListener?.('change', onChange);
        })
        .catch(() => {
          setPermStatus('prompt');
          const dismissed = sessionStorage.getItem('portex_loc_prompt_dismissed');
          if (!dismissed && isDriverView) setPermModalOpen(true);
        });
    } else {
      setPermStatus('prompt');
      const dismissed = sessionStorage.getItem('portex_loc_prompt_dismissed');
      if (!dismissed && isDriverView) setPermModalOpen(true);
    }

    return () => cleanupListener?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [navigationSteps, setNavigationSteps] = useState<RouteDirectionStep[]>([
    {
      instruction: `Depart from ${booking.pickup.address.split(',')[0]}`,
      roadName: 'Pickup Point',
      distanceMeters: 450,
      durationSeconds: 60,
      maneuver: 'depart',
      location: defaultOrigin,
    },
    {
      instruction: 'Follow main arterial corridor toward drop destination',
      roadName: 'Connecting Highway',
      distanceMeters: 6500,
      durationSeconds: 900,
      maneuver: 'straight',
      location: defaultOrigin,
    },
    {
      instruction: `Arrive at ${booking.drop.address.split(',')[0]} (${booking.drop.contactName})`,
      roadName: 'Drop Point',
      distanceMeters: 0,
      durationSeconds: 0,
      maneuver: 'destination',
      location: defaultDest,
    },
  ]);

  const statusStr = String(booking.status || '');
  const isPrePickup =
    statusStr === 'DRIVER_ASSIGNED' ||
    statusStr === 'DRIVER_ARRIVING_PICKUP' ||
    statusStr === 'DRIVER_ARRIVED_PICKUP' ||
    statusStr === 'PICKUP_OTP_VERIFIED';

  const isRideActive =
    statusStr === 'ITEM_PICKED_UP' ||
    statusStr === 'IN_TRANSIT' ||
    statusStr === 'NEAR_DESTINATION';

  const isDropReady = statusStr === 'OUT_FOR_DELIVERY' || statusStr === 'REACHED_DESTINATION';
  const isDelivered = statusStr === 'DELIVERED';

  // Verifying the pickup OTP starts the ride, so drop the driver straight into guidance; it ends on arrival
  const [rideWasActive, setRideWasActive] = useState(isRideActive);
  if (rideWasActive !== isRideActive) {
    setRideWasActive(isRideActive);
    setNavMode(isRideActive);
  }

  const waypointsKey = (booking.stops || [])
    .filter((s: any) => s.stopType === 'WAYPOINT')
    .map((s: any) => `${s.lat},${s.lng}`)
    .join('|');

  const fetchRouteFromCoords = React.useCallback(
    async (
      startLat: number,
      startLng: number,
      endLat: number,
      endLng: number,
      startAddr: string,
      endAddr: string,
      includeWaypoints = true
    ) => {
      setRouteLoading(true);
      try {
        const stopWaypoints = includeWaypoints
          ? (booking.stops || [])
              .filter((s: any) => s.stopType === 'WAYPOINT' && Number.isFinite(s.lat) && Number.isFinite(s.lng))
              .map((s: any) => ({ lat: s.lat, lng: s.lng }))
          : [];

        const res = await fetch('/api/maps/directions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            originLat: startLat,
            originLng: startLng,
            destLat: endLat,
            destLng: endLng,
            waypoints: stopWaypoints,
            originAddress: startAddr,
            destAddress: endAddr,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            if (Array.isArray(data.origin)) setOriginCoord(data.origin);
            if (Array.isArray(data.destination)) setDestCoord(data.destination);
            if (Array.isArray(data.coordinates) && data.coordinates.length >= 2) {
              setRouteCoordinates(data.coordinates);
            }
            if (Array.isArray(data.steps) && data.steps.length > 0) {
              setNavigationSteps(data.steps);
            }
            if (data.distanceMeters) setRouteDistanceMeters(data.distanceMeters);
            if (data.durationSeconds) setRouteDurationSeconds(data.durationSeconds);
            if (data.provider) setRouteProvider(data.provider);
            if (typeof data.olaMapsStatus === 'number') setOlaHttpStatus(data.olaMapsStatus);
          }
        }
      } catch {
        // Keep current fallback route
      } finally {
        setRouteLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [waypointsKey]
  );

  // Fetch real shortest route polyline + turn-by-turn directions from /api/maps/directions
  // Updates dynamically as the driver's live location moves toward pickup or destination (throttled: >=100m or >=12s)
  const pickupLegOriginLng =
    isDriverView && driverGpsPoint
      ? driverGpsPoint[0]
      : typeof booking.driverLng === 'number' && Number.isFinite(booking.driverLng)
      ? booking.driverLng
      : null;
  const pickupLegOriginLat =
    isDriverView && driverGpsPoint
      ? driverGpsPoint[1]
      : typeof booking.driverLat === 'number' && Number.isFinite(booking.driverLat)
      ? booking.driverLat
      : null;

  useEffect(() => {
    const legKey = isPrePickup ? `pickup:${booking.id}` : `drop:${booking.id}`;
    const hasDriverOrigin = pickupLegOriginLat !== null && pickupLegOriginLng !== null;

    if (isDriverView && isPrePickup && hasDriverOrigin) {
      const last = lastRouteFetchRef.current;
      const now = Date.now();
      const movedKm = last
        ? haversineDistanceKm(last.lat, last.lng, pickupLegOriginLat, pickupLegOriginLng)
        : Infinity;
      if (last && last.leg === legKey && movedKm < 0.1 && now - last.at < 12000) {
        return;
      }
      lastRouteFetchRef.current = { lat: pickupLegOriginLat, lng: pickupLegOriginLng, leg: legKey, at: now };
      fetchRouteFromCoords(
        pickupLegOriginLat,
        pickupLegOriginLng,
        booking.pickup.lat,
        booking.pickup.lng,
        'Driver Location',
        booking.pickup.address,
        false
      );
      return;
    }

    const last = lastRouteFetchRef.current;
    if (last && last.leg === legKey && last.lat === booking.pickup.lat && last.lng === booking.pickup.lng) {
      return;
    }
    lastRouteFetchRef.current = { lat: booking.pickup.lat, lng: booking.pickup.lng, leg: legKey, at: Date.now() };
    fetchRouteFromCoords(
      booking.pickup.lat,
      booking.pickup.lng,
      booking.drop.lat,
      booking.drop.lng,
      booking.pickup.address,
      booking.drop.address,
      true
    );
  }, [
    isDriverView,
    isPrePickup,
    booking.id,
    pickupLegOriginLat,
    pickupLegOriginLng,
    booking.pickup.lat,
    booking.pickup.lng,
    booking.drop.lat,
    booking.drop.lng,
    booking.pickup.address,
    booking.drop.address,
    fetchRouteFromCoords,
    isRideActive,
  ]);

  // Keep progress synced cleanly: Customer view projects live SSE driver coordinates onto route!
  useEffect(() => {
    if (isDelivered) {
      setProgress(1.0);
      setSpeed(0);
      setIsSimulating(false);
    } else if (isDropReady) {
      setProgress(0.98);
      setSpeed(0);
      setIsSimulating(false);
    } else if (!isDriverView && typeof booking.driverLat === 'number' && typeof booking.driverLng === 'number') {
      if (typeof booking.driverSpeedKmph === 'number') setSpeed(booking.driverSpeedKmph);
      if (isRideActive && routeCoordinates.length >= 2) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < routeCoordinates.length; i++) {
          const d = haversineDistanceKm(booking.driverLat, booking.driverLng, routeCoordinates[i][1], routeCoordinates[i][0]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        if (bestDist < 25) {
          setProgress(Number((bestIdx / Math.max(routeCoordinates.length - 1, 1)).toFixed(3)));
        }
      }
    } else if (!isRideActive) {
      setProgress(0.0);
      setSpeed(0);
      setIsSimulating(false);
    }
  }, [isRideActive, isDropReady, isDelivered, isDriverView, booking.driverLat, booking.driverLng, booking.driverSpeedKmph, routeCoordinates]);

  // Real Device GPS Listener whenever driver is Assigned/Pre-Pickup OR Ride is Active + Route Deviation Auto-Rerouting
  useEffect(() => {
    if ((!isRideActive && !(isDriverView && isPrePickup)) || typeof window === 'undefined' || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      pos => {
        const { latitude, longitude, speed: gpsSpeed, accuracy, heading } = pos.coords;
        setDriverGpsPoint([longitude, latitude]);
        setGpsAccuracy(Math.round(accuracy));
        setDriverHeading(typeof heading === 'number' && Number.isFinite(heading) ? heading : null);
        const speedKmph =
          typeof gpsSpeed === 'number' && !Number.isNaN(gpsSpeed) ? Math.round(gpsSpeed * 3.6) : 0;
        if (speedKmph > 0) setSpeed(speedKmph);

        // Broadcast real GPS telemetry to backend for live customer tracking
        if (isDriverView) {
          fetch(`/api/deliveries/${booking.id}/telemetry`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              lat: latitude,
              lng: longitude,
              heading: typeof heading === 'number' && !Number.isNaN(heading) ? heading : 0,
              speedKmph,
              accuracyM: Math.round(accuracy),
            }),
          }).catch(() => {});
        }

        // Compute nearest point on polyline for progress & route deviation detection
        if (routeCoordinates.length >= 2) {
          let bestIdx = 0;
          let bestDistKm = Infinity;
          for (let i = 0; i < routeCoordinates.length; i++) {
            const dKm = haversineDistanceKm(latitude, longitude, routeCoordinates[i][1], routeCoordinates[i][0]);
            if (dKm < bestDistKm) {
              bestDistKm = dKm;
              bestIdx = i;
            }
          }
          if (bestDistKm < 25) {
            setProgress(Number((bestIdx / Math.max(routeCoordinates.length - 1, 1)).toFixed(3)));
          }

          // Off-route deviation threshold: >150m from mapped polyline triggers Ola Maps auto-reroute (throttled 15s)
          const devMeters = Math.round(bestDistKm * 1000);
          if (bestDistKm > 0.15 && bestDistKm < 50) {
            setRouteDeviationMeters(devMeters);
            const now = Date.now();
            if (isDriverView && now - lastRerouteAtRef.current > 15000) {
              lastRerouteAtRef.current = now;
              setReroutingNotice(`Off-route (${devMeters}m deviation) • Recalculating via Ola Maps...`);
              const targetLat = isPrePickup ? booking.pickup.lat : booking.drop.lat;
              const targetLng = isPrePickup ? booking.pickup.lng : booking.drop.lng;
              const targetAddr = isPrePickup ? booking.pickup.address : booking.drop.address;
              fetchRouteFromCoords(
                latitude,
                longitude,
                targetLat,
                targetLng,
                'Current Driver GPS',
                targetAddr,
                !isPrePickup
              ).finally(() => {
                setTimeout(() => setReroutingNotice(null), 5000);
              });
            }
          } else {
            setRouteDeviationMeters(null);
          }
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [isRideActive, isDriverView, isPrePickup, booking.id, booking.pickup.lat, booking.pickup.lng, booking.pickup.address, booking.drop.lat, booking.drop.lng, booking.drop.address, routeCoordinates, fetchRouteFromCoords]);

  // Optional Manual Demo Preview (strictly OFF by default; NEVER auto-arrives or completes ride)
  useEffect(() => {
    if (!isRideActive || !isSimulating) {
      if (!isRideActive) setSpeed(0);
      return;
    }

    const interval = setInterval(() => {
      setProgress(prev => {
        if (prev >= 0.95) {
          setIsSimulating(false);
          setSpeed(0);
          return 0.95;
        }
        return Number((prev + 0.04).toFixed(3));
      });
      setSpeed(Math.floor(32 + Math.random() * 12));
    }, 1200);

    return () => clearInterval(interval);
  }, [isRideActive, isSimulating]);

  // Map progress (0..1) -> active step index proportionally by cumulative distance
  const totalStepDistance = navigationSteps.reduce((acc, s) => acc + Math.max(s.distanceMeters, 100), 0);
  let activeManeuverIdx = 0;
  let runningDist = 0;
  const targetStepDist = progress * totalStepDistance;
  for (let i = 0; i < navigationSteps.length; i++) {
    runningDist += Math.max(navigationSteps[i].distanceMeters, 100);
    if (targetStepDist <= runningDist || i === navigationSteps.length - 1) {
      activeManeuverIdx = i;
      break;
    }
  }
  if (isDelivered) activeManeuverIdx = navigationSteps.length - 1;

  // Voice synthesis guidance on step change while riding
  useEffect(() => {
    if (
      voiceEnabled &&
      isRideActive &&
      activeManeuverIdx !== lastSpokenStep &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      try {
        const step = navigationSteps[activeManeuverIdx];
        if (step) {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(step.instruction);
          utterance.rate = 1.05;
          window.speechSynthesis.speak(utterance);
          setLastSpokenStep(activeManeuverIdx);
        }
      } catch {
        // ignore audio restriction
      }
    }
  }, [activeManeuverIdx, isRideActive, voiceEnabled, lastSpokenStep, navigationSteps]);

  const totalDistanceKm = Number((routeDistanceMeters / 1000).toFixed(1));
  const totalDurationMins = Math.max(Math.round(routeDurationSeconds / 60), 1);

  const liveDriverPoint: [number, number] | null =
    isDriverView && driverGpsPoint
      ? driverGpsPoint
      : typeof booking.driverLat === 'number' && typeof booking.driverLng === 'number'
      ? [booking.driverLng, booking.driverLat]
      : null;

  const driverToPickupKm =
    liveDriverPoint && Number.isFinite(booking.pickup.lat) && Number.isFinite(booking.pickup.lng)
      ? Number(
          haversineDistanceKm(
            liveDriverPoint[1],
            liveDriverPoint[0],
            booking.pickup.lat,
            booking.pickup.lng
          ).toFixed(1)
        )
      : null;

  const activeStep = navigationSteps[activeManeuverIdx] || navigationSteps[0];
  const nextStep = navigationSteps[Math.min(activeManeuverIdx + 1, navigationSteps.length - 1)];

  const providerBadgeText =
    routeProvider === 'OLA_MAPS'
      ? 'OLA MAPS LIVE ROUTING ENGINE'
      : olaHttpStatus === 401
      ? 'LIVE ROAD ROUTING (OLA KEY 401 FALLBACK)'
      : 'OLA MAPS + LIVE ROAD ENGINE';

  const handleVerifyPickup = async () => {
    if (!pickupOtp || pickupOtp.length !== 4) return;
    if (onPickupOtpSubmit) {
      const ok = await onPickupOtpSubmit(pickupOtp);
      if (ok) {
        setPickupOtp('');
        confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
      }
    }
  };

  const handleVerifyDrop = async () => {
    if (!dropOtp || dropOtp.length !== 4) return;
    if (onDropOtpSubmit) {
      const ok = await onDropOtpSubmit(dropOtp);
      if (ok) {
        setDropOtp('');
        confetti({ particleCount: 100, spread: 90, origin: { y: 0.6 } });
      }
    }
  };

  // ---- Google Maps-style guidance: started from the ride map's Start button ----
  const canNavigate = isPrePickup || isRideActive;
  const navigationActive = isDriverView && navMode && canNavigate;
  const navSessionKey = `portex_nav_mode_${booking.id}`;
  const mapShellRef = useRef<HTMLDivElement | null>(null);

  const [liveLng, liveLat] = liveDriverPoint ?? [NaN, NaN];
  const navRouteCoordinates = useMemo(
    () => (routeCoordinates.length >= 2 ? routeCoordinates : [originCoord, destCoord]),
    [routeCoordinates, originCoord, destCoord]
  );
  const navVehiclePoint = liveDriverPoint ?? interpolateAlongRoute(navRouteCoordinates, progress).point;
  const navRouteMilestones = useMemo(() => cumulativeRouteMeters(navRouteCoordinates), [navRouteCoordinates]);

  // Guidance numbers are measured along the polyline from the vehicle's own position, so they stay
  // truthful both on the way to the pickup and once the ride itself is underway.
  const navGuidance = useMemo(() => {
    const vehicleIdx = nearestRouteIndex(navRouteCoordinates, navVehiclePoint);
    const totalMeters = navRouteMilestones[navRouteMilestones.length - 1] ?? 0;
    const remainingMeters = Math.max(totalMeters - (navRouteMilestones[vehicleIdx] ?? 0), 0);

    // The step in progress is the last maneuver whose position has been reached
    let stepIdx = 0;
    for (let i = 0; i < navigationSteps.length; i++) {
      if (nearestRouteIndex(navRouteCoordinates, navigationSteps[i].location) > vehicleIdx) break;
      stepIdx = i;
    }

    const nextTurn = navigationSteps[stepIdx + 1] ?? null;
    const turnIdx = nextTurn ? nearestRouteIndex(navRouteCoordinates, nextTurn.location) : navRouteCoordinates.length - 1;
    const distanceToTurnMeters =
      turnIdx >= vehicleIdx
        ? Math.max((navRouteMilestones[turnIdx] ?? 0) - (navRouteMilestones[vehicleIdx] ?? 0), 0)
        : haversineMeters(navVehiclePoint, navRouteCoordinates[navRouteCoordinates.length - 1]);
    const fractionRemaining = totalMeters > 0 ? remainingMeters / totalMeters : 1;

    return {
      stepIdx,
      nextTurn,
      thenTurn: navigationSteps[stepIdx + 2] ?? null,
      distanceToTurnMeters,
      remainingMeters,
      remainingSeconds: routeDurationSeconds * fractionRemaining,
      progress: 1 - fractionRemaining,
    };
    // navVehiclePoint is derived from the coordinates and progress already listed here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navRouteCoordinates, navRouteMilestones, navigationSteps, liveLng, liveLat, progress, routeDurationSeconds]);

  const distanceRemainingKm = liveDriverPoint
    ? Number((navGuidance.remainingMeters / 1000).toFixed(1))
    : Number((totalDistanceKm * (1 - progress)).toFixed(1));
  const etaMinsRemaining = isDelivered
    ? 0
    : liveDriverPoint
    ? Math.max(Math.round(navGuidance.remainingSeconds / 60), 1)
    : Math.max(Math.round(totalDurationMins * (1 - progress)), 1);

  // Persist a driver's guidance choice for the ride; the initializer above restores it on mount
  useEffect(() => {
    if (!isDriverView) return;
    try {
      if (navMode) sessionStorage.setItem(navSessionKey, '1');
      else sessionStorage.removeItem(navSessionKey);
    } catch {}
  }, [navMode, navSessionKey, isDriverView]);

  const startNavigation = () => {
    setNavMode(true);
    // Only ask for location while the browser can still prompt; a blocked GPS is surfaced on the HUD instead
    if (permStatus === 'prompt' || permStatus === 'checking') requestDriverGps(false);
    const shell = mapShellRef.current;
    if (shell && typeof window !== 'undefined') {
      // Bring the enlarged guidance map right under the sticky navbar
      window.scrollTo({ top: shell.getBoundingClientRect().top + window.scrollY - 72, behavior: 'smooth' });
    }
  };

  const deviationBanner =
    reroutingNotice || routeDeviationMeters ? (
      <div className="px-4 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2 text-xs text-amber-200">
        <span className="font-bold">
          {reroutingNotice || `Off mapped corridor (~${routeDeviationMeters}m) • Tap Reroute if needed`}
        </span>
        {driverGpsPoint && isDriverView && (
          <button
            type="button"
            onClick={() => {
              const targetLat = isPrePickup ? booking.pickup.lat : booking.drop.lat;
              const targetLng = isPrePickup ? booking.pickup.lng : booking.drop.lng;
              const targetAddr = isPrePickup ? booking.pickup.address : booking.drop.address;
              fetchRouteFromCoords(
                driverGpsPoint[1],
                driverGpsPoint[0],
                targetLat,
                targetLng,
                'Current Driver GPS',
                targetAddr,
                !isPrePickup
              );
            }}
            className="px-2.5 py-1 rounded-lg bg-amber-500 text-black font-black text-[11px] cursor-pointer"
          >
            Recalculate Now
          </button>
        )}
      </div>
    ) : null;

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      <LocationPermissionModal
        open={permModalOpen}
        status={permStatus}
        errorMessage={permErrorMsg}
        onAllow={() => requestDriverGps(true)}
        onNotNow={() => {
          setPermModalOpen(false);
          try {
            sessionStorage.setItem('portex_loc_prompt_dismissed', '1');
          } catch {}
        }}
        onManualSearchFocus={() => setPermModalOpen(false)}
      />

      {/* Overview panels: once guidance starts, the HUD on the map carries this information instead */}
      {!navigationActive && (
        <>
      {/* Live Driver GPS Permission & Google Maps-Style Explorer Strip */}
      <div className="px-4 py-2.5 rounded-2xl bg-[#0e0e14] border border-zinc-800 flex flex-wrap items-center justify-between gap-2.5 text-xs min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {permStatus === 'granted' ? (
            <LocateFixed className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0" />
          )}
          <span className="text-zinc-100 font-semibold break-words leading-snug">
            {permStatus === 'granted'
              ? driverGpsPoint
                ? `Live Driver GPS Active (${driverGpsPoint[1].toFixed(4)}, ${driverGpsPoint[0].toFixed(4)}${gpsAccuracy ? ` ±${gpsAccuracy}m` : ''})`
                : 'Location Access Granted • Waiting for GPS fix'
              : permStatus === 'denied'
              ? 'Location access is blocked. Enable GPS for live route tracking.'
              : permStatus === 'unavailable'
              ? 'GPS unavailable on this device right now.'
              : 'Enable location access for live turn-by-turn GPS tracking.'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {permStatus !== 'granted' ? (
            <button
              type="button"
              onClick={() => requestDriverGps(true)}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-[11px] cursor-pointer"
            >
              {permStatus === 'denied' ? 'Retry / Enable GPS' : 'Allow Location'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => requestDriverGps(false)}
              className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/35 font-bold text-[11px] cursor-pointer"
            >
              Center on My GPS
            </button>
          )}
          <Link
            href="/maps"
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-sky-300 border border-[#FF9800]/30 font-bold text-[11px] flex items-center gap-1"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Explore Nearby Maps</span>
          </Link>
        </div>
      </div>

      {/* 1. TURN-BY-TURN NAVIGATION HUD COCKPIT */}
      <div className="p-4 sm:p-5 bg-gradient-to-br from-[#0c0c10] via-[#14141c] to-[#07070a] text-white rounded-3xl border-2 border-[#FF9800]/30 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-72 h-72 bg-[#FF9800]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Active Navigation Step Card */}
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
            <div className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 aspect-square rounded-2xl bg-gradient-to-br from-[#FF9800] to-[#F57C00] text-[#0B1424] flex items-center justify-center shadow-lg shadow-[#FF9800]/25">
              {renderManeuverIcon(activeStep?.maneuver || 'straight', 'w-7 h-7 stroke-[2.5]')}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FF9800]/15 text-sky-300 border border-[#FF9800]/30 flex items-center gap-1">
                  <Radio className="w-3 h-3 text-sky-400 animate-pulse" />
                  Turn-by-Turn GPS ({navigationSteps.length} Steps)
                </span>

                {isRideActive && (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse">
                    🟢 RIDE IN PROGRESS
                  </span>
                )}
                {isDropReady && (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    ARRIVED AT DESTINATION
                  </span>
                )}
                {isDelivered && (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500 text-black font-black">
                    ✓ TRIP DELIVERED &amp; CLOSED
                  </span>
                )}
              </div>

              <div className="mt-2 p-2.5 rounded-xl bg-white/8 border border-white/15">
                <h2 className="text-sm sm:text-base font-black text-white leading-snug break-words">
                  {activeStep?.instruction}
                </h2>
                <p className="text-[11px] text-zinc-200 mt-1 flex items-center gap-2 flex-wrap">
                  <span>Road: <strong className="text-sky-300">{activeStep?.roadName}</strong></span>
                  {nextStep?.instruction && (
                    <>
                      <span className="text-zinc-500">&bull;</span>
                      <span className="text-zinc-300 break-words">Next: {nextStep.instruction}</span>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Telemetry Numbers & Voice Toggle */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch gap-2 w-full md:w-auto shrink-0">
            <div className="px-3 py-2 rounded-2xl bg-[#13131a] border border-sky-400/25 text-center min-w-[74px]">
              <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-300 block leading-tight">Speed</span>
              <span className="text-base sm:text-lg font-black text-sky-400 font-mono tabular-nums">
                {isRideActive ? speed : 0} <span className="text-[10px] font-normal text-zinc-300">km/h</span>
              </span>
            </div>

            {isPrePickup && driverToPickupKm !== null && (
              <div className="px-3 py-2 rounded-2xl bg-[#13131a] border border-emerald-400/35 text-center min-w-[74px]">
                <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-300 block leading-tight">To Pickup</span>
                <span className="text-base sm:text-lg font-black text-emerald-300 font-mono tabular-nums">
                  {driverToPickupKm} <span className="text-[10px] font-normal text-zinc-300">km</span>
                </span>
              </div>
            )}

            <div className="px-3 py-2 rounded-2xl bg-[#13131a] border border-white/15 text-center min-w-[78px]">
              <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-300 block leading-tight">
                {isPrePickup ? 'Route Dist' : 'Remaining'}
              </span>
              <span className="text-base sm:text-lg font-black text-white font-mono tabular-nums">
                {isPrePickup ? totalDistanceKm : distanceRemainingKm} <span className="text-[10px] font-normal text-zinc-300">km</span>
              </span>
            </div>

            <div className="px-3 py-2 rounded-2xl bg-[#13131a] border border-emerald-400/30 text-center min-w-[72px]">
              <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-300 block leading-tight">ETA</span>
              <span className="text-base sm:text-lg font-black text-emerald-400 font-mono tabular-nums">
                {etaMinsRemaining} <span className="text-[10px] font-normal text-zinc-300">min</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setVoiceEnabled(!voiceEnabled)}
              className={`col-span-2 sm:col-span-1 px-3 py-2.5 rounded-2xl border transition-colors cursor-pointer flex items-center justify-center ${
                voiceEnabled
                  ? 'bg-[#FF9800]/20 text-sky-300 border-[#FF9800]/45'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800'
              }`}
              title={voiceEnabled ? 'Mute navigation voice' : 'Enable voice turn-by-turn guidance'}
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Real-time Trip Progress Bar */}
        <div className="mt-4 pt-3 border-t border-zinc-800">
          <div className="flex items-center justify-between text-[10px] font-bold text-zinc-400 mb-1.5 gap-2">
            <span className="flex items-center gap-1 text-emerald-400 truncate">
              <MapPin className="w-3 h-3 shrink-0" /> Source: {booking.pickup.address.split(',')[0]}
            </span>
            <span className="text-sky-400 font-mono shrink-0">{Math.round(progress * 100)}% ({totalDistanceKm} km)</span>
            <span className="flex items-center gap-1 text-sky-300 truncate">
              <Flag className="w-3 h-3 shrink-0" /> Destination: {booking.drop.address.split(',')[0]}
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#FF9800] via-[#FFB52E] to-[#F57C00] transition-all duration-700 rounded-full"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </div>
      </div>
        </>
      )}

      {/* Route Deviation Alert & Automatic Rerouting Banner */}
      {!navigationActive && deviationBanner}

      {/* 2. RIDE MAP: route overview with a Start button, or Google Maps-style guidance once started */}
      <div ref={mapShellRef} className="relative">
        <RealMapCanvas
          coordinates={routeCoordinates}
          origin={originCoord}
          destination={destCoord}
          pickupLabel={isDriverView && isPrePickup ? 'DRIVER LOCATION' : `1. ${booking.pickup.address.split(',')[0]}`}
          dropLabel={isDriverView && isPrePickup ? `PICKUP: ${booking.pickup.address.split(',')[0]}` : `2. ${booking.drop.address.split(',')[0]}`}
          progress={navigationActive ? navGuidance.progress : progress}
          liveVehiclePoint={liveDriverPoint}
          isRideActive={isRideActive || (Boolean(liveDriverPoint) && isPrePickup)}
          olaMapsKey={tileApiKey}
          useOlaTiles={routeProvider === 'OLA_MAPS'}
          focusPoint={focusPoint}
          userGpsPoint={driverGpsPoint}
          providerBadge={providerBadgeText}
          theme={theme}
          navigation={navigationActive ? { distanceToNextTurnMeters: navGuidance.distanceToTurnMeters } : null}
          vehicleHeading={driverHeading}
          heightClass={
            navigationActive ? 'h-[64vh] min-h-[440px] sm:h-[70vh] sm:max-h-[760px]' : 'h-[340px] sm:h-[440px]'
          }
        >
          {navigationActive ? (
            <NavigationHud
              leg={isPrePickup ? 'pickup' : 'drop'}
              currentRoad={navigationSteps[navGuidance.stepIdx]?.roadName ?? ''}
              nextTurn={navGuidance.nextTurn}
              thenTurn={navGuidance.thenTurn}
              steps={navigationSteps}
              currentStepIdx={navGuidance.stepIdx}
              distanceToTurnMeters={navGuidance.distanceToTurnMeters}
              remainingMeters={navGuidance.remainingMeters}
              remainingSeconds={navGuidance.remainingSeconds}
              summary={`${totalDistanceKm} km • ${totalDurationMins} min • ${navigationSteps.length} steps`}
              speedKmph={isRideActive ? speed : 0}
              gpsGranted={permStatus === 'granted'}
              onEnableGps={() => requestDriverGps(true)}
              onExit={() => setNavMode(false)}
              onFocusStep={location => setFocusPoint([...location])}
            />
          ) : isDriverView && canNavigate ? (
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#202124] pl-4 pr-2 py-2 shadow-[0_4px_16px_rgba(0,0,0,0.3)] pointer-events-auto">
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-medium text-slate-900 dark:text-zinc-100 tabular-nums">
                  {totalDurationMins} min{' '}
                  <span className="text-slate-500 dark:text-zinc-400">({totalDistanceKm} km)</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                  {isPrePickup ? 'To pickup' : 'To drop location'} &bull; {navigationSteps.length} turns
                </div>
              </div>
              <button
                type="button"
                onClick={startNavigation}
                className="shrink-0 flex items-center gap-2 rounded-full bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] text-sm font-medium px-5 py-2.5 cursor-pointer transition-transform active:scale-95"
              >
                <Navigation className="w-4 h-4" />
                <span>Start</span>
              </button>
            </div>
          ) : null}
        </RealMapCanvas>
      </div>

      {navigationActive && deviationBanner}

      {/* 3. FULL TURN-BY-TURN ROUTE & DIRECTIONS LIST */}
      {!navigationActive && (
      <div className="rounded-3xl bg-[#0c0c10] border border-zinc-800 shadow-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDirectionsList(!showDirectionsList)}
          className="w-full p-4 sm:px-5 flex items-center justify-between text-left hover:bg-zinc-900/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FF9800]/15 text-sky-400 border border-[#FF9800]/30 flex items-center justify-center">
              <RouteIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span>Route &amp; Turn-by-Turn Directions</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FF9800]/20 text-sky-300 font-bold">
                  {totalDistanceKm} km &bull; {totalDurationMins} mins
                </span>
              </h3>
              <p className="text-[11px] text-zinc-400">
                {routeLoading
                  ? 'Computing shortest driving route & turn instructions...'
                  : `${navigationSteps.length} turn-by-turn steps mapped (${routeCoordinates.length} road waypoints) • Tap any step to inspect on map`}
              </p>
            </div>
          </div>

          <div className="p-2 rounded-xl bg-zinc-900 text-zinc-300 border border-zinc-800">
            {showDirectionsList ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {showDirectionsList && (
          <div className="px-4 pb-4 sm:px-5 sm:pb-5 border-t border-zinc-800/80 pt-3 max-h-72 overflow-y-auto space-y-2">
            {olaHttpStatus === 401 && routeProvider !== 'OLA_MAPS' && (
              <div className="p-2.5 rounded-xl bg-[#FF9800]/10 border border-[#FF9800]/30 text-[11px] text-sky-200 flex items-center justify-between gap-2 mb-2">
                <span>
                  Ola Maps key returned <strong>401 Unauthorized</strong> (domain/token lock on Krutrim Cloud). Showing live street map &amp; road directions automatically via OSRM Road Engine.
                </span>
              </div>
            )}

            {navigationSteps.map((step, idx) => {
              const isCurrent = idx === activeManeuverIdx;
              const isCompleted = idx < activeManeuverIdx || isDelivered;

              return (
                <button
                  key={`${idx}-${step.roadName}`}
                  type="button"
                  onClick={() => setFocusPoint([...step.location])}
                  className={`w-full text-left p-3 rounded-2xl border flex items-center justify-between gap-3 transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-[#FF9800]/15 border-[#FF9800]/60 shadow-md shadow-[#FF9800]/10'
                      : isCompleted
                      ? 'bg-emerald-500/5 border-emerald-500/20 opacity-75 hover:opacity-100'
                      : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center font-black text-xs ${
                        isCurrent
                          ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424]'
                          : isCompleted
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      {renderManeuverIcon(step.maneuver, 'w-4 h-4')}
                    </div>

                    <div className="min-w-0">
                      <p className={`text-xs font-bold leading-snug ${isCurrent ? 'text-sky-300' : 'text-white'}`}>
                        {idx + 1}. {step.instruction}
                      </p>
                      <span className="text-[10px] text-zinc-400 block truncate">
                        {step.roadName}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className={`text-xs font-mono font-black block ${isCurrent ? 'text-sky-400' : 'text-zinc-300'}`}>
                      {step.distanceMeters > 0 ? formatDistance(step.distanceMeters) : 'End'}
                    </span>
                    {step.durationSeconds > 0 && (
                      <span className="text-[10px] text-zinc-500 font-mono">
                        {Math.max(Math.round(step.durationSeconds / 60), 1)} min
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* 4. WORKFLOW STAGES: PICKUP OTP -> NAVIGATION -> DROP OTP */}
      {isDriverView && (
        <div className="space-y-4">
          {/* STEP 1: PICKUP OTP (RIDE STARTS WHEN ENTERED) */}
          {(statusStr === 'DRIVER_ASSIGNED' ||
            statusStr === 'DRIVER_ARRIVING_PICKUP' ||
            statusStr === 'DRIVER_ARRIVED_PICKUP' ||
            statusStr === 'BOOKING_CREATED') && (
            <div className="p-5 rounded-3xl bg-[#101017] border-2 border-[#FF9800]/40 shadow-xl space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-sky-400 font-bold text-sm">
                  <KeyRound className="w-5 h-5 text-sky-400" />
                  <span>Step 1: Enter Pickup OTP to Start Ride &amp; Navigation</span>
                </div>
                <span className="text-xs font-mono text-sky-300 font-bold bg-[#FF9800]/15 border border-[#FF9800]/40 px-3 py-1 rounded-lg shadow-sm">
                  Ask Sender for 4-Digit Pickup OTP
                </span>
              </div>

              <div className="p-3 bg-black/60 rounded-2xl border border-zinc-800 text-xs space-y-1">
                <div className="flex items-center justify-between text-zinc-300">
                  <span>Sender: <strong className="text-white">{booking.pickup.contactName}</strong></span>
                  <a href={`tel:${booking.pickup.contactPhone}`} className="text-sky-400 underline font-bold flex items-center gap-1">
                    <Phone className="w-3 h-3" /> {booking.pickup.contactPhone}
                  </a>
                </div>
                <p className="text-[11px] text-zinc-400">Pickup Location: {booking.pickup.address}</p>
              </div>

              <p className="text-xs text-zinc-300">
                Arrive at the pickup location, inspect package, and enter the 4-digit Pickup OTP provided by the sender.{' '}
                <strong className="text-sky-400">Entering the OTP initiates the ride and starts live turn-by-turn navigation along the mapped route!</strong>
              </p>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <input
                  type="text"
                  maxLength={4}
                  value={pickupOtp}
                  onChange={e => setPickupOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 4-digit Pickup OTP"
                  className="w-full sm:w-64 p-3 bg-black border-2 border-sky-400 rounded-xl text-center text-xl font-mono font-black tracking-widest text-sky-400 focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                />

                <button
                  type="button"
                  onClick={handleVerifyPickup}
                  className="w-full sm:w-auto px-6 py-3.5 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-xs rounded-xl shadow-lg shadow-[#FF9800]/25 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-105"
                >
                  <CheckCircle2 className="w-4 h-4 text-black" />
                  <span>Verify Pickup OTP &amp; Start Ride Navigation</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: RIDE IN PROGRESS (LIVE NAVIGATION TILL DROP) */}
          {isRideActive && (
            <div className="p-5 rounded-3xl bg-[#0e0e14] border-2 border-[#FF9800]/40 shadow-xl space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-sky-400 font-bold text-sm">
                  <Navigation className="w-5 h-5 text-sky-400 animate-spin" />
                  <span>Step 2: Ride in Progress &bull; Turn-by-Turn Navigation Active</span>
                </div>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  En Route to Buyer
                </span>
              </div>

              <p className="text-xs text-zinc-300">
                Package picked up! Follow the highlighted road route and turn-by-turn directions to the buyer drop location. Once you reach the destination, mark arrived to collect the recipient&apos;s Delivery OTP.
              </p>

              <div className="flex flex-col sm:flex-row items-center gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => requestDriverGps(true)}
                  className="w-full sm:w-auto px-5 py-3.5 font-bold text-xs rounded-xl border bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700 flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <LocateFixed className="w-4 h-4 text-emerald-400" />
                  <span>Sync Live GPS Telemetry</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsSimulating(false);
                    setSpeed(0);
                    if (onArrivedAtDrop) onArrivedAtDrop();
                  }}
                  className="w-full sm:w-auto px-6 py-3.5 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-xs rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-105"
                >
                  <MapPin className="w-4 h-4 text-black" />
                  <span>I Have Arrived at Buyer Destination &rarr;</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: DROP OTP (COMPLETES RIDE & COLLECTS EARNINGS) */}
          {isDropReady && (
            <div className="p-5 rounded-3xl bg-[#0e120e] border-2 border-emerald-500/50 shadow-2xl space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                  <KeyRound className="w-5 h-5 text-emerald-400" />
                  <span>Step 3: Enter Delivery OTP to Complete Ride</span>
                </div>
                <span className="text-xs font-mono text-emerald-300 font-bold bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 rounded-lg shadow-sm">
                  Ask Receiver for 4-Digit Delivery OTP
                </span>
              </div>

              <div className="p-3 bg-black/60 rounded-2xl border border-zinc-800 text-xs space-y-1">
                <div className="flex items-center justify-between text-zinc-300">
                  <span>Buyer: <strong className="text-white">{booking.drop.contactName}</strong></span>
                  <a href={`tel:${booking.drop.contactPhone}`} className="text-emerald-400 underline font-bold flex items-center gap-1">
                    <Phone className="w-3 h-3" /> {booking.drop.contactPhone}
                  </a>
                </div>
                <p className="text-[11px] text-zinc-400">Drop Address: {booking.drop.address}</p>
              </div>

              <p className="text-xs text-zinc-300">
                Hand over the package to the buyer and ask for their 4-digit Delivery OTP. Entering the verified OTP completes the ride and releases payment directly into your driver wallet!
              </p>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <input
                  type="text"
                  maxLength={4}
                  value={dropOtp}
                  onChange={e => setDropOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 4-digit Delivery OTP"
                  className="w-full sm:w-64 p-3 bg-black border-2 border-emerald-400 rounded-xl text-center text-xl font-mono font-black tracking-widest text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />

                <button
                  type="button"
                  onClick={handleVerifyDrop}
                  className="w-full sm:w-auto px-6 py-3.5 bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-black font-black text-xs rounded-xl shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-105"
                >
                  <CheckCircle2 className="w-4 h-4 text-black" />
                  <span>Verify Drop OTP &amp; Complete Ride</span>
                </button>
              </div>
            </div>
          )}

          {/* COMPLETED CELEBRATION CARD */}
          {isDelivered && (
            <div className="p-6 rounded-3xl bg-gradient-to-br from-[#0c0c10] via-[#14141c] to-[#07070a] border-2 border-[#FF9800]/40 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#FF9800] to-[#F57C00] text-[#0B1424] flex items-center justify-center mx-auto shadow-lg shadow-[#FF9800]/30">
                <Sparkles className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-black text-white">Ride Completed &amp; Succeeded!</h3>
              <p className="text-xs text-zinc-300 max-w-md mx-auto">
                Pickup and Drop OTPs verified along mapped route. Earnings of{' '}
                <strong className="text-sky-400 font-mono font-black">
                  ₹{booking.pricing?.driverEarning ?? booking.pricing?.totalAmount ?? 380}
                </strong>{' '}
                have been deposited into your Driver Wallet.
              </p>
              <div className="pt-2">
                <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  ✓ Recorded across Driver, Buyer, Seller &amp; Admin
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
