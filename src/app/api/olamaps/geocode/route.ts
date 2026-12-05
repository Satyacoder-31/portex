import { NextResponse } from 'next/server';
import { forwardGeocode, reverseGeocode } from '@/lib/server/olaMaps/geocodingService';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const address = searchParams.get('address');
    const latStr = searchParams.get('lat');
    const lngStr = searchParams.get('lng');

    if (latStr !== null && lngStr !== null) {
      const lat = Number(latStr);
      const lng = Number(lngStr);
      const rev = await reverseGeocode(lat, lng);
      if (!rev.ok) {
        return NextResponse.json({ success: false, error: rev.error }, { status: 502 });
      }
      return NextResponse.json({ success: true, result: rev.result });
    }

    if (address) {
      const nearLat = searchParams.get('nearLat') ? Number(searchParams.get('nearLat')) : undefined;
      const nearLng = searchParams.get('nearLng') ? Number(searchParams.get('nearLng')) : undefined;
      const maxDeltaDeg = searchParams.get('maxDeltaDeg') ? Number(searchParams.get('maxDeltaDeg')) : undefined;

      const fwd = await forwardGeocode({ address, nearLat, nearLng, maxDeltaDeg });
      if (!fwd.ok) {
        return NextResponse.json({ success: false, error: fwd.error, results: [] }, { status: 502 });
      }
      return NextResponse.json({ success: true, results: fwd.results });
    }

    return NextResponse.json({ success: false, error: 'Provide either address or lat/lng' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Geocoding failed' }, { status: 500 });
  }
}
