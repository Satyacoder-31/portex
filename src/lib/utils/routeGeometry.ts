/**
 * Pure route-polyline geometry helpers shared by the ride map and its navigation HUD.
 * Coordinates are [lng, lat] tuples, distances are meters and bearings are degrees clockwise from north.
 */

export type LngLatTuple = [number, number];

const EARTH_RADIUS_M = 6371000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance between two coordinates in meters. */
export function haversineMeters(a: LngLatTuple, b: LngLatTuple): number {
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Index of the polyline vertex that lies closest to `point`. */
export function nearestRouteIndex(coords: LngLatTuple[], point: LngLatTuple): number {
  let bestIdx = 0;
  let best = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const dx = coords[i][0] - point[0];
    const dy = coords[i][1] - point[1];
    const d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Road distance from the polyline start to each vertex (entry `i` = meters up to vertex `i`). */
export function cumulativeRouteMeters(coords: LngLatTuple[]): number[] {
  const cum: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + haversineMeters(coords[i - 1], coords[i]));
  }
  return cum;
}

/** Compass bearing (0-360) when travelling from one coordinate to another. */
export function initialBearing(from: LngLatTuple, to: LngLatTuple): number {
  const lat1 = toRad(from[1]);
  const lat2 = toRad(to[1]);
  const dLng = toRad(to[0] - from[0]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Direction the route travels at `point`, sampled between the nearest vertex and a vertex
 * roughly `lookaheadMeters` further along the polyline. Reading it from the polyline (instead of
 * the raw GPS position) keeps the heading steady against GPS jitter.
 */
export function bearingAlongRoute(coords: LngLatTuple[], point: LngLatTuple, lookaheadMeters = 60): number {
  if (coords.length < 2) return 0;

  const cum = cumulativeRouteMeters(coords);
  const nearestIdx = nearestRouteIndex(coords, point);
  let lookIdx = nearestIdx;
  while (lookIdx < coords.length - 1 && cum[lookIdx] - cum[nearestIdx] < lookaheadMeters) {
    lookIdx++;
  }
  return initialBearing(coords[Math.max(nearestIdx - 1, 0)], coords[lookIdx]);
}

/**
 * Computes interpolated [lng, lat] and bearing along a polyline for progress in [0, 1].
 */
export function interpolateAlongRoute(
  coords: LngLatTuple[],
  progress: number
): { point: LngLatTuple; traveledCoords: LngLatTuple[]; bearing: number } {
  if (!coords || coords.length === 0) {
    return { point: [80.9462, 26.8467], traveledCoords: [], bearing: 0 };
  }
  if (coords.length === 1) {
    return { point: coords[0], traveledCoords: [coords[0]], bearing: 0 };
  }

  const clamped = Math.min(Math.max(progress, 0), 1);
  const segLengths: number[] = [];
  let totalLen = 0;

  for (let i = 0; i < coords.length - 1; i++) {
    const dx = coords[i + 1][0] - coords[i][0];
    const dy = coords[i + 1][1] - coords[i][1];
    const len = Math.hypot(dx, dy);
    segLengths.push(len);
    totalLen += len;
  }

  if (totalLen === 0) {
    return { point: coords[0], traveledCoords: [coords[0]], bearing: 0 };
  }

  const targetDist = clamped * totalLen;
  let accum = 0;
  const traveledCoords: LngLatTuple[] = [coords[0]];

  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (accum + segLen >= targetDist || i === segLengths.length - 1) {
      const ratio = segLen > 0 ? Math.min(Math.max((targetDist - accum) / segLen, 0), 1) : 0;
      const lng = coords[i][0] + (coords[i + 1][0] - coords[i][0]) * ratio;
      const lat = coords[i][1] + (coords[i + 1][1] - coords[i][1]) * ratio;
      const point: LngLatTuple = [lng, lat];
      traveledCoords.push(point);

      const dLng = coords[i + 1][0] - coords[i][0];
      const dLat = coords[i + 1][1] - coords[i][1];
      const bearing = (Math.atan2(dLng, dLat) * 180) / Math.PI;
      return { point, traveledCoords, bearing };
    }
    accum += segLen;
    traveledCoords.push(coords[i + 1]);
  }

  return { point: coords[coords.length - 1], traveledCoords: coords, bearing: 0 };
}

/** Google-style auto zoom: the view tightens as the next turn gets closer and relaxes on long straights. */
export function navigationZoom(distanceToTurnMeters: number): number {
  if (distanceToTurnMeters < 180) return 17.6;
  if (distanceToTurnMeters < 700) return 17.1;
  return 16.5;
}

/** Smallest absolute difference between two compass bearings, in degrees. */
export function angleDifference(a: number, b: number): number {
  return Math.abs((((a - b) + 540) % 360) - 180);
}

/** Google Maps-style distance label: rounded metres up to 1 km, one decimal beyond. */
export function formatRouteDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.max(Math.round(meters / 10) * 10, 10)} m`;
}
