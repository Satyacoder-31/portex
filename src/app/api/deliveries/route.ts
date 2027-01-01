import { NextResponse } from 'next/server';
import { getAuthContext, requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { normalizePaymentMethod } from '@/lib/utils/payment';
import { createUnifiedDeliveryBooking } from '@/lib/server/deliveryService';
import { findEligibleVehicleForDriver } from '@/lib/server/dispatchEngine';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { PlatformDeliveryRecord } from '@/lib/server/platformTypes';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';
import { checkRateLimit } from '@/lib/server/rateLimit';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const db = await syncPlatformDbFromCloud();
  const auth = await getAuthContext(request);
  const viewer = auth?.user || null;

  let list = db.deliveries;
  if (viewer && viewer.role === 'DRIVER') {
    const drv = db.drivers.find(d => d.userId === viewer.id);
    list = db.deliveries.filter(
      d =>
        d.driverId === viewer.id ||
        d.customerId === viewer.id ||
        (drv &&
          drv.kycStatus === 'APPROVED' &&
          ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'].includes(d.status) &&
          Boolean(findEligibleVehicleForDriver(drv, d)))
    );
  } else if (viewer && viewer.role !== 'ADMIN') {
    list = db.deliveries.filter(d => d.customerId === viewer.id);
  } else if (!viewer) {
    // Public fallback lists only sample status/id summary without OTPs
    list = db.deliveries.slice(0, 10);
  }

  return NextResponse.json({
    success: true,
    total: list.length,
    deliveries: list.map(d => sanitizeDeliveryForViewer(d, viewer)),
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`delivery:create:${auth.user.id}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: `Rate limit exceeded. Retry in ${rl.resetAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const pickup = body.pickup || {};
    const drop = body.drop || {};
    const vehicleType = (body.vehicleType || undefined) as DeliveryVehicleType | undefined;
    const weightKg = Math.max(0.5, Number(body.packageWeightKg || body.weightKg) || 10);

    const rawPaymentMethod = body.paymentMethod ? String(body.paymentMethod) : 'ONLINE_PAYMENT';
    const paymentMethod = normalizePaymentMethod(rawPaymentMethod);
    if (!paymentMethod) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid payment method. Choose either Cash on Delivery (COD) or Online Payment.',
        },
        { status: 400 }
      );
    }

    const unified = await createUnifiedDeliveryBooking({
      customer: auth.user,
      pickup: {
        address: String(pickup.address || ''),
        city: pickup.city || 'Lucknow',
        contactName: pickup.contactName,
        contactPhone: pickup.contactPhone,
        lat: Number(pickup.lat) || 26.8505,
        lng: Number(pickup.lng) || 81.0065,
      },
      drop: {
        address: String(drop.address || ''),
        city: drop.city || 'Lucknow',
        contactName: drop.contactName,
        contactPhone: drop.contactPhone,
        lat: Number(drop.lat) || 26.8854,
        lng: Number(drop.lng) || 80.9452,
      },
      waypoints: Array.isArray(body.waypoints) ? body.waypoints : [],
      vehicleType,
      weightKg,
      dimensions: body.dimensions,
      items: Array.isArray(body.items) ? body.items : undefined,
      packageType: body.packageType,
      packageCategory: body.packageCategory,
      packageQuantity: Number(body.packageQuantity) || 1,
      isFragile: Boolean(body.isFragile),
      parcelPhotos: Array.isArray(body.parcelPhotos) ? body.parcelPhotos : [],
      specialInstructions: body.specialInstructions ? String(body.specialInstructions) : undefined,
      needLoadingHelper: Boolean(body.needLoadingHelper),
      scheduledFor: body.scheduledFor ? String(body.scheduledFor) : undefined,
      promoCode: body.promoCode ? String(body.promoCode) : undefined,
      paymentMethod,
    });

    if (!unified.ok || !unified.delivery) {
      return NextResponse.json({ success: false, error: unified.error }, { status: unified.status });
    }

    await flushPlatformDbToCloud();

    return NextResponse.json(
      {
        success: true,
        booking: sanitizeDeliveryForViewer(unified.delivery, auth.user),
        paymentOrder: unified.paymentOrder,
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const { id, action, vehicleType, rating, feedback, reason, driverId } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Delivery ID is required.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    const updated = mutatePlatformDb<{ ok: boolean; error?: string; status?: number; delivery?: PlatformDeliveryRecord }>(db => {
      const del = db.deliveries.find(d => d.id === id || d.trackingNumber === id);
      if (!del) return { ok: false, status: 404, error: 'Booking not found.' };

      const isAdmin = auth.user.role === 'ADMIN';
      const isCustomer = del.customerId === auth.user.id;
      const isDriver = del.driverId === auth.user.id;

      if (!isAdmin && !isCustomer && !isDriver) {
        return { ok: false, status: 403, error: 'Forbidden for this booking.' };
      }

      if (action === 'cancel') {
        if (!isCustomer && !isAdmin) {
          return { ok: false, status: 403, error: 'Only customer or admin can cancel.' };
        }
        if (['ITEM_PICKED_UP', 'IN_TRANSIT', 'REACHED_DESTINATION', 'NEAR_DESTINATION', 'OUT_FOR_DELIVERY', 'DELIVERY_OTP_VERIFIED', 'DELIVERED'].includes(del.status) && !isAdmin) {
          return {
            ok: false,
            status: 400,
            error: 'Cannot cancel after item is picked up. Raise a dispute instead.',
          };
        }
        if (del.status === 'CANCELLED') {
          return { ok: true, delivery: del };
        }
        const elapsedMins = (Date.now() - new Date(del.createdAt).getTime()) / 60000;
        const driverAssignedAlready = ['DRIVER_ASSIGNED', 'DRIVER_ARRIVING_PICKUP', 'DRIVER_ARRIVED_PICKUP'].includes(del.status);
        const cancelFee =
          !isAdmin && driverAssignedAlready && elapsedMins > (db.settings.freeCancelWindowMinutes || 5)
            ? db.settings.cancellationFeeAmount || 50
            : 0;

        del.status = 'CANCELLED';
        del.cancellationFee = cancelFee;
        del.cancellationReason = reason ? String(reason) : undefined;
        del.cancelledByRole = auth.user.role;
        del.updatedAt = nowIso;
        if (cancelFee > 0) {
          const customer = db.users.find(u => u.id === del.customerId);
          if (customer) {
            customer.walletBalance = Math.max(0, Math.round((customer.walletBalance - cancelFee) * 100) / 100);
          }
        }
        del.timeline.push({
          stage: 'CANCELLED',
          timestamp: nowIso,
          label: `Booking Cancelled${cancelFee > 0 ? ` (Fee ₹${cancelFee})` : ''}${reason ? `: ${reason}` : ''}`,
          completed: true,
        });
        for (const o of db.dispatchOffers) {
          if (o.deliveryId === id && o.status === 'OFFERED') o.status = 'EXPIRED';
        }
        return { ok: true, delivery: del };
      }

      if (action === 'rate' && isCustomer) {
        del.customerRating = Math.min(5, Math.max(1, Number(rating) || 5));
        del.customerFeedback = feedback ? String(feedback) : undefined;
        if (del.driverId) {
          const drv = db.drivers.find(d => d.userId === del.driverId);
          if (drv) {
            drv.rating = Math.round(((drv.rating * Math.max(1, drv.totalTrips) + del.customerRating) / (Math.max(1, drv.totalTrips) + 1)) * 100) / 100;
          }
        }
        return { ok: true, delivery: del };
      }

      if (isAdmin) {
        if (vehicleType) del.vehicleType = vehicleType;
        if (driverId) {
          const drv = db.drivers.find(d => d.userId === driverId || d.id === driverId);
          if (drv) {
            del.driverId = drv.userId;
            del.driverName = drv.fullName;
            del.driverPhone = drv.phone;
            del.driverVehicleNo = drv.vehicleRegNumber;
            del.status = 'DRIVER_ASSIGNED';
            del.timeline.push({
              stage: 'DRIVER_ASSIGNED',
              timestamp: nowIso,
              label: `Manually Assigned by Admin (${drv.fullName})`,
              completed: true,
            });
          }
        }
        if (body.status) {
          del.status = body.status;
        }
        del.updatedAt = nowIso;
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: 'ADMIN_UPDATE_DELIVERY',
          module: 'LOGISTICS',
          details: `Updated delivery ${del.trackingNumber} (${JSON.stringify({ vehicleType, driverId, status: body.status })})`,
          createdAt: nowIso,
        });
        return { ok: true, delivery: del };
      }

      return { ok: false, status: 400, error: 'Unsupported booking update.' };
    });

    if (!updated.ok || !updated.delivery) {
      return NextResponse.json({ success: false, error: updated.error }, { status: updated.status || 400 });
    }

    await flushPlatformDbToCloud();

    publishRealtimeEvent({
      type: 'delivery:update',
      entityId: updated.delivery.id,
      targetUserId: updated.delivery.customerId,
      payload: sanitizeDeliveryForViewer(updated.delivery, auth.user),
    });

    return NextResponse.json({
      success: true,
      delivery: sanitizeDeliveryForViewer(updated.delivery, auth.user),
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
