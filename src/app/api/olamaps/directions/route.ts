import { NextResponse } from 'next/server';
import {
  getOlaDirections,
  optimizeMultiStopRoute,
  getDistanceMatrix,
} from '@/lib/server/olaMaps/routingService';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = body.action || 'directions';

    if (action === 'optimize') {
      const stops: [number, number][] = Array.isArray(body.stops) ? body.stops : [];
      const opt = await optimizeMultiStopRoute({ stops });
      if (!opt.ok || !opt.route) {
        return NextResponse.json({ success: false, error: opt.error || 'Optimization failed' }, { status: 502 });
      }
      return NextResponse.json({ success: true, route: opt.route, routes: [opt.route] });
    }

    if (action === 'distanceMatrix') {
      const origins: [number, number][] = Array.isArray(body.origins) ? body.origins : [];
      const destinations: [number, number][] = Array.isArray(body.destinations) ? body.destinations : [];
      const matrix = await getDistanceMatrix({ origins, destinations });
      if (!matrix.ok) {
        return NextResponse.json({ success: false, error: matrix.error }, { status: 502 });
      }
      return NextResponse.json({ success: true, rows: matrix.rows });
    }

    const origin: [number, number] = body.origin;
    const destination: [number, number] = body.destination;
    if (!Array.isArray(origin) || !Array.isArray(destination) || origin.length < 2 || destination.length < 2) {
      return NextResponse.json({ success: false, error: 'origin and destination [lng, lat] required' }, { status: 400 });
    }

    const waypoints: [number, number][] = Array.isArray(body.waypoints) ? body.waypoints : [];
    const mode = body.mode === 'bike' || body.mode === 'walking' ? body.mode : 'driving';
    const alternatives = body.alternatives !== false;
    const preference = body.preference === 'shortest' ? 'shortest' : 'fastest';

    const result = await getOlaDirections({
      origin,
      destination,
      waypoints,
      mode,
      alternatives,
      preference,
    });

    if (!result.ok || result.routes.length === 0) {
      return NextResponse.json(
        { success: false, error: result.error || 'Unable to find route', routes: [] },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      primaryRoute: result.routes[0],
      routes: result.routes,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Routing error' }, { status: 500 });
  }
}
