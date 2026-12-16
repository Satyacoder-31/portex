import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/server/authService';
import { syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import { calculateDynamicFareQuote } from '@/lib/server/pricingEngine';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const pickup = body.pickup || {
      lat: Number(body.originLat) || 26.8505,
      lng: Number(body.originLng) || 81.0065,
      city: body.originCity || 'Lucknow',
    };
    const drop = body.drop || {
      lat: Number(body.destLat) || 26.8854,
      lng: Number(body.destLng) || 80.9452,
      city: body.destCity || 'Lucknow',
    };

    if (
      !Number.isFinite(Number(pickup.lat)) ||
      !Number.isFinite(Number(pickup.lng)) ||
      !Number.isFinite(Number(drop.lat)) ||
      !Number.isFinite(Number(drop.lng))
    ) {
      return NextResponse.json(
        { success: false, error: 'Valid pickup and destination coordinates are required.' },
        { status: 400 }
      );
    }

    await syncPlatformDbFromCloud();
    const auth = await getAuthContext(request);
    const quote = await calculateDynamicFareQuote({
      pickup: { lat: Number(pickup.lat), lng: Number(pickup.lng), city: pickup.city },
      drop: { lat: Number(drop.lat), lng: Number(drop.lng), city: drop.city },
      waypoints: Array.isArray(body.waypoints) ? body.waypoints : [],
      vehicleType: body.vehicleType as DeliveryVehicleType | undefined,
      weightKg: Math.max(0.5, Number(body.weightKg) || 10),
      dimensions: body.dimensions,
      items: Array.isArray(body.items) ? body.items : undefined,
      packageQuantity: Number(body.packageQuantity) || 1,
      needLoadingHelper: Boolean(body.needLoadingHelper),
      waitingMinutes: Number(body.waitingMinutes) || 0,
      promoCode: body.promoCode ? String(body.promoCode) : undefined,
      userId: auth?.user.id,
    });

    return NextResponse.json({
      success: true,
      ...quote,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Quote failed' }, { status: 400 });
  }
}
