import { olaFetch, decodePolyline5 } from '@/lib/server/olaMapsClient';

export interface RouteDirectionStep {
  instruction: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuver:
    | 'depart'
    | 'straight'
    | 'turn-right'
    | 'turn-left'
    | 'slight-right'
    | 'slight-left'
    | 'uturn'
    | 'roundabout'
    | 'destination';
  location: [number, number]; // [lng, lat]
}

export interface TrafficSegment {
  coordinates: [number, number][];
  level: 0 | 1 | 2 | 3; // 0=Low (Green), 1=Moderate (Orange), 2=Heavy (Red), 3=Severe (Dark Red)
}

export interface ParsedOlaRoute {
  id: string;
  summary: string;
  distanceMeters: number;
  durationSeconds: number;
  coordinates: [number, number][];
  steps: RouteDirectionStep[];
  trafficSegments: TrafficSegment[];
  hasTrafficData: boolean;
}

function mapManeuverType(type?: string, modifier?: string): RouteDirectionStep['maneuver'] {
  const combined = `${type || ''} ${modifier || ''}`.toLowerCase();
  if (combined.includes('arrive') || combined.includes('destination')) return 'destination';
  if (combined.includes('depart')) return 'depart';
  if (combined.includes('roundabout') || combined.includes('rotary')) return 'roundabout';
  if (combined.includes('uturn') || combined.includes('u-turn')) return 'uturn';
  if (combined.includes('slight right') || combined.includes('slight-right') || combined.includes('keep right')) {
    return 'slight-right';
  }
  if (combined.includes('slight left') || combined.includes('slight-left') || combined.includes('keep left')) {
    return 'slight-left';
  }
  if (combined.includes('right')) return 'turn-right';
  if (combined.includes('left')) return 'turn-left';
  return 'straight';
}

function extractRoadName(instruction: string, fallback = 'Main Arterial Road'): string {
  const match = instruction.match(/\b(?:onto|on|along|toward|towards)\s+(.+)$/i);
  if (match && match[1]) return match[1].trim();
  return fallback;
}

/**
 * Parses Ola Maps travel_advisory string ("startIdx,endIdx,level|...") into GeoJSON line segments.
 */
function parseTrafficAdvisory(
  advisory: unknown,
  coords: [number, number][]
): TrafficSegment[] {
  if (typeof advisory !== 'string' || !advisory.trim() || coords.length < 2) return [];
  const segments: TrafficSegment[] = [];
  const parts = advisory.split('|');

  for (const part of parts) {
    const [sStr, eStr, lvlStr] = part.split(',');
    const startIdx = Math.max(0, Number(sStr));
    const endIdx = Math.min(coords.length - 1, Number(eStr));
    const rawLevel = Number(lvlStr);
    if (
      !Number.isNaN(startIdx) &&
      !Number.isNaN(endIdx) &&
      endIdx > startIdx &&
      rawLevel >= 0 &&
      rawLevel <= 3
    ) {
      segments.push({
        coordinates: coords.slice(startIdx, endIdx + 1),
        level: rawLevel as 0 | 1 | 2 | 3,
      });
    }
  }
  return segments;
}

export async function getOlaDirections(params: {
  origin: [number, number]; // [lng, lat]
  destination: [number, number]; // [lng, lat]
  waypoints?: [number, number][]; // optional intermediate [lng, lat] stops
  mode?: 'driving' | 'bike' | 'walking';
  alternatives?: boolean;
  preference?: 'fastest' | 'shortest';
}): Promise<{
  ok: boolean;
  status: number;
  routes: ParsedOlaRoute[];
  error?: string;
}> {
  const {
    origin,
    destination,
    waypoints = [],
    mode = 'driving',
    alternatives = true,
    preference = 'fastest',
  } = params;

  const originParam = `${origin[1]},${origin[0]}`;
  const destParam = `${destination[1]},${destination[0]}`;

  let qs = `/routing/v1/directions?origin=${originParam}&destination=${destParam}&steps=true&overview=full&traffic_metadata=true`;
  if (alternatives && waypoints.length === 0) {
    qs += '&alternatives=true';
  }
  if (mode === 'bike' || mode === 'walking') {
    qs += `&mode=${mode}`;
  }
  if (waypoints.length > 0) {
    const wpStr = waypoints.map(w => `${w[1]},${w[0]}`).join('|');
    qs += `&waypoints=${encodeURIComponent(wpStr)}`;
  }

  const res = await olaFetch<any>(qs, { method: 'POST', cacheTtlMs: 30_000 });
  if (!res.ok) {
    return { ok: false, status: res.status, routes: [], error: res.error };
  }

  const rawRoutes = Array.isArray(res.data?.routes) ? res.data.routes : [];
  const parsedRoutes: ParsedOlaRoute[] = rawRoutes
    .map((r: any, routeIdx: number) => {
      const coords =
        typeof r.overview_polyline === 'string'
          ? decodePolyline5(r.overview_polyline)
          : Array.isArray(r?.geometry?.coordinates)
          ? r.geometry.coordinates
          : [];

      const legs = Array.isArray(r?.legs) ? r.legs : [];
      const totalDistance = legs.reduce((acc: number, l: any) => acc + Number(l?.distance || 0), 0);
      const totalDuration = legs.reduce((acc: number, l: any) => acc + Number(l?.duration || 0), 0);

      const steps: RouteDirectionStep[] = [];
      legs.forEach((leg: any) => {
        const legSteps = Array.isArray(leg?.steps) ? leg.steps : [];
        legSteps.forEach((s: any, idx: number) => {
          const cleanInstruction =
            (s.instructions || s.html_instructions || '').replace(/<[^>]*>?/gm, '').trim() ||
            `Continue step ${idx + 1}`;
          steps.push({
            instruction: cleanInstruction,
            roadName:
              s.name ||
              s.road_name ||
              extractRoadName(cleanInstruction, idx === legSteps.length - 1 ? 'Destination' : 'Road'),
            distanceMeters: Number(s.distance ?? s.distance?.value ?? 0),
            durationSeconds: Number(s.duration ?? s.duration?.value ?? 0),
            maneuver: mapManeuverType(s.maneuver?.type || s.maneuver, s.maneuver?.modifier),
            location: [
              Number(s.start_location?.lng ?? origin[0]),
              Number(s.start_location?.lat ?? origin[1]),
            ],
          });
        });
      });

      const trafficSegments = parseTrafficAdvisory(r.travel_advisory, coords);

      return {
        id: `ola-route-${routeIdx}`,
        summary: r.summary || (routeIdx === 0 ? 'Recommended Route' : `Alternative Route ${routeIdx}`),
        distanceMeters: totalDistance || Number(r.distance || 0),
        durationSeconds: totalDuration || Number(r.duration || 0),
        coordinates: coords,
        steps,
        trafficSegments,
        hasTrafficData: trafficSegments.length > 0,
      };
    })
    .filter((r: ParsedOlaRoute) => r.coordinates.length >= 2);

  if (preference === 'shortest' && parsedRoutes.length > 1) {
    parsedRoutes.sort((a, b) => a.distanceMeters - b.distanceMeters);
  } else if (parsedRoutes.length > 1) {
    parsedRoutes.sort((a, b) => a.durationSeconds - b.durationSeconds);
  }

  return { ok: true, status: res.status, routes: parsedRoutes };
}

export async function optimizeMultiStopRoute(params: {
  stops: [number, number][]; // [lng, lat][]
}): Promise<{
  ok: boolean;
  route: ParsedOlaRoute | null;
  error?: string;
}> {
  const { stops } = params;
  if (!stops || stops.length < 2) {
    return { ok: false, route: null, error: 'At least 2 stops are required' };
  }

  const locStr = stops.map(s => `${s[1]},${s[0]}`).join('|');
  const res = await olaFetch<any>(
    `/routing/v1/routeOptimizer?locations=${encodeURIComponent(locStr)}`,
    { method: 'POST', cacheTtlMs: 30_000 }
  );

  if (!res.ok) {
    return { ok: false, route: null, error: res.error };
  }

  const r = Array.isArray(res.data?.routes) ? res.data.routes[0] : null;
  if (!r) {
    return { ok: false, route: null, error: 'No optimized route returned' };
  }

  const coords =
    typeof r.overview_polyline === 'string'
      ? decodePolyline5(r.overview_polyline)
      : [];

  const legs = Array.isArray(r.legs) ? r.legs : [];
  const totalDistance = legs.reduce((acc: number, l: any) => acc + Number(l?.distance || 0), 0);
  const totalDuration = legs.reduce((acc: number, l: any) => acc + Number(l?.duration || 0), 0);
  const steps: RouteDirectionStep[] = [];

  legs.forEach((leg: any) => {
    (leg?.steps || []).forEach((s: any, idx: number) => {
      const cleanInstruction =
        (s.instructions || '').replace(/<[^>]*>?/gm, '').trim() || `Stop Leg ${idx + 1}`;
      steps.push({
        instruction: cleanInstruction,
        roadName: s.name || extractRoadName(cleanInstruction, 'Route Corridor'),
        distanceMeters: Number(s.distance || 0),
        durationSeconds: Number(s.duration || 0),
        maneuver: mapManeuverType(s.maneuver),
        location: [
          Number(s.start_location?.lng ?? stops[0][0]),
          Number(s.start_location?.lat ?? stops[0][1]),
        ],
      });
    });
  });

  return {
    ok: true,
    route: {
      id: 'ola-optimized-route',
      summary: 'Optimized Multi-Stop Route',
      distanceMeters: totalDistance,
      durationSeconds: totalDuration,
      coordinates: coords,
      steps,
      trafficSegments: parseTrafficAdvisory(r.travel_advisory, coords),
      hasTrafficData: false,
    },
  };
}

export async function getDistanceMatrix(params: {
  origins: [number, number][];
  destinations: [number, number][];
}): Promise<{
  ok: boolean;
  rows: Array<{ elements: Array<{ distanceMeters: number; durationSeconds: number; status?: string }> }>;
  error?: string;
}> {
  const { origins, destinations } = params;
  const origStr = origins.map(o => `${o[1]},${o[0]}`).join('|');
  const destStr = destinations.map(d => `${d[1]},${d[0]}`).join('|');

  const res = await olaFetch<any>(
    `/routing/v1/distanceMatrix?origins=${encodeURIComponent(origStr)}&destinations=${encodeURIComponent(destStr)}`,
    { cacheTtlMs: 60_000 }
  );

  if (!res.ok) {
    return { ok: false, rows: [], error: res.error };
  }

  const rows = (res.data?.rows || []).map((row: any) => ({
    elements: (row.elements || []).map((el: any) => ({
      distanceMeters: Number(el.distance || 0),
      durationSeconds: Number(el.duration || 0),
      status: el.status || 'OK',
    })),
  }));

  return { ok: true, rows };
}
