'use client';

import React, { useState, useEffect } from 'react';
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
  CornerUpRight,
  CornerUpLeft,
  ArrowUp,
  RotateCcw,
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
import RealMapCanvas from '@/components/delivery/RealMapCanvas';
import LocationPermissionModal, {
  type LocationPermissionStatus,
} from '@/components/maps/LocationPermissionModal';
import type { RouteDirectionStep } from '@/app/api/maps/directions/route';

interface OlaMapsNavigationProps {
  booking: DeliveryBooking;
  isDriverView?: boolean;
  onPickupOtpSubmit?: (otp: string) => boolean;
  onDropOtpSubmit?: (otp: string) => boolean;
  onArrivedAtDrop?: () => void;
}

function renderManeuverIcon(maneuver: RouteDirectionStep['maneuver'], className = 'w-5 h-5') {
  switch (maneuver) {
    case 'turn-right':
    case 'slight-right':
      return <CornerUpRight className={className} />;
    case 'turn-left':
    case 'slight-left':
      return <CornerUpLeft className={className} />;
    case 'uturn':
    case 'roundabout':
      return <RotateCcw className={className} />;
    case 'destination':
      return <Flag className={className} />;
    case 'depart':
      return <MapPin className={className} />;
    default:
      return <ArrowUp className={className} />;
  }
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

  const requestDriverGps = (showErrorModal = true) => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setPermStatus('unavailable');
      setPermErrorMsg('Geolocation is not supported by this browser.');
      if (showErrorModal) setPermModalOpen(true);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude, accuracy, speed: gpsSpeed } = pos.coords;
        setPermStatus('granted');
        setPermModalOpen(false);
        setPermErrorMsg(null);
        setDriverGpsPoint([longitude, latitude]);
        setGpsAccuracy(Math.round(accuracy));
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

  const isRideActive =
    booking.status === 'ITEM_PICKED_UP' ||
    booking.status === 'IN_TRANSIT' ||
    booking.status === 'NEAR_DESTINATION';

  const isDropReady = booking.status === 'OUT_FOR_DELIVERY';
  const isDelivered = booking.status === 'DELIVERED';

  // Fetch real route polyline + turn-by-turn directions from /api/maps/directions
  useEffect(() => {
    let isCancelled = false;
    async function loadDirections() {
      setRouteLoading(true);
      try {
        const res = await fetch('/api/maps/directions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            originLat: booking.pickup.lat,
            originLng: booking.pickup.lng,
            destLat: booking.drop.lat,
            destLng: booking.drop.lng,
            originAddress: booking.pickup.address,
            destAddress: booking.drop.address,
          }),
        });

        if (res.ok && !isCancelled) {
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
        // Keep initial safe fallback route
      } finally {
        if (!isCancelled) setRouteLoading(false);
      }
    }

    loadDirections();
    return () => {
      isCancelled = true;
    };
  }, [booking.pickup.lat, booking.pickup.lng, booking.drop.lat, booking.drop.lng, booking.pickup.address, booking.drop.address]);

  // Keep progress anchored cleanly to booking stage (never auto-advance status or complete trip on a timer)
  useEffect(() => {
    if (isDelivered) {
      setProgress(1.0);
      setSpeed(0);
      setIsSimulating(false);
    } else if (isDropReady) {
      setProgress(0.98);
      setSpeed(0);
      setIsSimulating(false);
    } else if (!isRideActive) {
      setProgress(0.0);
      setSpeed(0);
      setIsSimulating(false);
    }
  }, [isRideActive, isDropReady, isDelivered]);

  // Real Device GPS Listener when Ride is Active (only moves when physical device GPS changes)
  useEffect(() => {
    if (!isRideActive || typeof window === 'undefined' || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      pos => {
        const { latitude, longitude, speed: gpsSpeed, accuracy, heading } = pos.coords;
        setDriverGpsPoint([longitude, latitude]);
        setGpsAccuracy(Math.round(accuracy));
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

        // Only project GPS onto route if driver is within reasonable range (~25km) of route
        if (routeCoordinates.length >= 2) {
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let i = 0; i < routeCoordinates.length; i++) {
            const d = Math.hypot(routeCoordinates[i][0] - longitude, routeCoordinates[i][1] - latitude);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
          if (bestDist < 0.25) {
            setProgress(Number((bestIdx / Math.max(routeCoordinates.length - 1, 1)).toFixed(3)));
          }
        }
      },
      () => {
        // Permission denied or GPS unavailable — stay stationary unless user triggers test preview
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [isRideActive, routeCoordinates]);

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
  const distanceRemainingKm = Number((totalDistanceKm * (1 - progress)).toFixed(1));
  const totalDurationMins = Math.max(Math.round(routeDurationSeconds / 60), 1);
  const etaMinsRemaining = isDelivered ? 0 : Math.max(Math.round(totalDurationMins * (1 - progress)), 1);

  const activeStep = navigationSteps[activeManeuverIdx] || navigationSteps[0];
  const nextStep = navigationSteps[Math.min(activeManeuverIdx + 1, navigationSteps.length - 1)];

  const providerBadgeText =
    routeProvider === 'OLA_MAPS'
      ? 'OLA MAPS LIVE ROUTING ENGINE'
      : olaHttpStatus === 401
      ? 'LIVE ROAD ROUTING (OLA KEY 401 FALLBACK)'
      : 'OLA MAPS + LIVE ROAD ENGINE';

  const handleVerifyPickup = () => {
    if (!pickupOtp || pickupOtp.length !== 4) return;
    if (onPickupOtpSubmit) {
      const ok = onPickupOtpSubmit(pickupOtp);
      if (ok) {
        setPickupOtp('');
        confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
      }
    }
  };

  const handleVerifyDrop = () => {
    if (!dropOtp || dropOtp.length !== 4) return;
    if (onDropOtpSubmit) {
      const ok = onDropOtpSubmit(dropOtp);
      if (ok) {
        setDropOtp('');
        confetti({ particleCount: 100, spread: 90, origin: { y: 0.6 } });
      }
    }
  };

  return (
    <div className="space-y-4 w-full max-w-full">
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

      {/* Live Driver GPS Permission & Google Maps-Style Explorer Strip */}
      <div className="px-4 py-2.5 rounded-2xl bg-[#0e0e14] border border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {permStatus === 'granted' ? (
            <LocateFixed className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0" />
          )}
          <span className="text-zinc-200 font-semibold truncate">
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

        <div className="flex items-center gap-2">
          {permStatus !== 'granted' ? (
            <button
              type="button"
              onClick={() => requestDriverGps(true)}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-black text-[11px] cursor-pointer"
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
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-sky-300 border border-indigo-500/30 font-bold text-[11px] flex items-center gap-1"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Explore Nearby Maps</span>
          </Link>
        </div>
      </div>

      {/* 1. TURN-BY-TURN NAVIGATION HUD COCKPIT */}
      <div className="p-4 sm:p-5 bg-gradient-to-br from-[#0c0c10] via-[#14141c] to-[#07070a] text-white rounded-3xl border-2 border-indigo-500/30 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-72 h-72 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Active Navigation Step Card */}
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
            <div className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 aspect-square rounded-2xl bg-gradient-to-br from-indigo-600 via-sky-600 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/25">
              {renderManeuverIcon(activeStep?.maneuver || 'straight', 'w-7 h-7 stroke-[2.5]')}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/15 text-sky-300 border border-indigo-500/30 flex items-center gap-1">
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

              <h2 className="text-sm sm:text-base font-black text-white mt-1 leading-snug">
                {activeStep?.instruction}
              </h2>
              <p className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-2 flex-wrap">
                <span>Road: <strong className="text-sky-300">{activeStep?.roadName}</strong></span>
                <span>&bull;</span>
                <span>Next: {nextStep?.instruction?.slice(0, 52)}</span>
              </p>
            </div>
          </div>

          {/* Telemetry Numbers & Voice Toggle */}
          <div className="flex items-center gap-2.5 self-end sm:self-auto flex-wrap">
            <div className="px-3 py-2 rounded-2xl bg-[#13131a] border border-indigo-500/20 text-center">
              <span className="text-[9px] font-bold uppercase text-zinc-400 block leading-tight">Speed</span>
              <span className="text-base sm:text-lg font-black text-sky-400 font-mono">
                {isRideActive ? speed : 0} <span className="text-[10px] font-normal text-zinc-400">km/h</span>
              </span>
            </div>

            <div className="px-3 py-2 rounded-2xl bg-[#13131a] border border-indigo-500/20 text-center">
              <span className="text-[9px] font-bold uppercase text-zinc-400 block leading-tight">Remaining</span>
              <span className="text-base sm:text-lg font-black text-white font-mono">
                {distanceRemainingKm} <span className="text-[10px] font-normal text-zinc-400">km</span>
              </span>
            </div>

            <div className="px-3 py-2 rounded-2xl bg-[#13131a] border border-indigo-500/20 text-center">
              <span className="text-[9px] font-bold uppercase text-zinc-400 block leading-tight">ETA</span>
              <span className="text-base sm:text-lg font-black text-emerald-400 font-mono">
                {etaMinsRemaining} <span className="text-[10px] font-normal text-zinc-400">min</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setVoiceEnabled(!voiceEnabled)}
              className={`p-2.5 rounded-2xl border transition-colors cursor-pointer ${
                voiceEnabled
                  ? 'bg-indigo-500/20 text-sky-400 border-indigo-500/40'
                  : 'bg-zinc-900 text-zinc-500 border-zinc-800'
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
              className="h-full bg-gradient-to-r from-indigo-500 via-sky-500 to-teal-400 transition-all duration-700 rounded-full"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* 2. REAL INTERACTIVE STREET MAP WITH GLOWING ROAD ROUTE */}
      <RealMapCanvas
        coordinates={routeCoordinates}
        origin={originCoord}
        destination={destCoord}
        pickupLabel={`1. ${booking.pickup.address.split(',')[0]}`}
        dropLabel={`2. ${booking.drop.address.split(',')[0]}`}
        progress={progress}
        isRideActive={isRideActive}
        olaMapsKey={tileApiKey}
        useOlaTiles={routeProvider === 'OLA_MAPS'}
        focusPoint={focusPoint}
        userGpsPoint={driverGpsPoint}
        providerBadge={providerBadgeText}
        heightClass="h-[340px] sm:h-[440px]"
      />

      {/* 3. FULL TURN-BY-TURN ROUTE & DIRECTIONS LIST */}
      <div className="rounded-3xl bg-[#0c0c10] border border-zinc-800 shadow-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDirectionsList(!showDirectionsList)}
          className="w-full p-4 sm:px-5 flex items-center justify-between text-left hover:bg-zinc-900/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-sky-400 border border-indigo-500/30 flex items-center justify-center">
              <RouteIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span>Route &amp; Turn-by-Turn Directions</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-sky-300 font-bold">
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
              <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-[11px] text-sky-200 flex items-center justify-between gap-2 mb-2">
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
                      ? 'bg-indigo-500/15 border-indigo-500/60 shadow-md shadow-indigo-500/10'
                      : isCompleted
                      ? 'bg-emerald-500/5 border-emerald-500/20 opacity-75 hover:opacity-100'
                      : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center font-black text-xs ${
                        isCurrent
                          ? 'bg-gradient-to-r from-indigo-600 to-teal-500 text-white'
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

      {/* 4. WORKFLOW STAGES: PICKUP OTP -> NAVIGATION -> DROP OTP */}
      {isDriverView && (
        <div className="space-y-4">
          {/* STEP 1: PICKUP OTP (RIDE STARTS WHEN ENTERED) */}
          {(booking.status === 'DRIVER_ASSIGNED' ||
            booking.status === 'DRIVER_ARRIVING_PICKUP' ||
            booking.status === 'BOOKING_CREATED') && (
            <div className="p-5 rounded-3xl bg-[#101017] border-2 border-indigo-500/40 shadow-xl space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-sky-400 font-bold text-sm">
                  <KeyRound className="w-5 h-5 text-sky-400" />
                  <span>Step 1: Enter Pickup OTP to Start Ride &amp; Navigation</span>
                </div>
                <span className="text-xs font-mono text-sky-300 font-bold bg-indigo-500/15 border border-indigo-500/40 px-3 py-1 rounded-lg shadow-sm">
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
                  className="w-full sm:w-64 p-3 bg-black border-2 border-sky-400 rounded-xl text-center text-xl font-mono font-black tracking-widest text-sky-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />

                <button
                  type="button"
                  onClick={handleVerifyPickup}
                  className="w-full sm:w-auto px-6 py-3.5 bg-gradient-to-r from-indigo-600 via-sky-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-black text-xs rounded-xl shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-105"
                >
                  <CheckCircle2 className="w-4 h-4 text-black" />
                  <span>Verify Pickup OTP &amp; Start Ride Navigation</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: RIDE IN PROGRESS (LIVE NAVIGATION TILL DROP) */}
          {isRideActive && (
            <div className="p-5 rounded-3xl bg-[#0e0e14] border-2 border-indigo-500/40 shadow-xl space-y-4">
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
                  className="w-full sm:w-auto px-6 py-3.5 bg-gradient-to-r from-indigo-600 to-teal-500 hover:from-indigo-500 hover:to-teal-400 text-white font-black text-xs rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-105"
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
            <div className="p-6 rounded-3xl bg-gradient-to-br from-[#0c0c10] via-[#14141c] to-[#07070a] border-2 border-indigo-500/40 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-teal-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-indigo-500/30">
                <Sparkles className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-black text-white">Ride Completed &amp; Succeeded!</h3>
              <p className="text-xs text-zinc-300 max-w-md mx-auto">
                Pickup and Drop OTPs verified along mapped route. Earnings of{' '}
                <strong className="text-sky-400 font-mono font-black">
                  ₹{booking.pricing?.totalAmount || 380}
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
