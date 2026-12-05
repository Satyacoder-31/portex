import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const OLA_MAPS_API_KEY = process.env.OLA_MAPS_API_KEY || 'YGcLkBJNujR6EeuCt3GVT4TfvAJi1DlB8Upv6xdM';
const OLA_MAPS_CLIENT_ID = process.env.OLA_MAPS_CLIENT_ID || '4a50c812-1b1c-4446-9274-4b58f1dd94fa';
const OLA_MAPS_CLIENT_SECRET = process.env.OLA_MAPS_CLIENT_SECRET || '44d942f054b146cfabce516489220a65';
const OLA_TOKEN_URL = 'https://account.olamaps.io/realms/olamaps/protocol/openid-connect/token';

export interface RouteDirectionStep {
  instruction: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuver: 'depart' | 'straight' | 'turn-right' | 'turn-left' | 'slight-right' | 'slight-left' | 'uturn' | 'roundabout' | 'destination';
  location: [number, number]; // [lng, lat]
}

// Simple in-memory OAuth token cache for serverless reuse
let cachedToken: { value: string; expiresAt: number } | null = null;

async function getOlaBearerToken(): Promise<string | null> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 15000) {
    return cachedToken.value;
  }
  if (!OLA_MAPS_CLIENT_ID || !OLA_MAPS_CLIENT_SECRET) return null;

  try {
    const form = new URLSearchParams();
    form.set('grant_type', 'client_credentials');
    form.set('scope', 'openid');
    form.set('client_id', OLA_MAPS_CLIENT_ID);
    form.set('client_secret', OLA_MAPS_CLIENT_SECRET);

    const res = await fetch(OLA_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.access_token) {
      const expiresInMs = (Number(json.expires_in) || 300) * 1000;
      cachedToken = {
        value: json.access_token,
        expiresAt: Date.now() + expiresInMs,
      };
      return json.access_token;
    }
  } catch {
    // ignore token exchange error
  }
  return null;
}

/**
 * Decodes Google/Ola encoded polyline5 strings into [lng, lat] GeoJSON coordinates.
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

function extractRoadName(instruction: string, fallback = 'Main Arterial Road'): string {
  const match = instruction.match(/\b(?:onto|on|along|toward|towards)\s+(.+)$/i);
  if (match && match[1]) return match[1].trim();
  return fallback;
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

const LUCKNOW_LOCALITIES: Array<{ keywords: string[]; coords: [number, number] }> = [
  { keywords: ['gomti nagar', 'royal palms', 'vibhuti khand', 'patrakarpuram'], coords: [81.0065, 26.8505] },
  { keywords: ['hazratganj', 'shop 14', 'mg marg', 'lalbagh'], coords: [80.9462, 26.8467] },
  { keywords: ['aliganj crossing', 'kapoorthala', 'purania'], coords: [80.9395, 26.8775] },
  { keywords: ['e-3/776', 'sector-i aliganj', 'aliganj'], coords: [80.9484, 26.8964] },
  { keywords: ['indira nagar', 'munshipulia', 'polytechnic'], coords: [80.9920, 26.8820] },
  { keywords: ['transport nagar', 'kanpur road', 'amausi'], coords: [80.8920, 26.7745] },
  { keywords: ['charbagh', 'station road'], coords: [80.9196, 26.8316] },
  { keywords: ['aminabad', 'chowk'], coords: [80.9278, 26.8458] },
  { keywords: ['mahanagar', 'nishatganj'], coords: [80.9585, 26.8732] },
  { keywords: ['vikas nagar', 'jankipuram'], coords: [80.9565, 26.9062] },
  { keywords: ['rajajipuram', 'alamnagar'], coords: [80.8810, 26.8425] },
];

function resolveKnownLocality(address: string): [number, number] | null {
  const lower = (address || '').toLowerCase();
  for (const item of LUCKNOW_LOCALITIES) {
    if (item.keywords.some(kw => lower.includes(kw))) {
      return item.coords;
    }
  }
  return null;
}

function isWithinLocalRadius(lng: number, lat: number, anchorLng: number, anchorLat: number, maxDeg = 0.35): boolean {
  return Math.abs(lng - anchorLng) <= maxDeg && Math.abs(lat - anchorLat) <= maxDeg;
}

async function geocodeAddress(
  address: string,
  bearerToken: string | null,
  anchorLng = 80.9462,
  anchorLat = 26.8467
): Promise<[number, number] | null> {
  if (!address || address.trim().length < 4) return null;

  const known = resolveKnownLocality(address);
  if (known) return known;

  const isLucknow = address.toLowerCase().includes('lucknow');
  const query = isLucknow ? address : `${address}, Lucknow, Uttar Pradesh`;

  try {
    const headers: Record<string, string> = { 'X-Request-Id': crypto.randomUUID() };
    let olaGeoUrl = `https://api.olamaps.io/places/v1/geocode?address=${encodeURIComponent(query)}`;
    if (bearerToken) {
      headers['Authorization'] = `Bearer ${bearerToken}`;
    } else {
      olaGeoUrl += `&api_key=${OLA_MAPS_API_KEY}`;
    }
    const olaRes = await fetch(olaGeoUrl, { headers, cache: 'no-store' });
    if (olaRes.ok) {
      const data = await olaRes.json();
      const results = Array.isArray(data?.geocodingResults) ? data.geocodingResults : [];
      for (const r of results) {
        const loc = r?.geometry?.location;
        if (loc?.lat && loc?.lng && isWithinLocalRadius(Number(loc.lng), Number(loc.lat), anchorLng, anchorLat)) {
          return [Number(loc.lng), Number(loc.lat)];
        }
      }
    }
  } catch {
    // fallback below
  }

  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(query)}`;
    const nomRes = await fetch(nomUrl, {
      headers: { 'User-Agent': 'PortexLogisticsApp/1.0' },
      cache: 'no-store',
    });
    if (nomRes.ok) {
      const results = await nomRes.json();
      if (Array.isArray(results)) {
        for (const r of results) {
          if (r?.lat && r?.lon && isWithinLocalRadius(Number(r.lon), Number(r.lat), anchorLng, anchorLat)) {
            return [Number(r.lon), Number(r.lat)];
          }
        }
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

    // Acquire OAuth 2.0 Bearer Token for Ola Maps
    const bearerToken = await getOlaBearerToken();

    // Always prefer verified locality match for Lucknow addresses if provided coords are missing or out-of-bounds
    const knownOrigin = resolveKnownLocality(originAddress);
    const knownDest = resolveKnownLocality(destAddress);

    if ((!originLat || !originLng || Number.isNaN(originLat)) && originAddress) {
      const geo = await geocodeAddress(originAddress, bearerToken);
      if (geo) [originLng, originLat] = geo;
    }
    if ((!destLat || !destLng || Number.isNaN(destLat)) && destAddress) {
      const geo = await geocodeAddress(destAddress, bearerToken);
      if (geo) [destLng, destLat] = geo;
    }

    // Default Lucknow coordinates (Hazratganj -> Aliganj) if still missing
    if (!originLat || !originLng || Number.isNaN(originLat)) {
      originLat = knownOrigin ? knownOrigin[1] : 26.8467;
      originLng = knownOrigin ? knownOrigin[0] : 80.9462;
    }
    if (!destLat || !destLng || Number.isNaN(destLat)) {
      destLat = knownDest ? knownDest[1] : 26.8964;
      destLng = knownDest ? knownDest[0] : 80.9484;
    }

    // If pickup and drop share identical/near-identical coordinates (e.g. legacy mock coords),
    // resolve local neighborhood coordinates within Lucknow
    const isTooClose = Math.abs(originLat - destLat) < 0.002 && Math.abs(originLng - destLng) < 0.002;
    if (isTooClose) {
      if (knownOrigin) {
        [originLng, originLat] = knownOrigin;
      } else if (originAddress) {
        const gOrig = await geocodeAddress(originAddress, bearerToken, originLng, originLat);
        if (gOrig) [originLng, originLat] = gOrig;
      }

      if (knownDest) {
        [destLng, destLat] = knownDest;
      } else if (destAddress) {
        const gDest = await geocodeAddress(destAddress, bearerToken, destLng, destLat);
        if (gDest) [destLng, destLat] = gDest;
      }

      // If still overlapping after locality resolution, shift origin to Hazratganj Hub
      if (Math.abs(originLat - destLat) < 0.002 && Math.abs(originLng - destLng) < 0.002) {
        originLat = destLat > 26.86 ? 26.8467 : 26.8964;
        originLng = destLng < 80.97 ? 80.9462 : 81.0065;
      }
    }

    // Sanity check: if both addresses say Lucknow, guarantee coordinates are not 600km out of city
    const bothLucknow =
      originAddress.toLowerCase().includes('lucknow') && destAddress.toLowerCase().includes('lucknow');
    if (bothLucknow) {
      if (!isWithinLocalRadius(originLng, originLat, 80.9462, 26.8467, 0.45)) {
        [originLng, originLat] = knownOrigin || [80.9462, 26.8467];
      }
      if (!isWithinLocalRadius(destLng, destLat, 80.9462, 26.8467, 0.45)) {
        [destLng, destLat] = knownDest || [80.9484, 26.8964];
      }
    }

    // 1. Call Ola Maps Routing & Directions API (OAuth Bearer preferred, API Key fallback)
    let olaMapsStatus = 0;
    const authModes: Array<{ useBearer: boolean }> = bearerToken
      ? [{ useBearer: true }, { useBearer: false }]
      : [{ useBearer: false }];

    for (const mode of authModes) {
      try {
        const headers: Record<string, string> = { 'X-Request-Id': crypto.randomUUID() };
        let olaUrl = `https://api.olamaps.io/routing/v1/directions?origin=${originLat},${originLng}&destination=${destLat},${destLng}&steps=true&overview=full`;

        if (mode.useBearer && bearerToken) {
          headers['Authorization'] = `Bearer ${bearerToken}`;
        } else {
          olaUrl += `&api_key=${OLA_MAPS_API_KEY}`;
          headers['Referer'] = 'https://portex-theta.vercel.app/';
          headers['Origin'] = 'https://portex-theta.vercel.app';
        }

        const olaRes = await fetch(olaUrl, {
          method: 'POST',
          headers,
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
            const steps: RouteDirectionStep[] = rawSteps.map((s: any, idx: number) => {
              const cleanInstruction =
                (s.instructions || s.html_instructions || '').replace(/<[^>]*>?/gm, '').trim() ||
                `Continue on step ${idx + 1}`;
              return {
                instruction: cleanInstruction,
                roadName: s.name || s.road_name || extractRoadName(cleanInstruction, idx === rawSteps.length - 1 ? 'Drop Destination' : 'City Corridor'),
                distanceMeters: Number(s.distance ?? s.distance?.value ?? 0),
                durationSeconds: Number(s.duration ?? s.duration?.value ?? 0),
                maneuver: mapManeuverType(s.maneuver?.type || s.maneuver, s.maneuver?.modifier),
                location: [
                  Number(s.start_location?.lng ?? s.maneuver?.location?.[0] ?? originLng),
                  Number(s.start_location?.lat ?? s.maneuver?.location?.[1] ?? originLat),
                ],
              };
            });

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
        // try next auth mode or OSRM fallback
      }
    }

    // 2. OSRM Real Street Routing Network (fallback if Ola fails)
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
      // Offline fallback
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
