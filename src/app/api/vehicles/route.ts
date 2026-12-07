import { NextResponse } from 'next/server';
import { getAuthContext, requireUser } from '@/lib/server/authService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const includeInactive = searchParams.get('includeInactive') === 'true';
  await syncPlatformDbFromCloud();
  const db = readPlatformDb();
  const auth = await getAuthContext(request);
  const isAdmin = auth?.user.role === 'ADMIN';

  const vehicles =
    includeInactive && isAdmin
      ? db.vehicleCategories
      : db.vehicleCategories.filter(v => v.isAvailable);

  return NextResponse.json({
    success: true,
    vehicles,
    serviceAreas: db.serviceAreas.filter(a => a.isActive || isAdmin),
    coupons: db.coupons.filter(c => c.isActive || isAdmin),
  });
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request, ['ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const type = body.type as DeliveryVehicleType;
    if (!type) {
      return NextResponse.json({ success: false, error: 'Vehicle type is required.' }, { status: 400 });
    }

    const updated = mutatePlatformDb(db => {
      const cat = db.vehicleCategories.find(v => v.type === type);
      if (!cat) return null;

      if (typeof body.name === 'string') cat.name = body.name;
      if (typeof body.subtitle === 'string') cat.subtitle = body.subtitle;
      if (typeof body.maxPayloadKg === 'number') cat.maxPayloadKg = Math.max(1, body.maxPayloadKg);
      if (typeof body.maxLengthCm === 'number') cat.maxLengthCm = Math.max(10, Math.round(body.maxLengthCm));
      if (typeof body.maxWidthCm === 'number') cat.maxWidthCm = Math.max(10, Math.round(body.maxWidthCm));
      if (typeof body.maxHeightCm === 'number') cat.maxHeightCm = Math.max(10, Math.round(body.maxHeightCm));
      if (typeof body.dimensionsLabel === 'string' && body.dimensionsLabel.trim()) {
        cat.dimensionsLabel = body.dimensionsLabel.trim();
      }
      if (Array.isArray(body.suitableGoods)) {
        cat.suitableGoods = body.suitableGoods.map((g: unknown) => String(g).trim()).filter(Boolean);
      }
      if (typeof body.baseFare === 'number') cat.baseFare = Math.max(0, body.baseFare);
      if (typeof body.perKmRate === 'number') cat.perKmRate = Math.max(0, body.perKmRate);
      if (typeof body.minimumFare === 'number') cat.minimumFare = Math.max(0, body.minimumFare);
      if (typeof body.waitingChargePerMin === 'number')
        cat.waitingChargePerMin = Math.max(0, body.waitingChargePerMin);
      if (typeof body.loadingCharge === 'number') cat.loadingCharge = Math.max(0, body.loadingCharge);
      if (typeof body.extraWeightChargePerKg === 'number')
        cat.extraWeightChargePerKg = Math.max(0, body.extraWeightChargePerKg);
      if (typeof body.isAvailable === 'boolean') cat.isAvailable = body.isAvailable;

      db.adminLogs.unshift({
        id: `alog_${Date.now()}`,
        adminId: auth.user.id,
        adminName: auth.user.fullName,
        action: 'UPDATE_VEHICLE_PRICING',
        module: 'FLEET',
        details: `Updated pricing/capacity config for ${type} (Base ₹${cat.baseFare}, ₹${cat.perKmRate}/km, Max ${cat.maxPayloadKg}kg)`,
        createdAt: new Date().toISOString(),
      });

      return cat;
    });

    if (!updated) {
      return NextResponse.json({ success: false, error: 'Vehicle category not found.' }, { status: 404 });
    }

    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true, vehicle: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
