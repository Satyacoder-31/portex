import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const OLA_MAPS_API_KEY = process.env.OLA_MAPS_API_KEY || 's9EYpr0g5hauoasqUw4VBsnJTODzoyZ';

export interface RouteDirectionStep {
  instruction: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuver: 'depart' | 'straight' | 'turn-right' | 'turn-left' | 'slight-right' | 'slight-left' | 'uturn' | 'roundabout' | 'destination';
  location: [number, number]; // [lng, lat]
}

/**
 * Decodes Google/Ola encoded polyline strings into [lng, lat] GeoJSON coordinates.
 */
function decodePolyline(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    coords.push([lng / 1e5, lat / 1e5]);
  }
  return coords;
}

function mapManeuverType(type?: string, modifier?: string): RouteDirectionStep['maneuver'] {
  const combined = `${type || ''} ${modifier || ''}`.toLowerCase();
  if (combined.includes('arrive') || combined.includes('destination')) return 'destination';
  if (combined.includes('depart')) return 'depart';
  if (combined.includes('roundabout') || combined.includes('rotary')) return 'roundabout';
  if (combined.includes('uturn') || combined.includes('u-turn')) return 'uturn';
  if (combined.includes('slight right') || combined.includes('slight-right') || combined.includes('keep right')) return 'slight-right';
  if (combined.includes('slight left') || combined.includes('slight-left') || combined.includes('keep left')) return 'slight-left';
  if (combined.includes('right')) return 'turn-right';
  if (combined.includes('left')) return 'turn-left';
  return 'straight';
}

function formatOsrmInstruction(step: any, isLast: boolean, destLabel?: string): string {
  if (isLast || step.maneuver?.type === 'arrive') {
    return destLabel ? `Arrive at destination (${destLabel})` : 'Arrive at drop destination';
  }
  const road = step.name && step.name.trim() ? step.name.trim() : '';
  const type = step.maneuver?.type || 'continue';
  const modifier = step.maneuver?.modifier || '';

  if (type === 'depart') {
    return road ? `Start driving on ${road}` : 'Depart from pickup location';
  }
  if (type === 'roundabout' || type === 'rotary') {
    const exit = step.maneuver?.exit ? `take exit ${step.maneuver.exit}` : 'proceed';
    return road ? `At the roundabout, ${exit} onto ${road}` : `At the roundabout, ${exit}`;
  }
  if (type === 'turn' || type === 'end of road' || type === 'fork') {
    const mod = modifier ? modifier.replace(/_/g, ' ') : 'ahead';
    return road ? `Turn ${mod} onto ${road}` : `Turn ${mod}`;
  }
  if (type === 'merge' || type === 'on ramp' || type === 'off ramp') {
    return road ? `Take ramp ${modifier || ''} onto ${road}`.trim() : 'Merge onto main road';
  }
  if (type === 'new name' || type === 'continue') {
    if (modifier && modifier !== 'straight') {
      return road ? `Keep ${modifier} onto ${road}` : `Keep ${modifier}`;
    }
    return road ? `Continue straight on ${road}` : 'Continue straight';
  }
  return road ? `Continue onto ${road}` : 'Follow route ahead';
}

async function geocodeAddress(address: string): Promise<[number, number] | null> {
  if (!address || address.trim().length < 4) return null;
  try {
    // 1. Try Ola Maps Geocoding
    const olaGeoUrl = `https://api.olamaps.io/places/v1/geocode?address=${encodeURIComponent(address)}&api_key=${OLA_MAPS_API_KEY}`;
    const olaRes = await fetch(olaGeoUrl, { headers: { 'X-Request-Id': crypto.randomUUID() }, cache: 'no-store' });
    if (olaRes.ok) {
      const data = await olaRes.json();
      const loc = data?.geocodingResults?.[0]?.geometry?.location;
      if (loc?.lat && loc?.lng) return [Number(loc.lng), Number(loc.lat)];
    }
  } catch {
    // fallback below
  }

  try {
    // 2. Fallback Nominatim Geocoder
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`;
    const nomRes = await fetch(nomUrl, {
      headers: { 'User-Agent': 'PortexLogisticsApp/1.0' },
      cache: 'no-store',
    });
    if (nomRes.ok) {
      const results = await nomRes.json();
      if (Array.isArray(results) && results[0]?.lat && results[0]?.lon) {
        return [Number(results[0].lon), Number(results[0].lat)];
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    let originLat = Number(body.originLat);
    let originLng = Number(body.originLng);
    let destLat = Number(body.destLat);
    let destLng = Number(body.destLng);
    const originAddress = typeof body.originAddress === 'string' ? body.originAddress : '';
    const destAddress = typeof body.destAddress === 'string' ? body.destAddress : '';

    // Geocode addresses if coordinates were not explicitly provided or are identical
    if ((!originLat || !originLng || Number.isNaN(originLat)) && originAddress) {
      const geo = await geocodeAddress(originAddress);
      if (geo) {
        [originLng, originLat] = geo;
      }
    }
    if ((!destLat || !destLng || Number.isNaN(destLat)) && destAddress) {
      const geo = await geocodeAddress(destAddress);
      if (geo) {
        [destLng, destLat] = geo;
      }
    }

    // Default Lucknow coordinates (Gomti Nagar -> Aliganj) if still missing
    if (!originLat || !originLng || Number.isNaN(originLat)) {
      originLat = 26.8505;
      originLng = 81.0065;
    }
    if (!destLat || !destLng || Number.isNaN(destLat)) {
      destLat = 26.8854;
      destLng = 80.9452;
    }

    // 1. Try Ola Maps Routing & Directions API first
    let olaMapsStatus = 0;
    try {
      const olaUrl = `https://api.olamaps.io/routing/v1/directions?origin=${originLat},${originLng}&destination=${destLat},${destLng}&steps=true&overview=full&api_key=${OLA_MAPS_API_KEY}`;
      const olaRes = await fetch(olaUrl, {
        method: 'POST',
        headers: {
          'X-Request-Id': crypto.randomUUID(),
        },
        cache: 'no-store',
      });
      olaMapsStatus = olaRes.status;

      if (olaRes.ok) {
        const olaData = await olaRes.json();
        const route = olaData?.routes?.[0];
        if (route) {
          const encodedPoly = route.overview_polyline;
          const coordinates =
            typeof encodedPoly === 'string'
              ? decodePolyline(encodedPoly)
              : Array.isArray(route?.geometry?.coordinates)
              ? route.geometry.coordinates
              : [];

          const leg = route?.legs?.[0];
          const rawSteps = Array.isArray(leg?.steps) ? leg.steps : [];
          const steps: RouteDirectionStep[] = rawSteps.map((s: any, idx: number) => ({
            instruction:
              (s.instructions || s.html_instructions || '').replace(/<[^>]*>?/gm, '').trim() ||
              `Continue on step ${idx + 1}`,
            roadName: s.name || s.road_name || 'Main Road',
            distanceMeters: Number(s.distance || s.distance?.value || 250),
            durationSeconds: Number(s.duration || s.duration?.value || 30),
            maneuver: mapManeuverType(s.maneuver?.type || s.maneuver, s.maneuver?.modifier),
            location: [
              Number(s.start_location?.lng ?? s.maneuver?.location?.[0] ?? originLng),
              Number(s.start_location?.lat ?? s.maneuver?.location?.[1] ?? originLat),
            ],
          }));

          if (coordinates.length > 1) {
            return NextResponse.json({
              success: true,
              provider: 'OLA_MAPS',
              olaMapsStatus,
              origin: [originLng, originLat],
              destination: [destLng, destLat],
              distanceMeters: Number(leg?.distance || route?.distance || 8400),
              durationSeconds: Number(leg?.duration || route?.duration || 1200),
              coordinates,
              steps,
            });
          }
        }
      }
    } catch {
      // Proceed to OSRM live road network fallback
    }

    // 2. OSRM Real Street Routing Network (returns true turn-by-turn road polyline & steps)
    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson&steps=true`;
      const osrmRes = await fetch(osrmUrl, { cache: 'no-store' });
      if (osrmRes.ok) {
        const osrmData = await osrmRes.json();
        const route = osrmData?.routes?.[0];
        if (route?.geometry?.coordinates?.length > 1) {
          const rawSteps = route.legs?.[0]?.steps || [];
          const steps: RouteDirectionStep[] = rawSteps.map((s: any, idx: number) => ({
            instruction: formatOsrmInstruction(s, idx === rawSteps.length - 1, destAddress.split(',')[0]),
            roadName: s.name?.trim() || (idx === 0 ? 'Pickup Lane' : 'City Arterial'),
            distanceMeters: Math.round(Number(s.distance || 0)),
            durationSeconds: Math.round(Number(s.duration || 0)),
            maneuver: mapManeuverType(s.maneuver?.type, s.maneuver?.modifier),
            location: [
              Number(s.maneuver?.location?.[0] ?? originLng),
              Number(s.maneuver?.location?.[1] ?? originLat),
            ],
          }));

          return NextResponse.json({
            success: true,
            provider: 'OSRM_LIVE',
            olaMapsStatus,
            origin: [originLng, originLat],
            destination: [destLng, destLat],
            distanceMeters: Math.round(Number(route.distance || 8400)),
            durationSeconds: Math.round(Number(route.duration || 1200)),
            coordinates: route.geometry.coordinates,
            steps,
          });
        }
      }
    } catch {
      // Fallback below
    }

    // 3. Offline Safe Multi-Waypoint Arterial Corridor Fallback
    const fallbackCoords: [number, number][] = [
      [originLng, originLat],
      [originLng - (originLng - destLng) * 0.22, originLat + (destLat - originLat) * 0.15],
      [originLng - (originLng - destLng) * 0.48, originLat + (destLat - originLat) * 0.45],
      [originLng - (originLng - destLng) * 0.76, originLat + (destLat - originLat) * 0.78],
      [destLng, destLat],
    ];

    const fallbackSteps: RouteDirectionStep[] = [
      {
        instruction: `Start from ${originAddress.split(',')[0] || 'Pickup Point'}`,
        roadName: 'Origin Road',
        distanceMeters: 600,
        durationSeconds: 90,
        maneuver: 'depart',
        location: fallbackCoords[0],
      },
      {
        instruction: 'Continue onto Lohia Path / Shaheed Path Expressway',
        roadName: 'Lohia Path',
        distanceMeters: 3400,
        durationSeconds: 420,
        maneuver: 'turn-right',
        location: fallbackCoords[1],
      },
      {
        instruction: 'Merge straight toward Central City Arterial',
        roadName: 'Mahatma Gandhi Marg',
        distanceMeters: 2800,
        durationSeconds: 360,
        maneuver: 'straight',
        location: fallbackCoords[2],
      },
      {
        instruction: `Turn left into ${destAddress.split(',')[0] || 'Destination Zone'}`,
        roadName: 'Destination Street',
        distanceMeters: 1600,
        durationSeconds: 210,
        maneuver: 'turn-left',
        location: fallbackCoords[3],
      },
      {
        instruction: `Arrive at drop location: ${destAddress.split(',')[0] || 'Customer Drop'}`,
        roadName: 'Destination',
        distanceMeters: 0,
        durationSeconds: 0,
        maneuver: 'destination',
        location: fallbackCoords[4],
      },
    ];

    return NextResponse.json({
      success: true,
      provider: 'FALLBACK',
      olaMapsStatus,
      origin: [originLng, originLat],
      destination: [destLng, destLat],
      distanceMeters: 8400,
      durationSeconds: 1080,
      coordinates: fallbackCoords,
      steps: fallbackSteps,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to compute route' },
      { status: 500 }
    );
  }
}
