import { NextResponse } from 'next/server';
import {
  getMapsUserStore,
  updateMapsUserStore,
  SavedMapPlace,
  MapGeofence,
  MapRouteHistoryItem,
} from '@/lib/server/dataStore';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId') || 'default-user';
  const store = getMapsUserStore();

  return NextResponse.json({
    success: true,
    savedPlaces: store.savedPlaces.filter(p => p.userId === userId),
    geofences: store.geofences.filter(g => g.userId === userId),
    routeHistory: store.routeHistory.filter(r => r.userId === userId).slice(0, 20),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const userId = body.userId || 'default-user';
    const type = body.type;

    if (type === 'savedPlace') {
      const place: SavedMapPlace = {
        id: body.id || `sp-${Date.now()}`,
        userId,
        label: body.label || 'Favourite',
        name: body.name,
        address: body.address || '',
        lat: Number(body.lat),
        lng: Number(body.lng),
        category: body.category,
        placeId: body.placeId,
        createdAt: body.createdAt || new Date().toISOString(),
      };
      const updated = updateMapsUserStore(cur => {
        const exists = cur.savedPlaces.some(p => p.id === place.id);
        return {
          ...cur,
          savedPlaces: exists
            ? cur.savedPlaces.map(p => (p.id === place.id ? place : p))
            : [place, ...cur.savedPlaces],
        };
      });
      return NextResponse.json({
        success: true,
        savedPlaces: updated.savedPlaces.filter(p => p.userId === userId),
      });
    }

    if (type === 'geofence') {
      const fence: MapGeofence = {
        id: body.id || `gf-${Date.now()}`,
        userId,
        name: body.name || 'Delivery Zone',
        zoneType: body.zoneType || 'DELIVERY_ZONE',
        centerLat: Number(body.centerLat),
        centerLng: Number(body.centerLng),
        radiusMeters: Math.max(100, Number(body.radiusMeters || 1500)),
        active: body.active !== false,
        createdAt: body.createdAt || new Date().toISOString(),
      };
      const updated = updateMapsUserStore(cur => {
        const exists = cur.geofences.some(g => g.id === fence.id);
        return {
          ...cur,
          geofences: exists
            ? cur.geofences.map(g => (g.id === fence.id ? fence : g))
            : [fence, ...cur.geofences],
        };
      });
      return NextResponse.json({
        success: true,
        geofences: updated.geofences.filter(g => g.userId === userId),
      });
    }

    if (type === 'routeHistory') {
      const item: MapRouteHistoryItem = {
        id: `rh-${Date.now()}`,
        userId,
        originName: body.originName || 'Origin',
        destinationName: body.destinationName || 'Destination',
        origin: body.origin,
        destination: body.destination,
        distanceMeters: Number(body.distanceMeters || 0),
        durationSeconds: Number(body.durationSeconds || 0),
        mode: body.mode || 'driving',
        createdAt: new Date().toISOString(),
      };
      const updated = updateMapsUserStore(cur => ({
        ...cur,
        routeHistory: [item, ...cur.routeHistory].slice(0, 50),
      }));
      return NextResponse.json({
        success: true,
        routeHistory: updated.routeHistory.filter(r => r.userId === userId).slice(0, 20),
      });
    }

    return NextResponse.json({ success: false, error: 'Unsupported type' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Save failed' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId') || 'default-user';
    const type = searchParams.get('type');
    const id = searchParams.get('id');

    if (!id || !type) {
      return NextResponse.json({ success: false, error: 'type and id required' }, { status: 400 });
    }

    const updated = updateMapsUserStore(cur => {
      if (type === 'savedPlace') {
        return { ...cur, savedPlaces: cur.savedPlaces.filter(p => !(p.id === id && p.userId === userId)) };
      }
      if (type === 'geofence') {
        return { ...cur, geofences: cur.geofences.filter(g => !(g.id === id && g.userId === userId)) };
      }
      if (type === 'routeHistory') {
        return { ...cur, routeHistory: cur.routeHistory.filter(r => !(r.id === id && r.userId === userId)) };
      }
      return cur;
    });

    return NextResponse.json({
      success: true,
      savedPlaces: updated.savedPlaces.filter(p => p.userId === userId),
      geofences: updated.geofences.filter(g => g.userId === userId),
      routeHistory: updated.routeHistory.filter(r => r.userId === userId).slice(0, 20),
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Delete failed' }, { status: 500 });
  }
}
