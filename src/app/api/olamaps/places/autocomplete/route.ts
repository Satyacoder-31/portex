import { NextResponse } from 'next/server';
import { autocompletePlaces } from '@/lib/server/olaMaps/placesService';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const input = searchParams.get('input') || '';
    const latStr = searchParams.get('lat');
    const lngStr = searchParams.get('lng');
    const radius = Number(searchParams.get('radius') || 25000);

    const lat = latStr ? Number(latStr) : undefined;
    const lng = lngStr ? Number(lngStr) : undefined;

    const result = await autocompletePlaces({ input, lat, lng, radius });
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error, predictions: [] }, { status: 502 });
    }
    return NextResponse.json({ success: true, predictions: result.predictions });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Autocomplete failed' }, { status: 500 });
  }
}
