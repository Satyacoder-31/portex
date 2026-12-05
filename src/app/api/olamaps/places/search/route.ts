import { NextResponse } from 'next/server';
import { textSearchPlaces } from '@/lib/server/olaMaps/placesService';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const input = searchParams.get('input') || searchParams.get('q') || '';
    const latStr = searchParams.get('lat');
    const lngStr = searchParams.get('lng');
    const radius = Number(searchParams.get('radius') || 20000);

    const lat = latStr ? Number(latStr) : undefined;
    const lng = lngStr ? Number(lngStr) : undefined;

    if (!input.trim()) {
      return NextResponse.json({ success: false, error: 'Query input is required', places: [] }, { status: 400 });
    }

    const result = await textSearchPlaces({ input, lat, lng, radius });
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error, places: [] }, { status: 502 });
    }

    return NextResponse.json({ success: true, count: result.places.length, places: result.places });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Text search failed', places: [] }, { status: 500 });
  }
}
