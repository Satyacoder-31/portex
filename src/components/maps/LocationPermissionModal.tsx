'use client';

import React from 'react';
import { LocateFixed, ShieldAlert, X, RefreshCw, MapPin, Settings } from 'lucide-react';

export type LocationPermissionStatus =
  | 'checking'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unavailable';

interface LocationPermissionModalProps {
  open: boolean;
  status: LocationPermissionStatus;
  errorMessage?: string | null;
  onAllow: () => void;
  onNotNow: () => void;
  onManualSearchFocus: () => void;
}

export default function LocationPermissionModal({
  open,
  status,
  errorMessage,
  onAllow,
  onNotNow,
  onManualSearchFocus,
}: LocationPermissionModalProps) {
  if (!open) return null;

  const isDenied = status === 'denied';
  const isUnavailable = status === 'unavailable';

  return (
    <div className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-md rounded-3xl bg-[#0e0e13] border-2 border-indigo-500/35 shadow-2xl overflow-hidden text-white">
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDenied || isUnavailable
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                    : 'bg-gradient-to-tr from-blue-500 to-cyan-400 text-white shadow-lg shadow-blue-500/25'
                }`}
              >
                {isDenied || isUnavailable ? (
                  <ShieldAlert className="w-6 h-6" />
                ) : (
                  <LocateFixed className="w-6 h-6" />
                )}
              </div>
              <div>
                <h3 className="text-lg font-black text-white">
                  {isDenied
                    ? 'Location Permission Denied'
                    : isUnavailable
                    ? 'Location Services Unavailable'
                    : 'Allow location access'}
                </h3>
                <span className="text-[11px] font-bold text-sky-400 uppercase tracking-wider">
                  Ola Krutrim Maps GPS
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onNotNow}
              className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Close location modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!isDenied && !isUnavailable ? (
            <>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Enable your location to discover nearby shops, restaurants, hospitals, services and get accurate navigation.
              </p>

              <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-2 text-xs text-zinc-300">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                  <span>Shows live blue GPS position &amp; street accuracy</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <span>Detects your street address using Ola Reverse Geocoding</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                  <span>Powers nearby shop distances &amp; live turn-by-turn navigation</span>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onAllow}
                  className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 via-sky-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-black text-xs shadow-lg shadow-indigo-500/25 cursor-pointer transition-transform active:scale-95"
                >
                  Allow Location
                </button>
                <button
                  type="button"
                  onClick={onNotNow}
                  className="py-3 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs border border-zinc-700 cursor-pointer"
                >
                  Not Now
                </button>
              </div>
            </>
          ) : isDenied ? (
            <>
              <p className="text-sm text-zinc-300 leading-relaxed">
                {errorMessage ||
                  'Location access was blocked or previously denied. You can still search any city, shop, or PIN code manually, or enable location in your browser settings.'}
              </p>

              <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-1.5 text-xs text-zinc-300">
                <p className="font-bold text-sky-400 flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5" /> How to re-enable in Browser Settings:
                </p>
                <p className="text-[11px] text-zinc-400">
                  1. Tap the <strong>Lock / Tune icon</strong> next to the website URL in your browser address bar.
                </p>
                <p className="text-[11px] text-zinc-400">
                  2. Set <strong>Location</strong> permission to <strong>Allow</strong>, then click <strong>Retry</strong> below.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onAllow}
                  className="w-full sm:flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Location</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNotNow();
                    onManualSearchFocus();
                  }}
                  className="w-full sm:flex-1 py-3 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer border border-zinc-700"
                >
                  <MapPin className="w-3.5 h-3.5 text-sky-400" />
                  <span>Select Address Manually</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-zinc-300 leading-relaxed">
                {errorMessage ||
                  'Your device or browser could not acquire a GPS signal right now. Please search an area manually to explore nearby shops and routes.'}
              </p>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onNotNow();
                    onManualSearchFocus();
                  }}
                  className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Search Location Manually</span>
                </button>
                <button
                  type="button"
                  onClick={onNotNow}
                  className="py-3 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs border border-zinc-700 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
