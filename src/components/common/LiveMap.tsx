'use client';

import React, { useState, useEffect } from 'react';
import { ShieldCheck, Route as RouteIcon } from 'lucide-react';
import RealMapCanvas from '@/components/delivery/RealMapCanvas';
import type { RouteDirectionStep } from '@/app/api/maps/directions/route';

interface LiveMapProps {
  pickupAddress: string;
  dropAddress: string;
  pickupLat?: number;
  pickupLng?: number;
  dropLat?: number;
  dropLng?: number;
  vehicleType?: string;
  driverName?: string;
  driverPlate?: string;
  statusStage?: string;
  interactive?: boolean;
  heightClass?: string;
}

export default function LiveMap({
  pickupAddress,
  dropAddress,
  pickupLat = 26.8505,
  pickupLng = 81.0065,
  dropLat = 26.8854,
  dropLng = 80.9452,
  driverName = 'Mohd. Imran Khan',
  driverPlate = 'UP32 EZ 4912',
  statusStage = 'IN_TRANSIT',
  heightClass = 'h-[300px] sm:h-[440px]',
}: LiveMapProps) {
  const [progress, setProgress] = useState(
    statusStage === 'DELIVERED'
      ? 1.0
      : statusStage === 'OUT_FOR_DELIVERY'
      ? 0.96
      : statusStage === 'IN_TRANSIT' || statusStage === 'ITEM_PICKED_UP'
      ? 0.25
      : 0.0
  );
  const [speed, setSpeed] = useState(
    statusStage === 'IN_TRANSIT' || statusStage === 'ITEM_PICKED_UP' ? 34 : 0
  );

  const defaultOrigin: [number, number] = [pickupLng, pickupLat];
  const defaultDest: [number, number] = [dropLng, dropLat];

  const [originCoord, setOriginCoord] = useState<[number, number]>(defaultOrigin);
  const [destCoord, setDestCoord] = useState<[number, number]>(defaultDest);
  const [coordinates, setCoordinates] = useState<[number, number][]>([defaultOrigin, defaultDest]);
  const [steps, setSteps] = useState<RouteDirectionStep[]>([]);
  const [distanceMeters, setDistanceMeters] = useState(8400);
  const [durationSeconds, setDurationSeconds] = useState(1200);
  const [provider, setProvider] = useState<'OLA_MAPS' | 'OSRM_LIVE' | 'FALLBACK'>('OSRM_LIVE');
  const [tileApiKey, setTileApiKey] = useState('');

  useEffect(() => {
    fetch('/api/olamaps/config')
      .then(r => r.json())
      .then(d => {
        if (d.success && d.tileApiKey) setTileApiKey(d.tileApiKey);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchRoute() {
      try {
        const res = await fetch('/api/maps/directions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            originLat: pickupLat,
            originLng: pickupLng,
            destLat: dropLat,
            destLng: dropLng,
            originAddress: pickupAddress,
            destAddress: dropAddress,
          }),
        });
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (data.success) {
            if (Array.isArray(data.origin)) setOriginCoord(data.origin);
            if (Array.isArray(data.destination)) setDestCoord(data.destination);
            if (Array.isArray(data.coordinates)) setCoordinates(data.coordinates);
            if (Array.isArray(data.steps)) setSteps(data.steps);
            if (data.distanceMeters) setDistanceMeters(data.distanceMeters);
            if (data.durationSeconds) setDurationSeconds(data.durationSeconds);
            if (data.provider) setProvider(data.provider);
          }
        }
      } catch {
        // Fallback already initialized
      }
    }
    fetchRoute();
    return () => {
      cancelled = true;
    };
  }, [pickupAddress, dropAddress, pickupLat, pickupLng, dropLat, dropLng]);

  useEffect(() => {
    if (statusStage === 'DELIVERED') {
      setProgress(1.0);
      setSpeed(0);
    } else if (statusStage === 'OUT_FOR_DELIVERY') {
      setProgress(0.96);
      setSpeed(0);
    } else if (statusStage === 'IN_TRANSIT' || statusStage === 'ITEM_PICKED_UP') {
      setProgress(0.25);
      setSpeed(34);
    } else {
      setProgress(0.0);
      setSpeed(0);
    }
  }, [statusStage]);

  const distanceKm = (distanceMeters / 1000).toFixed(1);
  const etaMins = Math.max(2, Math.round((durationSeconds / 60) * (1 - progress)));

  return (
    <div className="space-y-3">
      <div className="relative">
        <RealMapCanvas
          coordinates={coordinates}
          origin={originCoord}
          destination={destCoord}
          pickupLabel={pickupAddress.split(',')[0] || 'Pickup'}
          dropLabel={dropAddress.split(',')[0] || 'Drop'}
          progress={progress}
          isRideActive={statusStage !== 'DELIVERED'}
          olaMapsKey={tileApiKey}
          useOlaTiles={provider === 'OLA_MAPS'}
          providerBadge={`GPS LIVE • ${speed} km/h • ETA ${etaMins}m`}
          heightClass={heightClass}
        />

        {/* Compact Bottom Driver Overlay */}
        <div className="mt-2 p-3 sm:px-4 rounded-2xl bg-slate-900/95 border border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-yellow-400 flex items-center justify-center text-black font-black text-xs shrink-0">
              {driverName
                .split(' ')
                .map(w => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h4 className="text-white font-bold text-xs sm:text-sm truncate">{driverName}</h4>
                <span className="text-[9px] font-bold px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300 rounded-full inline-flex items-center gap-0.5">
                  <ShieldCheck className="w-3 h-3" /> Verified
                </span>
              </div>
              <p className="text-[10px] sm:text-xs text-slate-400 truncate">
                {driverPlate} &bull; {distanceKm} km Route &bull; {steps.length || 4} Directions
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="text-[9px] text-slate-400 block">Stage</span>
            <span className="text-[10px] sm:text-xs font-bold text-amber-400 uppercase tracking-wide">
              {statusStage.replace(/_/g, ' ')}
            </span>
          </div>
        </div>
      </div>

      {steps.length > 0 && (
        <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-400">
            <span className="flex items-center gap-1.5">
              <RouteIcon className="w-3.5 h-3.5" /> Next Directions Preview ({distanceKm} km)
            </span>
            <span className="text-zinc-400 font-normal">{steps.length} steps</span>
          </div>
          <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
            {steps.slice(0, 5).map((s, idx) => (
              <div key={idx} className="flex items-center justify-between text-[11px] text-zinc-300 py-1 border-t border-zinc-800/70 first:border-t-0">
                <span className="truncate pr-2">
                  {idx + 1}. {s.instruction}
                </span>
                <span className="text-amber-400 font-mono shrink-0">
                  {s.distanceMeters >= 1000 ? `${(s.distanceMeters / 1000).toFixed(1)} km` : `${s.distanceMeters} m`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
