'use client';

import React, { useState } from 'react';
import {
  Navigation,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Car,
  Bike,
  Footprints,
  Play,
  Pause,
  Square,
  LocateFixed,
  Volume2,
  VolumeX,
  CornerUpRight,
  CornerUpLeft,
  ArrowUp as ArrowUpIcon,
  RotateCcw,
  Flag,
  MapPin,
  Gauge,
} from 'lucide-react';
import type { ParsedOlaRoute, RouteDirectionStep } from '@/lib/server/olaMaps/routingService';

export interface RouteStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

interface DirectionsPlannerPanelProps {
  originStop: RouteStop | null;
  destinationStop: RouteStop | null;
  waypoints: RouteStop[];
  mode: 'driving' | 'bike' | 'walking';
  preference: 'fastest' | 'shortest';
  routes: ParsedOlaRoute[];
  activeRouteIdx: number;
  loadingRoute: boolean;
  isNavigating: boolean;
  isNavPaused: boolean;
  voiceEnabled: boolean;
  activeStepIdx: number;
  nearestRoadInfo?: { lat: number; lng: number; distanceMeters: number } | null;
  speedLimitInfo?: string | null;
  userSpeedKmph?: number | null;
  onModeChange: (m: 'driving' | 'bike' | 'walking') => void;
  onPreferenceChange: (p: 'fastest' | 'shortest') => void;
  onUseCurrentLocationAsOrigin: () => void;
  onSearchStopRequest: (slot: 'origin' | 'destination' | 'addWaypoint') => void;
  onRemoveWaypoint: (id: string) => void;
  onMoveWaypoint: (idx: number, dir: -1 | 1) => void;
  onOptimizeStops: () => void;
  onCalculateRoute: () => void;
  onSelectRouteIndex: (idx: number) => void;
  onClearRoute: () => void;
  onStartNavigation: () => void;
  onTogglePauseNavigation: () => void;
  onStopNavigation: () => void;
  onToggleVoice: () => void;
  onFocusStep: (loc: [number, number]) => void;
}

function stepIcon(maneuver: RouteDirectionStep['maneuver']) {
  if (maneuver === 'turn-right' || maneuver === 'slight-right') return <CornerUpRight className="w-4 h-4" />;
  if (maneuver === 'turn-left' || maneuver === 'slight-left') return <CornerUpLeft className="w-4 h-4" />;
  if (maneuver === 'uturn' || maneuver === 'roundabout') return <RotateCcw className="w-4 h-4" />;
  if (maneuver === 'destination') return <Flag className="w-4 h-4" />;
  return <ArrowUpIcon className="w-4 h-4" />;
}

export default function DirectionsPlannerPanel({
  originStop,
  destinationStop,
  waypoints,
  mode,
  preference,
  routes,
  activeRouteIdx,
  loadingRoute,
  isNavigating,
  isNavPaused,
  voiceEnabled,
  activeStepIdx,
  nearestRoadInfo,
  speedLimitInfo,
  userSpeedKmph,
  onModeChange,
  onPreferenceChange,
  onUseCurrentLocationAsOrigin,
  onSearchStopRequest,
  onRemoveWaypoint,
  onMoveWaypoint,
  onOptimizeStops,
  onCalculateRoute,
  onSelectRouteIndex,
  onClearRoute,
  onStartNavigation,
  onTogglePauseNavigation,
  onStopNavigation,
  onToggleVoice,
  onFocusStep,
}: DirectionsPlannerPanelProps) {
  const [showSteps, setShowSteps] = useState(true);
  const activeRoute = routes[activeRouteIdx] || null;
  const currentStep = activeRoute?.steps?.[activeStepIdx] || activeRoute?.steps?.[0];

  const formatDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
  const formatDur = (s: number) => {
    const mins = Math.max(1, Math.round(s / 60));
    if (mins < 60) return `${mins} min`;
    const hrs = Math.floor(mins / 60);
    return `${hrs} hr ${mins % 60} min`;
  };

  return (
    <div className="space-y-3 text-white">
      {/* Live Navigation HUD Banner when Navigating */}
      {isNavigating && activeRoute && (
        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/90 via-[#0e1512] to-[#0a0d0c] border-2 border-emerald-500/50 space-y-3 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-emerald-400 text-black flex items-center justify-center shrink-0">
                {currentStep ? stepIcon(currentStep.maneuver) : <Navigation className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 block">
                  {isNavPaused ? 'Navigation Paused' : 'Turn-by-Turn Active'}
                </span>
                <p className="text-sm font-black text-white leading-snug">
                  {currentStep?.instruction || 'Follow mapped route'}
                </p>
                {currentStep?.roadName && (
                  <span className="text-[11px] text-zinc-400 block truncate">
                    On: <strong className="text-sky-300">{currentStep.roadName}</strong>
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleVoice}
              className={`p-2 rounded-xl border cursor-pointer shrink-0 ${
                voiceEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-zinc-900 text-zinc-500 border-zinc-800'
              }`}
              title="Toggle voice instructions"
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2 rounded-xl bg-black/50 border border-zinc-800">
              <span className="text-[10px] text-zinc-400 block">Total</span>
              <span className="font-mono font-black text-sky-400">{formatDist(activeRoute.distanceMeters)}</span>
            </div>
            <div className="p-2 rounded-xl bg-black/50 border border-zinc-800">
              <span className="text-[10px] text-zinc-400 block">ETA</span>
              <span className="font-mono font-black text-emerald-400">{formatDur(activeRoute.durationSeconds)}</span>
            </div>
            <div className="p-2 rounded-xl bg-black/50 border border-zinc-800">
              <span className="text-[10px] text-zinc-400 block">Speed</span>
              <span className="font-mono font-black text-white">
                {userSpeedKmph !== null && userSpeedKmph !== undefined ? `${userSpeedKmph} km/h` : 'GPS'}
              </span>
            </div>
          </div>

          {(nearestRoadInfo || speedLimitInfo) && (
            <div className="flex items-center justify-between text-[11px] text-zinc-300 bg-black/40 px-3 py-1.5 rounded-xl border border-zinc-800">
              {nearestRoadInfo && (
                <span>Road snap offset: <strong>{nearestRoadInfo.distanceMeters.toFixed(1)}m</strong></span>
              )}
              {speedLimitInfo && (
                <span className="flex items-center gap-1 text-sky-300 font-bold">
                  <Gauge className="w-3.5 h-3.5" /> {speedLimitInfo}
                </span>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePauseNavigation}
              className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-bold border border-zinc-700 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isNavPaused ? <Play className="w-3.5 h-3.5 text-emerald-400" /> : <Pause className="w-3.5 h-3.5 text-sky-400" />}
              <span>{isNavPaused ? 'Resume' : 'Pause'}</span>
            </button>
            <button
              type="button"
              onClick={onStopNavigation}
              className="flex-1 py-2 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-bold border border-rose-500/30 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>End Trip</span>
            </button>
          </div>
        </div>
      )}

      {/* Mode Selector */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-zinc-900 rounded-2xl border border-zinc-800">
        {[
          { id: 'driving' as const, label: 'Driving', Icon: Car },
          { id: 'bike' as const, label: '2-Wheeler', Icon: Bike },
          { id: 'walking' as const, label: 'Walking', Icon: Footprints },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onModeChange(id)}
            className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              mode === id
                ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Stops Planner */}
      <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-2.5">
        {/* Origin */}
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-emerald-500 text-white text-[10px] font-black flex items-center justify-center shrink-0">
            A
          </span>
          <button
            type="button"
            onClick={() => onSearchStopRequest('origin')}
            className="flex-1 text-left px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 hover:border-zinc-700 text-xs truncate cursor-pointer"
          >
            {originStop ? originStop.name : 'Choose starting location...'}
          </button>
          <button
            type="button"
            onClick={onUseCurrentLocationAsOrigin}
            className="p-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-blue-400 border border-blue-500/30 cursor-pointer shrink-0"
            title="Use Current GPS Location"
          >
            <LocateFixed className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Intermediate Waypoints */}
        {waypoints.map((wp, idx) => (
          <div key={wp.id} className="flex items-center gap-1.5">
            <span className="w-6 h-6 rounded-full bg-[#FF9800] text-[#0B1424] text-[10px] font-black flex items-center justify-center shrink-0">
              {idx + 1}
            </span>
            <div className="flex-1 px-3 py-1.5 rounded-xl bg-black/50 border border-zinc-800 text-xs truncate">
              {wp.name}
            </div>
            <button
              type="button"
              onClick={() => onMoveWaypoint(idx, -1)}
              disabled={idx === 0}
              className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300 disabled:opacity-30 cursor-pointer"
              title="Move Stop Up"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onMoveWaypoint(idx, 1)}
              disabled={idx === waypoints.length - 1}
              className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300 disabled:opacity-30 cursor-pointer"
              title="Move Stop Down"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onRemoveWaypoint(wp.id)}
              className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 cursor-pointer"
              title="Remove Stop"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}

        {/* Destination */}
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center shrink-0">
            B
          </span>
          <button
            type="button"
            onClick={() => onSearchStopRequest('destination')}
            className="flex-1 text-left px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 hover:border-zinc-700 text-xs truncate cursor-pointer"
          >
            {destinationStop ? destinationStop.name : 'Choose destination...'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
          <button
            type="button"
            onClick={() => onSearchStopRequest('addWaypoint')}
            className="text-xs font-bold text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Stop
          </button>

          <div className="flex items-center gap-1.5">
            {(['fastest', 'shortest'] as const).map(p => (
              <button
                key={p}
                type="button"
                onClick={() => onPreferenceChange(p)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase cursor-pointer ${
                  preference === p ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40' : 'text-zinc-400'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onCalculateRoute}
            disabled={!originStop || !destinationStop || loadingRoute}
            className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-xs disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>{loadingRoute ? 'Routing...' : 'Get Route'}</span>
          </button>

          {waypoints.length > 0 && originStop && destinationStop && (
            <button
              type="button"
              onClick={onOptimizeStops}
              disabled={loadingRoute}
              className="py-2.5 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold text-xs flex items-center gap-1 cursor-pointer"
              title="Optimize stop sequence with Ola Route Optimizer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Optimize</span>
            </button>
          )}

          {routes.length > 0 && (
            <button
              type="button"
              onClick={onClearRoute}
              className="py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Routes & Alternatives Picker */}
      {routes.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
              {routes.length} Route{routes.length > 1 ? 's' : ''} Found
            </span>
            {!isNavigating && activeRoute && (
              <button
                type="button"
                onClick={onStartNavigation}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center gap-1 cursor-pointer shadow-md"
              >
                <Play className="w-3.5 h-3.5" /> Start Navigation
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {routes.map((rt, idx) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => onSelectRouteIndex(idx)}
                className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-all ${
                  idx === activeRouteIdx
                    ? 'bg-blue-500/15 border-blue-500/60'
                    : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-black text-white truncate">
                    {idx === 0 ? 'Fastest Option' : `Alternative ${idx}`}
                    {rt.summary ? ` • ${rt.summary}` : ''}
                  </p>
                  <span className="text-[10px] text-zinc-400">
                    {rt.steps.length} turns • {rt.hasTrafficData ? 'Traffic advisory data included' : 'Standard road polyline'}
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs font-black text-emerald-400 block">{formatDur(rt.durationSeconds)}</span>
                  <span className="text-[10px] font-mono text-zinc-400">{formatDist(rt.distanceMeters)}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Turn-by-Turn Instructions List */}
      {activeRoute && activeRoute.steps.length > 0 && (
        <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSteps(!showSteps)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-sky-300 hover:bg-zinc-800/50 cursor-pointer"
          >
            <span>Turn-by-Turn Instructions ({activeRoute.steps.length})</span>
            <span>{showSteps ? 'Hide' : 'Show'}</span>
          </button>

          {showSteps && (
            <div className="max-h-60 overflow-y-auto divide-y divide-zinc-800/70 px-3 pb-2">
              {activeRoute.steps.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onFocusStep(s.location)}
                  className={`w-full py-2 px-1 text-left flex items-center justify-between gap-2 text-xs hover:bg-zinc-800/40 rounded-lg cursor-pointer ${
                    isNavigating && idx === activeStepIdx ? 'bg-[#FF9800]/15 text-sky-300' : 'text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sky-400 shrink-0">{stepIcon(s.maneuver)}</span>
                    <span className="truncate">{idx + 1}. {s.instruction}</span>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                    {s.distanceMeters > 0 ? formatDist(s.distanceMeters) : 'End'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
