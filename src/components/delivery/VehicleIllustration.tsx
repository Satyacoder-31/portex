'use client';

import React from 'react';
import type { DeliveryVehicleType } from '@/types';

interface VehicleIllustrationProps {
  vehicleType: DeliveryVehicleType | string;
  size?: 'sm' | 'md' | 'lg';
  dimensionLabel?: string;
}

/**
 * Porter-style clean studio SVG transport illustrations reused across
 * Cargo Booking ("Select Vehicle") and Driver Pilot ("Fleet & Add Vehicle").
 */
export default function VehicleIllustration({
  vehicleType,
  size = 'md',
  dimensionLabel,
}: VehicleIllustrationProps) {
  const boxCls =
    size === 'lg'
      ? 'w-36 h-24 sm:w-44 sm:h-28'
      : size === 'sm'
      ? 'w-12 h-9'
      : 'w-16 h-12 sm:w-20 sm:h-14';

  const type = String(vehicleType || 'TWO_WHEELER').toUpperCase();

  const renderSvg = () => {
    if (type === 'TWO_WHEELER') {
      return (
        <svg viewBox="0 0 120 76" className={boxCls} aria-hidden="true">
          {/* Rear cargo delivery box */}
          <rect x="16" y="18" width="24" height="20" rx="3" fill="#2563eb" />
          <path d="M16 24h24" stroke="#93c5fd" strokeWidth="1.5" />
          {/* Frame & seat */}
          <path d="M32 38h26l16-14h14" stroke="#cbd5e1" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <path d="M38 35h22" stroke="#1e293b" strokeWidth="5" strokeLinecap="round" />
          <path d="M58 38l18-16" stroke="#1e3a8a" strokeWidth="4" strokeLinecap="round" />
          {/* Handlebar & mirror */}
          <path d="M74 16h12" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
          <circle cx="86" cy="24" r="4" fill="#60a5fa" />
          {/* Engine block */}
          <rect x="46" y="40" width="16" height="12" rx="3" fill="#334155" />
          {/* Wheels */}
          <circle cx="32" cy="54" r="14" fill="#1e293b" />
          <circle cx="32" cy="54" r="8" fill="#e2e8f0" />
          <circle cx="88" cy="54" r="14" fill="#1e293b" />
          <circle cx="88" cy="54" r="8" fill="#e2e8f0" />
          {/* Dimension bracket */}
          {size === 'lg' && (
            <g>
              <path d="M11 18v20M8 18h6M8 38h6" stroke="#1e40af" strokeWidth="1.5" />
            </g>
          )}
        </svg>
      );
    }

    if (type === 'ELECTRIC_CARGO' || type === 'THREE_WHEELER_AUTO') {
      const isEv = type === 'ELECTRIC_CARGO';
      return (
        <svg viewBox="0 0 120 76" className={boxCls} aria-hidden="true">
          {/* Closed cargo cabin */}
          <rect x="16" y="14" width="46" height="36" rx="4" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2" />
          <path d="M16 32h46" stroke="#e2e8f0" strokeWidth="1.5" />
          {/* Front auto cockpit */}
          <path d="M62 20h20l12 18v12H62z" fill={isEv ? '#e0f2fe' : '#e2e8f0'} stroke="#64748b" strokeWidth="2" strokeLinejoin="round" />
          {/* Windshield */}
          <path d="M67 24h12l7 11H67z" fill="#1e3a8a" />
          {/* Stripe / EV accent */}
          <rect x="64" y="40" width="26" height="5" rx="2" fill={isEv ? '#0284c7' : '#2563eb'} />
          {/* Chassis */}
          <rect x="14" y="50" width="80" height="5" rx="2" fill="#334155" />
          {/* Wheels */}
          <circle cx="30" cy="58" r="10" fill="#0f172a" />
          <circle cx="30" cy="58" r="5" fill="#cbd5e1" />
          <circle cx="82" cy="58" r="10" fill="#0f172a" />
          <circle cx="82" cy="58" r="5" fill="#cbd5e1" />
        </svg>
      );
    }

    if (type === 'EICHER_14FT' || type === 'TEMPO_CLOSED') {
      return (
        <svg viewBox="0 0 128 76" className={boxCls} aria-hidden="true">
          {/* Secondary ghost twin silhouette on large heavy truck */}
          {type === 'EICHER_14FT' && (
            <g opacity="0.45" transform="translate(-8,-6) scale(0.9)">
              <rect x="14" y="14" width="60" height="32" rx="3" fill="#dbeafe" stroke="#64748b" strokeWidth="1.5" />
              <path d="M74 22h18l8 12v12H74z" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.5" />
            </g>
          )}
          {/* Main closed freight box */}
          <rect x="14" y="14" width="62" height="36" rx="4" fill="#f8fafc" stroke="#64748b" strokeWidth="2" />
          <line x1="34" y1="14" x2="34" y2="50" stroke="#cbd5e1" strokeWidth="1.5" />
          <line x1="54" y1="14" x2="54" y2="50" stroke="#cbd5e1" strokeWidth="1.5" />
          {/* Truck cab */}
          <path d="M76 22h22l10 14v14H76z" fill="#f1f5f9" stroke="#475569" strokeWidth="2" strokeLinejoin="round" />
          <path d="M80 26h14l7 10H80z" fill="#1e3a8a" />
          <rect x="78" y="42" width="26" height="4" rx="1.5" fill="#2563eb" />
          {/* Wheels */}
          <circle cx="30" cy="56" r="10" fill="#0f172a" />
          <circle cx="30" cy="56" r="5" fill="#cbd5e1" />
          <circle cx="56" cy="56" r="10" fill="#0f172a" />
          <circle cx="56" cy="56" r="5" fill="#cbd5e1" />
          <circle cx="92" cy="56" r="10" fill="#0f172a" />
          <circle cx="92" cy="56" r="5" fill="#cbd5e1" />
        </svg>
      );
    }

    // Mini truck / Tata Ace / Pickup 8ft
    return (
      <svg viewBox="0 0 120 76" className={boxCls} aria-hidden="true">
        {/* Truck bed / covered hood */}
        <rect x="16" y="18" width="52" height="30" rx="3" fill="#f8fafc" stroke="#64748b" strokeWidth="2" />
        <path d="M16 33h52" stroke="#e2e8f0" strokeWidth="1.5" />
        {/* Cab */}
        <path d="M68 24h22l10 14v10H68z" fill="#f1f5f9" stroke="#475569" strokeWidth="2" strokeLinejoin="round" />
        <path d="M72 28h14l7 10H72z" fill="#1e3a8a" />
        <rect x="70" y="42" width="26" height="4" rx="1.5" fill="#2563eb" />
        {/* Bumper */}
        <rect x="14" y="48" width="88" height="4" rx="2" fill="#334155" />
        {/* Wheels */}
        <circle cx="32" cy="57" r="10" fill="#0f172a" />
        <circle cx="32" cy="57" r="5" fill="#cbd5e1" />
        <circle cx="84" cy="57" r="10" fill="#0f172a" />
        <circle cx="84" cy="57" r="5" fill="#cbd5e1" />
      </svg>
    );
  };

  return (
    <div className="relative inline-flex items-center justify-center shrink-0">
      {size === 'lg' && dimensionLabel && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-2 sm:-translate-x-4 text-[10px] font-black text-blue-800 dark:text-sky-300 bg-white/90 dark:bg-slate-900/90 px-1.5 py-0.5 rounded border border-blue-200 dark:border-sky-800 shadow-xs">
          {dimensionLabel}
        </span>
      )}
      {renderSvg()}
    </div>
  );
}
