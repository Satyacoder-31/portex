import React from 'react';
import { ArrowUp, CornerUpLeft, CornerUpRight, Flag, MapPin, RotateCcw } from 'lucide-react';
import type { RouteDirectionStep } from '@/app/api/maps/directions/route';

/** Turn arrow for a routing maneuver, shared by the directions list and the navigation HUD. */
export function renderManeuverIcon(maneuver: RouteDirectionStep['maneuver'], className = 'w-5 h-5') {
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
