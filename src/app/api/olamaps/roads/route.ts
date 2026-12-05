import { NextResponse } from 'next/server';
import {
  snapPointsToRoad,
  getNearestRoad,
  getRoadSpeedLimits,
  getLocationElevation,
} from '@/lib/server/olaMaps/roadsService';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = body.action || 'nearest';

    if (action === 'snapToRoad') {
      const points: [number, number][] = Array.isArray(body.points) ? body.points : [];
      const res = await snapPointsToRoad(points);
      return NextResponse.json({ success: res.ok, ...res }, { status: res.ok ? 200 : 502 });
    }

    if (action === 'speedLimits') {
      const points: [number, number][] = Array.isArray(body.points) ? body.points : [];
      const res = await getRoadSpeedLimits(points);
      return NextResponse.json({ success: res.ok, ...res }, { status: res.ok ? 200 : 502 });
    }

    if (action === 'elevation') {
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      const res = await getLocationElevation(lat, lng);
      return NextResponse.json({ success: res.ok, ...res }, { status: res.ok ? 200 : 502 });
    }

    // Default: nearest road
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const res = await getNearestRoad(lat, lng);
    return NextResponse.json({ success: res.ok, ...res }, { status: res.ok ? 200 : 502 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Roads API error' }, { status: 500 });
  }
}
