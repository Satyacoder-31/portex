import { NextResponse } from 'next/server';
import { nearbyPlaces } from '@/lib/server/olaMaps/placesService';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const lat = Number(searchParams.get('lat'));
    const lng = Number(searchParams.get('lng'));
    const types = searchParams.get('types') || '';
    const radius = Number(searchParams.get('radius') || 5000);
    const limit = Math.min(Number(searchParams.get('limit') || 16), 25);

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return NextResponse.json({ success: false, error: 'Valid lat and lng are required', places: [] }, { status: 400 });
    }

    const result = await nearbyPlaces({ lat, lng, types, radius, limit });
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error, places: [] }, { status: 502 });
    }

    return NextResponse.json({
      success: true,
      count: result.places.length,
      places: result.places,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Nearby search failed', places: [] }, { status: 500 });
  }
}
