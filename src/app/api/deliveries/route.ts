import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { normalizePaymentMethod } from '@/lib/utils/payment';
import { createUnifiedDeliveryBooking } from '@/lib/server/deliveryService';
import { dispatchDeliveryToDrivers, findEligibleVehicleForDriver } from '@/lib/server/dispatchEngine';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { PlatformDeliveryRecord } from '@/lib/server/platformTypes';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { CLAIMABLE_DELIVERY_STATUSES, isTerminalDeliveryStatus } from '@/lib/utils/deliveryStatus';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const viewer = auth.user;

  let list = db.deliveries;
  if (viewer.role === 'DRIVER') {
    const drv = db.drivers.find(d => d.userId === viewer.id);
    const nowMs = Date.now();
    const canSeeOpenJobs = Boolean(drv && drv.kycStatus === 'APPROVED' && drv.isOnline && drv.isOnDuty);
    const excludedDeliveryIds = new Set(
      db.dispatchOffers
        .filter(
          o =>
            o.driverId === viewer.id &&
            (o.status === 'REJECTED' ||
              o.status === 'EXPIRED' ||
              (o.status === 'OFFERED' && new Date(o.expiresAt).getTime() <= nowMs))
        )
        .map(o => o.deliveryId)
    );
    list = db.deliveries.filter(
      d =>
        d.driverId === viewer.id ||
        d.customerId === viewer.id ||
        (canSeeOpenJobs &&
          !d.driverId &&
          !excludedDeliveryIds.has(d.id) &&
          CLAIMABLE_DELIVERY_STATUSES.has(d.status) &&
          Boolean(findEligibleVehicleForDriver(drv!, d)))
    );
  } else if (viewer.role !== 'ADMIN') {
    list = db.deliveries.filter(d => d.customerId === viewer.id);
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

    const updated = mutatePlatformDb<{
      ok: boolean;
      error?: string;
      status?: number;
      delivery?: PlatformDeliveryRecord;
      driverCancelled?: boolean;
      releasedReason?: string;
    }>(db => {
      const del = db.deliveries.find(d => d.id === id || d.trackingNumber === id);
      if (!del) return { ok: false, status: 404, error: 'Booking not found.' };

      const isAdmin = auth.user.role === 'ADMIN';
      const isCustomer = del.customerId === auth.user.id;
      const isDriver = del.driverId === auth.user.id;

      if (!isAdmin && !isCustomer && !isDriver) {
        return { ok: false, status: 403, error: 'Forbidden for this booking.' };
      }

      if (action === 'cancel') {
        if (del.status === 'DELIVERED') {
          return {
            ok: false,
            status: 409,
            error: 'Completed deliveries cannot be cancelled.',
          };
        }
        if (del.status === 'CANCELLED') {
          return { ok: false, status: 409, error: 'Delivery is already cancelled.' };
        }

        const nonCancellableStages = [
          'PICKUP_OTP_VERIFIED',
          'ITEM_PICKED_UP',
          'IN_TRANSIT',
          'REACHED_DESTINATION',
          'NEAR_DESTINATION',
          'OUT_FOR_DELIVERY',
          'DELIVERY_OTP_VERIFIED',
          'DELIVERED',
        ];

        // Assigned driver cancellation: requires reason, releases driver & returns ride to matching
        if (isDriver && !isAdmin && !isCustomer) {
          const cleanReason = String(reason || '').trim();
          if (!cleanReason) {
            return {
              ok: false,
              status: 400,
              error: 'A cancellation reason is required to cancel an assigned ride.',
            };
          }
          if (nonCancellableStages.includes(del.status)) {
            return {
              ok: false,
              status: 400,
              error: 'Cannot cancel after pickup OTP verification. Report an SOS / issue instead.',
            };
          }

          const cancellingDriverId = del.driverId;
          const cancellingDriverName = del.driverName || auth.user.fullName;

          // Record REJECTED offer so cancelling driver is not re-offered the same booking
          const existingOffer = db.dispatchOffers.find(
            o => o.deliveryId === del.id && o.driverId === cancellingDriverId && o.status === 'ACCEPTED'
          );
          if (existingOffer) {
            existingOffer.status = 'REJECTED';
            existingOffer.respondedAt = nowIso;
          } else if (cancellingDriverId) {
            db.dispatchOffers.unshift({
              id: `off_dcan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              deliveryId: del.id,
              driverId: cancellingDriverId,
              driverName: cancellingDriverName,
              status: 'REJECTED',
              distanceKm: 0,
              offeredFare: del.pricing.driverEarning,
              expiresAt: nowIso,
              respondedAt: nowIso,
              createdAt: nowIso,
            });
          }

          del.driverId = undefined;
          del.driverName = undefined;
          del.driverPhone = undefined;
          del.driverAvatar = undefined;
          del.driverVehicleId = undefined;
          del.driverVehicleModel = undefined;
          del.driverVehicleNo = undefined;
          del.driverRating = undefined;
          del.driverLat = undefined;
          del.driverLng = undefined;
          del.driverHeading = undefined;
          del.driverSpeedKmph = undefined;
          del.cancellationReason = cleanReason;
          del.cancelledByRole = 'DRIVER';
          del.status = 'SEARCHING_FOR_DRIVER';
          del.updatedAt = nowIso;
          del.timeline.push({
            stage: 'SEARCHING_FOR_DRIVER',
            timestamp: nowIso,
            label: `Driver Cancelled (${cancellingDriverName}: ${cleanReason}) • Searching for Driver`,
            completed: true,
          });
          return { ok: true, delivery: del, driverCancelled: true, releasedReason: cleanReason };
        }

        if (!isCustomer && !isAdmin) {
          return { ok: false, status: 403, error: 'Only customer, assigned driver, or admin can cancel.' };
        }
        if (nonCancellableStages.includes(del.status) && !isAdmin) {
          return {
            ok: false,
            status: 400,
            error: 'Cannot cancel after item is picked up. Raise a dispute instead.',
          };
        }
        const elapsedMins = (Date.now() - new Date(del.createdAt).getTime()) / 60000;
        const driverAssignedAlready = ['DRIVER_ASSIGNED', 'ACCEPTED', 'DRIVER_ARRIVING_PICKUP', 'DRIVER_ARRIVED_PICKUP'].includes(del.status);
        const cancelFee =
          !isAdmin && driverAssignedAlready && elapsedMins > (db.settings.freeCancelWindowMinutes || 5)
            ? db.settings.cancellationFeeAmount || 50
            : 0;

        del.status = 'CANCELLED';
        del.cancellationFee = cancelFee;
        del.cancellationReason = reason ? String(reason).trim() : undefined;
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
          label: `Booking Cancelled${cancelFee > 0 ? ` (Fee ₹${cancelFee})` : ''}${del.cancellationReason ? `: ${del.cancellationReason}` : ''}`,
          completed: true,
        });
        for (const o of db.dispatchOffers) {
          if (o.deliveryId === del.id && o.status === 'OFFERED') o.status = 'EXPIRED';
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
        if (isTerminalDeliveryStatus(del.status)) {
          return {
            ok: false,
            status: 409,
            error: `Cannot modify a ${del.status === 'DELIVERED' ? 'completed' : 'cancelled'} delivery.`,
          };
        }
        if (vehicleType) del.vehicleType = vehicleType;
        if (driverId) {
          const drv = db.drivers.find(d => d.userId === driverId || d.id === driverId);
          if (!drv) {
            return { ok: false, status: 404, error: 'Driver not found.' };
          }
          del.driverId = drv.userId;
          del.driverName = drv.fullName;
          del.driverPhone = drv.phone;
          del.driverVehicleNo = drv.vehicleRegNumber;
          del.driverVehicleModel = drv.vehicleModel;
          if (Number.isFinite(drv.currentLat) && Number.isFinite(drv.currentLng)) {
            del.driverLat = drv.currentLat;
            del.driverLng = drv.currentLng;
          }
          del.status = 'DRIVER_ASSIGNED';
          del.timeline.push({
            stage: 'DRIVER_ASSIGNED',
            timestamp: nowIso,
            label: `Manually Assigned by Admin (${drv.fullName})`,
            completed: true,
          });
          for (const o of db.dispatchOffers) {
            if (o.deliveryId === del.id && o.status === 'OFFERED') {
              o.status = o.driverId === drv.userId ? 'ACCEPTED' : 'CANCELLED_TAKEN';
              o.respondedAt = nowIso;
            }
          }
        }
        if (body.status) {
          del.status = body.status;
          del.timeline.push({
            stage: body.status,
            timestamp: nowIso,
            label: `Status updated by Admin to ${String(body.status).replace(/_/g, ' ')}`,
            completed: true,
          });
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

    if (updated.driverCancelled) {
      dispatchDeliveryToDrivers(updated.delivery.id);
      sendPlatformNotification({
        userId: updated.delivery.customerId,
        title: `Re-assigning Driver — #${updated.delivery.trackingNumber}`,
        message: `Assigned driver cancelled (${updated.releasedReason}). Finding another compatible driver.`,
        type: 'DELIVERY',
        actionUrl: `/tracking/${updated.delivery.id}`,
        channels: ['IN_APP', 'SMS', 'PUSH'],
      });
      sendPlatformNotification({
        userId: 'usr_admin_01',
        title: `Driver Cancelled #${updated.delivery.trackingNumber}`,
        message: `${auth.user.fullName} cancelled: ${updated.releasedReason}. Returned to Searching for Driver.`,
        type: 'DISPATCH',
        actionUrl: '/admin?tab=deliveries',
        channels: ['IN_APP'],
      });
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
