import { NextResponse } from 'next/server';
import { getOlaCredentials, getOlaUsageLogs } from '@/lib/server/olaMapsClient';

export const dynamic = 'force-dynamic';

export const OLA_MAP_STYLES = [
  {
    id: 'default-dark-standard',
    name: 'Street Dark',
    description: 'High-contrast dark vector streets & landmarks',
    styleUrl: 'https://api.olamaps.io/tiles/vector/v1/styles/default-dark-standard/style.json',
    is3DCapable: false,
  },
  {
    id: 'default-light-standard',
    name: 'Street Light',
    description: 'Clean Google Maps-style daytime street map',
    styleUrl: 'https://api.olamaps.io/tiles/vector/v1/styles/default-light-standard/style.json',
    is3DCapable: false,
  },
  {
    id: 'default-dark-standard-satellite',
    name: 'Satellite',
    description: 'Aerial satellite layer with road labels',
    styleUrl: 'https://api.olamaps.io/tiles/vector/v1/styles/default-dark-standard-satellite/style.json',
    is3DCapable: false,
  },
  {
    id: 'default-dark-full',
    name: '3D Buildings Dark',
    description: 'Full detail vector buildings & terrain pitch',
    styleUrl: 'https://api.olamaps.io/tiles/vector/v1/styles/default-dark-full/style.json',
    is3DCapable: true,
  },
  {
    id: 'default-light-full',
    name: '3D Buildings Light',
    description: 'Full detail daytime 3D building footprints',
    styleUrl: 'https://api.olamaps.io/tiles/vector/v1/styles/default-light-full/style.json',
    is3DCapable: true,
  },
  {
    id: 'bolt-dark',
    name: 'Bolt Night Navigation',
    description: 'Driver-optimized high-clarity night navigation layer',
    styleUrl: 'https://api.olamaps.io/tiles/vector/v1/styles/bolt-dark/style.json',
    is3DCapable: false,
  },
];

export async function GET() {
  const { apiKey, clientId, clientSecret } = getOlaCredentials();
  return NextResponse.json({
    success: true,
    // Only expose domain-scoped public tile API key; never expose client_secret
    tileApiKey: apiKey,
    oauthConfigured: Boolean(clientId && clientSecret),
    styles: OLA_MAP_STYLES,
    capabilities: {
      placesAutocomplete: true,
      nearbySearch: true,
      textSearch: true,
      placeDetails: true,
      geocoding: true,
      reverseGeocoding: true,
      directions: true,
      alternativeRoutes: true,
      trafficAdvisory: true,
      routeOptimizer: true,
      distanceMatrix: true,
      snapToRoad: true,
      nearestRoads: true,
      speedLimits: true,
      elevation: true,
      geofencingEngine: 'LOCAL_SERVER_GEOFENCE',
      streetView: false,
    },
    recentApiLogs: getOlaUsageLogs().slice(0, 15),
  });
}
