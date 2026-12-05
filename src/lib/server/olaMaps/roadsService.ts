import { olaFetch } from '@/lib/server/olaMapsClient';

export async function snapPointsToRoad(points: [number, number][]): Promise<{
  ok: boolean;
  snappedPoints: Array<{ lat: number; lng: number; originalIndex?: number; snappedType?: string }>;
  error?: string;
}> {
  if (!points || points.length < 2) {
    return { ok: false, snappedPoints: [], error: 'At least 2 points required for snapToRoad' };
  }

  const pts = points.map(p => `${p[1]},${p[0]}`).join('|');
  const res = await olaFetch<any>(
    `/routing/v1/snapToRoad?points=${encodeURIComponent(pts)}&enhancePath=true`,
    { cacheTtlMs: 30_000 }
  );

  if (!res.ok) {
    return { ok: false, snappedPoints: [], error: res.error };
  }

  const snappedPoints = (res.data?.snapped_points || []).map((p: any) => ({
    lat: Number(p?.location?.lat),
    lng: Number(p?.location?.lng),
    originalIndex: p?.original_index,
    snappedType: p?.snapped_type,
  }));

  return { ok: true, snappedPoints };
}

export async function getNearestRoad(lat: number, lng: number): Promise<{
  ok: boolean;
  roadPoint: { lat: number; lng: number; distanceMeters: number } | null;
  error?: string;
}> {
  const res = await olaFetch<any>(
    `/routing/v1/nearestRoads?points=${lat},${lng}`,
    { cacheTtlMs: 30_000 }
  );

  if (!res.ok) {
    return { ok: false, roadPoint: null, error: res.error };
  }

  const first = Array.isArray(res.data?.results) ? res.data.results[0] : null;
  if (!first) return { ok: false, roadPoint: null, error: 'No nearby road returned' };

  return {
    ok: true,
    roadPoint: {
      lat: Number(first.lat),
      lng: Number(first.lng),
      distanceMeters: Number(first.distance || 0),
    },
  };
}

export async function getRoadSpeedLimits(points: [number, number][]): Promise<{
  ok: boolean;
  speedLimits: Array<{ placeId?: string; speedLimitKmph?: number }>;
  snappedCount: number;
  error?: string;
}> {
  if (!points || points.length === 0) {
    return { ok: false, speedLimits: [], snappedCount: 0, error: 'Points required' };
  }

  const pts = points.map(p => `${p[1]},${p[0]}`).join('|');
  const res = await olaFetch<any>(
    `/routing/v1/speedLimits?points=${encodeURIComponent(pts)}`,
    { cacheTtlMs: 60_000 }
  );

  if (!res.ok) {
    return { ok: false, speedLimits: [], snappedCount: 0, error: res.error };
  }

  return {
    ok: true,
    speedLimits: Array.isArray(res.data?.speed_limits) ? res.data.speed_limits : [],
    snappedCount: Array.isArray(res.data?.snapped_points) ? res.data.snapped_points.length : 0,
  };
}

export async function getLocationElevation(lat: number, lng: number): Promise<{
  ok: boolean;
  elevationMeters: number | null;
  error?: string;
}> {
  const res = await olaFetch<any>(
    `/places/v1/elevation?location=${lat},${lng}`,
    { cacheTtlMs: 300_000 }
  );

  if (!res.ok) {
    return { ok: false, elevationMeters: null, error: res.error };
  }

  const first = Array.isArray(res.data?.results) ? res.data.results[0] : null;
  const elevationMeters = typeof first?.elevation === 'number' ? first.elevation : null;
  return { ok: true, elevationMeters };
}
