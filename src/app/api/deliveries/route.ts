import { NextResponse } from 'next/server';
import { getAuthContext, requireUser } from '@/lib/server/authService';
import { generateNumericOtp, sha256 } from '@/lib/server/cryptoUtils';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { dispatchDeliveryToDrivers } from '@/lib/server/dispatchEngine';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { createPaymentOrder } from '@/lib/server/paymentService';
import { mutatePlatformDb, readPlatformDb } from '@/lib/server/platformStore';
import type { PlatformDeliveryRecord } from '@/lib/server/platformTypes';
import { calculateDynamicFareQuote } from '@/lib/server/pricingEngine';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';
import { checkRateLimit } from '@/lib/server/rateLimit';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const db = readPlatformDb();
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
          d.packageWeightKg <= drv.maxPayloadKg &&
          ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'].includes(d.status))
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
    const body = await request.json();
    const pickup = body.pickup || {};
    const drop = body.drop || {};
    const vehicleType = (body.vehicleType || 'TATA_ACE_MINI_TRUCK') as DeliveryVehicleType;
    const weightKg = Math.max(0.5, Number(body.packageWeightKg || body.weightKg) || 10);

    if (!pickup.address || !drop.address) {
      return NextResponse.json(
        { success: false, error: 'Pickup address and drop destination are required.' },
        { status: 400 }
      );
    }

    const waypoints = Array.isArray(body.waypoints) ? body.waypoints : [];
    const quote = await calculateDynamicFareQuote({
      pickup: {
        lat: Number(pickup.lat) || 26.8505,
        lng: Number(pickup.lng) || 81.0065,
        city: pickup.city || 'Lucknow',
      },
      drop: {
        lat: Number(drop.lat) || 26.8854,
        lng: Number(drop.lng) || 80.9452,
        city: drop.city || 'Lucknow',
      },
      waypoints,
      vehicleType,
      weightKg,
      needLoadingHelper: Boolean(body.needLoadingHelper),
      promoCode: body.promoCode ? String(body.promoCode) : undefined,
      userId: auth.user.id,
    });

    const chosenQuote =
      quote.quotes.find(q => q.vehicle.type === vehicleType) || quote.selectedQuote;

    if (!chosenQuote.isCompatibleWeight) {
      return NextResponse.json(
        {
          success: false,
          error: `Weight ${weightKg}kg exceeds ${chosenQuote.vehicle.name} max payload (${chosenQuote.vehicle.maxPayloadKg}kg).`,
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const otpExpiryIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const pickupOtpPlain = generateNumericOtp(4);
    const deliveryOtpPlain = generateNumericOtp(4);
    const deliveryId = `del-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const trackingNumber = `PRTX-${Math.floor(10000 + Math.random() * 90000)}-LKO`;

    const isPayLaterOrCash = body.paymentMethod === 'CASH_ON_DELIVERY';
    const initialStatus = isPayLaterOrCash ? 'BOOKING_CREATED' : 'AWAITING_PAYMENT';

    const stops = [
      {
        id: `stp_${Date.now()}_0`,
        stopOrder: 0,
        stopType: 'PICKUP' as const,
        address: String(pickup.address),
        lat: Number(pickup.lat) || 26.8505,
        lng: Number(pickup.lng) || 81.0065,
        contactName: String(pickup.contactName || auth.user.fullName),
        contactPhone: String(pickup.contactPhone || auth.user.phone),
      },
      ...waypoints.map((w: any, idx: number) => ({
        id: `stp_${Date.now()}_w_${idx}`,
        stopOrder: idx + 1,
        stopType: 'WAYPOINT' as const,
        address: String(w.address || `Stop ${idx + 1}`),
        lat: Number(w.lat),
        lng: Number(w.lng),
        notes: w.notes ? String(w.notes) : undefined,
      })),
      {
        id: `stp_${Date.now()}_end`,
        stopOrder: waypoints.length + 1,
        stopType: 'DROP' as const,
        address: String(drop.address),
        lat: Number(drop.lat) || 26.8854,
        lng: Number(drop.lng) || 80.9452,
        contactName: String(drop.contactName || auth.user.fullName),
        contactPhone: String(drop.contactPhone || auth.user.phone),
      },
    ];

    const newBooking: PlatformDeliveryRecord = {
      id: deliveryId,
      trackingNumber,
      customerId: auth.user.id,
      customerName: auth.user.fullName,
      customerPhone: auth.user.phone,
      vehicleType,
      vehicleName: chosenQuote.vehicle.name,
      status: initialStatus,
      pickup: {
        address: String(pickup.address),
        city: String(pickup.city || 'Lucknow'),
        contactName: String(pickup.contactName || auth.user.fullName),
        contactPhone: String(pickup.contactPhone || auth.user.phone),
        lat: Number(pickup.lat) || 26.8505,
        lng: Number(pickup.lng) || 81.0065,
      },
      drop: {
        address: String(drop.address),
        city: String(drop.city || 'Lucknow'),
        contactName: String(drop.contactName || auth.user.fullName),
        contactPhone: String(drop.contactPhone || auth.user.phone),
        lat: Number(drop.lat) || 26.8854,
        lng: Number(drop.lng) || 80.9452,
      },
      stops,
      packageType: String(body.packageType || 'Commercial / Household Parcel'),
      packageCategory: String(body.packageCategory || 'General Goods'),
      packageWeightKg: weightKg,
      packageQuantity: Math.max(1, Number(body.packageQuantity) || 1),
      isFragile: Boolean(body.isFragile),
      dimensions: String(body.dimensions || chosenQuote.vehicle.dimensionsLabel),
      parcelPhotos: Array.isArray(body.parcelPhotos) ? body.parcelPhotos.slice(0, 5) : [],
      specialInstructions: body.specialInstructions ? String(body.specialInstructions) : undefined,
      needLoadingHelper: Boolean(body.needLoadingHelper),
      scheduledFor: body.scheduledFor ? String(body.scheduledFor) : undefined,
      distanceKm: quote.distanceKm,
      durationMins: chosenQuote.pricing.estimatedEtaMins,
      routeSource: quote.routeSource,
      pricingVersion: quote.pricingVersion,
      pricing: chosenQuote.pricing,
      promoCode: chosenQuote.pricing.promoDiscount > 0 ? quote.appliedPromoCode : undefined,
      paymentMethod: String(body.paymentMethod || 'RAZORPAY_UPI'),
      paymentStatus: isPayLaterOrCash ? 'PENDING' : 'PENDING',
      dispatchRadiusKm: 10,
      dispatchAttempts: 0,
      otps: {
        pickup: {
          otpType: 'PICKUP',
          otpHash: sha256(pickupOtpPlain),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: otpExpiryIso,
          customerPreviewCode: pickupOtpPlain,
        },
        delivery: {
          otpType: 'DELIVERY',
          otpHash: sha256(deliveryOtpPlain),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: otpExpiryIso,
          customerPreviewCode: deliveryOtpPlain,
        },
      },
      timeline: [
        {
          stage: initialStatus,
          timestamp: nowIso,
          label: isPayLaterOrCash
            ? 'Booking Confirmed (Cash/Pay-on-Delivery)'
            : 'Booking Created • Awaiting Payment Confirmation',
          completed: true,
        },
      ],
      locationHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    mutatePlatformDb(db => {
      db.deliveries.unshift(newBooking);
      if (newBooking.promoCode) {
        const coupon = db.coupons.find(c => c.code === newBooking.promoCode);
        if (coupon) coupon.usedCount = (coupon.usedCount || 0) + 1;
      }
    });

    let paymentOrder = null;
    if (!isPayLaterOrCash) {
      paymentOrder = await createPaymentOrder({
        userId: auth.user.id,
        entityType: 'DELIVERY',
        entityId: deliveryId,
        amountInr: chosenQuote.pricing.totalAmount,
        method: newBooking.paymentMethod,
      });
    } else {
      dispatchDeliveryToDrivers(deliveryId);
    }

    sendPlatformNotification({
      userId: auth.user.id,
      title: `Booking Created #${trackingNumber}`,
      message: `Pickup OTP: ${pickupOtpPlain} • Delivery OTP: ${deliveryOtpPlain}. Share only at handover.`,
      type: 'DELIVERY',
      actionUrl: `/tracking/${deliveryId}`,
      channels: ['IN_APP', 'SMS'],
    });

    const latest = readPlatformDb().deliveries.find(d => d.id === deliveryId) || newBooking;

    return NextResponse.json(
      {
        success: true,
        booking: sanitizeDeliveryForViewer(latest, auth.user),
        paymentOrder,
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
    const body = await request.json();
    const { id, action, vehicleType, rating, feedback, reason, driverId } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Delivery ID is required.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    const updated = mutatePlatformDb<{ ok: boolean; error?: string; status?: number; delivery?: PlatformDeliveryRecord }>(db => {
      const del = db.deliveries.find(d => d.id === id);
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
        if (['ITEM_PICKED_UP', 'IN_TRANSIT', 'DELIVERED'].includes(del.status) && !isAdmin) {
          return {
            ok: false,
            status: 400,
            error: 'Cannot cancel after item is picked up. Raise a dispute instead.',
          };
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
