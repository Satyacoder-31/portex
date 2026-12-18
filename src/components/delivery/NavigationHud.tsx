'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { List, X } from 'lucide-react';
import type { RouteDirectionStep } from '@/app/api/maps/directions/route';
import { renderManeuverIcon } from '@/components/delivery/maneuverIcons';
import { formatRouteDistance } from '@/lib/utils/routeGeometry';

const CLOCK_TICK_MS = 15_000;
// A clock store keeps the arrival time stable as the remaining duration ticks down
const subscribeToClock = (onTick: () => void) => {
  const id = setInterval(onTick, CLOCK_TICK_MS);
  return () => clearInterval(id);
};
const getClockSnapshot = () => Math.floor(Date.now() / CLOCK_TICK_MS) * CLOCK_TICK_MS;
const getServerClockSnapshot = () => 0;

interface NavigationHudProps {
  /** Ride leg being driven right now: the way to the pickup, the way to the drop, or a generic destination. */
  leg: 'pickup' | 'drop' | 'destination';
  /** Human-readable destination name used on the final guidance card. */
  destinationName?: string;
  /** Road the vehicle is currently on. */
  currentRoad: string;
  nextTurn: RouteDirectionStep | null;
  thenTurn: RouteDirectionStep | null;
  steps: RouteDirectionStep[];
  currentStepIdx: number;
  distanceToTurnMeters: number;
  remainingMeters: number;
  remainingSeconds: number;
  /** Totals for the whole leg, shown on the steps sheet. */
  summary: string;
  speedKmph: number;
  gpsGranted: boolean;
  onEnableGps: () => void;
  onExit: () => void;
  onFocusStep: (location: [number, number]) => void;
}

function formatRemaining(seconds: number): string {
  if (seconds < 60) return '< 1 min';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${Math.floor(seconds / 3600)} hr ${Math.round((seconds % 3600) / 60)} min`;
}

/**
 * Google Maps-style guidance overlay for an active ride: next-turn card, live ETA bar,
 * exit control and a swipe-up style sheet with every remaining direction.
 * It is rendered on top of the map, so only the cards themselves catch pointer events.
 */
export default function NavigationHud({
  leg,
  destinationName,
  currentRoad,
  nextTurn,
  thenTurn,
  steps,
  currentStepIdx,
  distanceToTurnMeters,
  remainingMeters,
  remainingSeconds,
  summary,
  speedKmph,
  gpsGranted,
  onEnableGps,
  onExit,
  onFocusStep,
}: NavigationHudProps) {
  const [stepsOpen, setStepsOpen] = useState(false);
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, getServerClockSnapshot);

  // Guidance only renders after the driver taps Start, so the clock is client-only; the empty
  // server snapshot just keeps a hypothetical SSR pass deterministic.
  const arrivalLabel = now
    ? new Date(now + remainingSeconds * 1000).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

  const isFinalLeg = !nextTurn;
  const isPickupLeg = leg === 'pickup';
  const isDropLeg = leg === 'drop';
  const etaLabel = isPickupLeg ? 'Pickup ETA' : isDropLeg ? 'Drop ETA' : 'ETA';
  const distanceLabel = isPickupLeg ? 'to pickup' : isDropLeg ? 'to drop' : 'to destination';
  const arrivalName = destinationName ?? (isPickupLeg ? 'pickup' : 'destination');
  const cardIconClass = 'w-11 h-11 sm:w-[52px] sm:h-[52px] stroke-[2]';

  return (
    <>
      {/* Next-turn guidance cards */}
      <div className="absolute left-3 top-3 right-16 sm:right-auto sm:w-[330px] flex flex-col items-start gap-2">
        <div className="pointer-events-auto w-full flex items-stretch rounded-2xl overflow-hidden bg-white dark:bg-[#202124] text-slate-900 dark:text-zinc-100 shadow-[0_4px_18px_rgba(0,0,0,0.3)]">
          <div className="w-[72px] sm:w-[88px] shrink-0 flex items-center justify-center bg-blue-50 dark:bg-[#2d2f33] text-blue-600 dark:text-[#8ab4f8]">
            {renderManeuverIcon(isFinalLeg ? 'destination' : nextTurn.maneuver, cardIconClass)}
          </div>
          <div className="min-w-0 flex-1 px-3.5 py-3">
            <div className="text-[28px] sm:text-[34px] leading-none tracking-tight tabular-nums">
              {formatRouteDistance(isFinalLeg ? remainingMeters : distanceToTurnMeters)}
            </div>
            <div className="mt-1.5 text-xs sm:text-[13px] text-slate-600 dark:text-zinc-400 truncate">
              {isFinalLeg ? `Arrive at ${arrivalName}` : `on ${currentRoad || 'current road'}`}
            </div>
          </div>
        </div>

        {thenTurn && (
          <div className="pointer-events-auto max-w-full flex items-center gap-2.5 rounded-2xl px-3 py-2 bg-white/95 dark:bg-[#2b2c2f]/95 text-slate-900 dark:text-zinc-100 shadow-[0_2px_10px_rgba(0,0,0,0.25)]">
            <span className="shrink-0 text-slate-600 dark:text-zinc-300">
              {renderManeuverIcon(thenTurn.maneuver, 'w-5 h-5')}
            </span>
            <span className="min-w-0">
              <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">Then</span>
              <span className="block text-xs font-medium truncate">{thenTurn.instruction}</span>
            </span>
          </div>
        )}

        {!gpsGranted && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-full pl-3 pr-1.5 py-1.5 bg-white/95 dark:bg-[#2b2c2f]/95 text-slate-700 dark:text-zinc-200 shadow-[0_2px_10px_rgba(0,0,0,0.25)]">
            <span className="text-[11px] font-medium whitespace-nowrap">GPS is off &bull; showing the mapped route</span>
            <button
              type="button"
              onClick={onEnableGps}
              className="px-2.5 py-1 rounded-full bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] text-[11px] font-medium cursor-pointer"
            >
              Enable
            </button>
          </div>
        )}
      </div>

      {/* Speedometer & directions list, stacked under the map's compass control */}
      <div className="absolute right-3 top-28 flex flex-col items-end gap-2">
        {gpsGranted && (
          <div className="rounded-xl px-2.5 py-1.5 text-center bg-white/90 dark:bg-[#202124]/90 text-slate-900 dark:text-zinc-100 shadow-[0_2px_10px_rgba(0,0,0,0.25)]">
            <div className="text-sm leading-tight font-medium tabular-nums">{speedKmph}</div>
            <div className="text-[9px] uppercase tracking-wide text-slate-500 dark:text-zinc-400">km/h</div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setStepsOpen(open => !open)}
          aria-label="Show directions list"
          aria-expanded={stepsOpen}
          className="w-10 h-10 rounded-full bg-white dark:bg-[#202124] text-blue-600 dark:text-[#8ab4f8] border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shadow-lg cursor-pointer"
          title="Directions list"
        >
          <List className="w-5 h-5" />
        </button>
      </div>

      {/* Exit navigation + live ETA bar */}
      <div className="absolute inset-x-3 bottom-3 flex items-center gap-2">
        <button
          type="button"
          onClick={onExit}
          aria-label="Exit navigation"
          title="Exit navigation"
          className="w-11 h-11 shrink-0 rounded-full bg-rose-500 hover:bg-rose-400 text-white flex items-center justify-center shadow-lg cursor-pointer transition-transform active:scale-95"
        >
          <X className="w-5 h-5" strokeWidth={2.5} />
        </button>

        <div className="pointer-events-auto flex-1 grid grid-cols-3 divide-x divide-zinc-200 dark:divide-zinc-700 rounded-2xl bg-white dark:bg-[#202124] text-slate-900 dark:text-zinc-100 shadow-[0_4px_18px_rgba(0,0,0,0.3)]">
          <div className="px-2 py-2.5 text-center">
            <div className="text-base sm:text-xl leading-tight tabular-nums">{arrivalLabel}</div>
            <div className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-zinc-400">{etaLabel}</div>
          </div>
          <div className="px-2 py-2.5 text-center">
            <div className="text-base sm:text-xl leading-tight tabular-nums">{formatRemaining(remainingSeconds)}</div>
            <div className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-zinc-400">remaining</div>
          </div>
          <div className="px-2 py-2.5 text-center">
            <div className="text-base sm:text-xl leading-tight tabular-nums">{formatRouteDistance(remainingMeters)}</div>
            <div className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-zinc-400">{distanceLabel}</div>
          </div>
        </div>

        <span className="hidden sm:flex w-11 shrink-0" />
      </div>

      {/* Directions list sheet */}
      {stepsOpen && (
        <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-40 max-h-[64%] flex flex-col rounded-t-3xl bg-white dark:bg-[#17181b] text-slate-900 dark:text-zinc-100 shadow-[0_-8px_32px_rgba(0,0,0,0.4)]">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
            <div className="min-w-0">
              <div className="text-sm font-medium">Directions</div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">{summary}</div>
            </div>
            <button
              type="button"
              onClick={() => setStepsOpen(false)}
              aria-label="Close directions list"
              className="p-2 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-y-auto">
            {steps.map((step, idx) => {
              const isNext = idx === currentStepIdx + 1;
              const isPassed = idx <= currentStepIdx;
              return (
                <button
                  key={`${idx}-${step.roadName}`}
                  type="button"
                  onClick={() => onFocusStep(step.location)}
                  className={`w-full text-left flex items-center gap-3 px-4 py-3 border-b border-zinc-100 dark:border-zinc-800/70 cursor-pointer last:border-b-0 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 ${
                    isPassed ? 'opacity-50' : ''
                  } ${isNext ? 'bg-blue-50 dark:bg-blue-500/10' : ''}`}
                >
                  <span className={isNext ? 'text-blue-600 dark:text-[#8ab4f8]' : 'text-slate-600 dark:text-zinc-300'}>
                    {renderManeuverIcon(step.maneuver, 'w-5 h-5')}
                  </span>
                  <span className="flex-1 min-w-0 text-[13px] leading-snug">
                    {idx + 1}. {step.instruction}
                    <span className="block text-[11px] text-slate-500 dark:text-zinc-400">{step.roadName}</span>
                  </span>
                  <span className="text-xs text-slate-600 dark:text-zinc-300 tabular-nums shrink-0">
                    {step.distanceMeters > 0 ? formatRouteDistance(step.distanceMeters) : 'End'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
