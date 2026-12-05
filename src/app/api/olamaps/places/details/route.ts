import { NextResponse } from 'next/server';
import { getPlaceDetails } from '@/lib/server/olaMaps/placesService';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const placeId = searchParams.get('place_id') || '';
    if (!placeId) {
      return NextResponse.json({ success: false, error: 'place_id is required' }, { status: 400 });
    }

    const result = await getPlaceDetails(placeId);
    if (!result.ok || !result.place) {
      return NextResponse.json({ success: false, error: result.error || 'Place not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, place: result.place });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to get place details' }, { status: 500 });
  }
}
