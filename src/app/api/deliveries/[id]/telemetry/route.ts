import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { ExtendedDeliveryStage } from '@/lib/server/platformTypes';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';

export const dynamic = 'force-dynamic';

// Live driver GPS telemetry update during active delivery
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  await syncPlatformDbFromCloud();

  const { id } = await context.params;
  const nowIso = new Date().toISOString();

  try {
    const body = await request.json();
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const heading = Number(body.heading) || 0;
    const speedKmph = Math.max(0, Number(body.speedKmph) || 0);
    const accuracyM = body.accuracyM ? Number(body.accuracyM) : undefined;

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ success: false, error: 'Valid GPS coordinates required.' }, { status: 400 });
    }

    const res = mutatePlatformDb<{ ok: boolean; status: number; error?: string; customerId?: string }>(db => {
      const del = db.deliveries.find(d => d.id === id);
      if (!del) return { ok: false, status: 404, error: 'Delivery not found.' };
      if (auth.user.role !== 'ADMIN' && del.driverId !== auth.user.id) {
        return { ok: false, status: 403, error: 'Forbidden.' };
      }

      // Stop unnecessary tracking cleanly when completed or cancelled
      if (del.status === 'DELIVERED' || del.status === 'CANCELLED') {
        return { ok: false, status: 409, error: 'Tracking stopped: delivery is closed.' };
      }

      del.driverLat = lat;
      del.driverLng = lng;
      del.driverHeading = heading;
      del.driverSpeedKmph = speedKmph;
      del.updatedAt = nowIso;
      del.locationHistory.push({
        lat,
        lng,
        heading,
        speedKmph,
        accuracyM,
        recordedAt: nowIso,
      });
      if (del.locationHistory.length > 200) {
        del.locationHistory = del.locationHistory.slice(-200);
      }

      const drv = db.drivers.find(d => d.userId === (del.driverId || auth.user.id));
      if (drv) {
        drv.currentLat = lat;
        drv.currentLng = lng;
        drv.currentHeading = heading;
        drv.currentSpeedKmph = speedKmph;
        drv.updatedAt = nowIso;
      }

      return { ok: true, status: 200, customerId: del.customerId };
    });

    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: res.status });
    }

    publishRealtimeEvent({
      type: 'driver:location',
      entityId: id,
      targetUserId: res.customerId,
      payload: { deliveryId: id, lat, lng, heading, speedKmph, accuracyM, recordedAt: nowIso },
    });

    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true, recordedAt: nowIso });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

// Driver stage progression (arriving, arrived at pickup, in transit, reached destination)
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const nowIso = new Date().toISOString();

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const stage = body.stage as ExtendedDeliveryStage;

    const allowedDriverStages: ExtendedDeliveryStage[] = [
      'DRIVER_ARRIVING_PICKUP',
      'DRIVER_ARRIVED_PICKUP',
      'IN_TRANSIT',
      'REACHED_DESTINATION',
      'NEAR_DESTINATION',
      'OUT_FOR_DELIVERY',
    ];

    if (!allowedDriverStages.includes(stage)) {
      return NextResponse.json(
        {
          success: false,
          error: `Stage '${stage}' cannot be set directly here (use /otp for PICKUP or DELIVERY verification).`,
        },
        { status: 400 }
      );
    }

    const res = mutatePlatformDb<{ ok: boolean; status: number; error?: string; delivery?: any }>(db => {
      const del = db.deliveries.find(d => d.id === id);
      if (!del) return { ok: false, status: 404, error: 'Delivery not found.' };
      if (auth.user.role !== 'ADMIN' && del.driverId !== auth.user.id) {
        return { ok: false, status: 403, error: 'Not assigned to this delivery.' };
      }

      if (del.status === 'DELIVERED' || del.status === 'CANCELLED') {
        return {
          ok: false,
          status: 409,
          error: 'Trip is already closed and its status can no longer be changed.',
        };
      }

      if (
        ['IN_TRANSIT', 'NEAR_DESTINATION', 'REACHED_DESTINATION', 'OUT_FOR_DELIVERY'].includes(stage) &&
        !del.otps.pickup.verifiedAt
      ) {
        return {
          ok: false,
          status: 400,
          error: 'Verify Pickup OTP from sender before starting the journey or marking arrival at destination.',
        };
      }

      del.status = stage;
      del.updatedAt = nowIso;
      del.timeline.push({
        stage,
        timestamp: nowIso,
        label: body.note || stage.replace(/_/g, ' '),
        completed: true,
        lat: body.lat ? Number(body.lat) : del.driverLat,
        lng: body.lng ? Number(body.lng) : del.driverLng,
      });

      return { ok: true, status: 200, delivery: del };
    });

    if (!res.ok || !res.delivery) {
      return NextResponse.json({ success: false, error: res.error }, { status: res.status });
    }

    const sanitized = sanitizeDeliveryForViewer(res.delivery, auth.user);
    publishRealtimeEvent({
      type: 'delivery:update',
      entityId: id,
      targetUserId: res.delivery.customerId,
      payload: sanitized,
    });

    if (stage === 'DRIVER_ARRIVED_PICKUP' || stage === 'REACHED_DESTINATION' || stage === 'OUT_FOR_DELIVERY') {
      sendPlatformNotification({
        userId: res.delivery.customerId,
        title:
          stage === 'DRIVER_ARRIVED_PICKUP'
            ? `Driver Arrived at Pickup (#${res.delivery.trackingNumber})`
            : `Driver Reached Drop Destination (#${res.delivery.trackingNumber})`,
        message:
          stage === 'DRIVER_ARRIVED_PICKUP'
            ? 'Share your 4-digit Pickup OTP with the driver.'
            : 'Driver is at your drop address. Verify Delivery OTP after inspecting parcel.',
        type: 'DELIVERY',
        actionUrl: `/tracking/${id}`,
        channels: ['IN_APP', 'SMS', 'PUSH'],
      });
    }

    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true, delivery: sanitized });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
