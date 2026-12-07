import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/server/authService';
import { generateNumericOtp, sha256 } from '@/lib/server/cryptoUtils';
import { dispatchDueScheduledDeliveries } from '@/lib/server/deliveryService';
import { dispatchDeliveryToDrivers, sweepExpiredDispatchOffers } from '@/lib/server/dispatchEngine';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { PlatformDeliveryRecord } from '@/lib/server/platformTypes';
import { calculateDynamicFareQuote } from '@/lib/server/pricingEngine';

export const dynamic = 'force-dynamic';

function addFrequencyInterval(iso: string, frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY'): string {
  const dt = new Date(iso);
  if (frequency === 'DAILY') dt.setDate(dt.getDate() + 1);
  else if (frequency === 'WEEKLY') dt.setDate(dt.getDate() + 7);
  else dt.setMonth(dt.getMonth() + 1);
  return dt.toISOString();
}

export async function POST(request: Request) {
  await syncPlatformDbFromCloud();
  const ctx = await getAuthContext(request);
  const cronSecret = request.headers.get('x-cron-secret');
  const isAuthorizedCron = Boolean(process.env.CRON_SECRET && cronSecret === process.env.CRON_SECRET);

  if (!ctx && !isAuthorizedCron) {
    return NextResponse.json({ success: false, error: 'Authentication required to execute scheduled jobs.' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const forceId = body?.scheduleId ? String(body.scheduleId) : null;
  const nowMs = Date.now();
  const nowIso = new Date().toISOString();

  const db = readPlatformDb();
  const dueSchedules = db.recurringBookings.filter(s => {
    if (!s.isActive) return false;
    if (forceId) {
      return s.id === forceId && (ctx?.user.role === 'ADMIN' || s.userId === ctx?.user.id);
    }
    if (ctx && ctx.user.role !== 'ADMIN' && s.userId !== ctx.user.id) return false;
    return new Date(s.nextRunAt).getTime() <= nowMs;
  });

  const executed: Array<{ scheduleId: string; deliveryId: string; trackingNumber: string }> = [];

  for (const sched of dueSchedules) {
    const quote = await calculateDynamicFareQuote({
      pickup: { lat: sched.pickup.lat, lng: sched.pickup.lng, city: sched.pickup.city },
      drop: { lat: sched.drop.lat, lng: sched.drop.lng, city: sched.drop.city },
      vehicleType: sched.vehicleType,
      weightKg: sched.packageWeightKg,
      userId: sched.userId,
    });
    const chosen = quote.quotes.find(q => q.vehicle.type === sched.vehicleType) || quote.selectedQuote;
    const deliveryId = `del-rec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const trackingNumber = `PRTX-R${Math.floor(1000 + Math.random() * 9000)}`;
    const otpExpiry = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const pickupOtp = generateNumericOtp(4);
    const deliveryOtp = generateNumericOtp(4);

    const owner = db.users.find(u => u.id === sched.userId);

    const booking: PlatformDeliveryRecord = {
      id: deliveryId,
      trackingNumber,
      customerId: sched.userId,
      customerName: owner?.businessName || owner?.fullName || 'Scheduled Client',
      customerPhone: owner?.phone || '+91 98234 56780',
      businessAccountId: sched.businessAccountId,
      recurringScheduleId: sched.id,
      vehicleType: chosen.vehicle.type,
      vehicleName: chosen.vehicle.name,
      status: 'BOOKING_CREATED',
      pickup: sched.pickup,
      drop: sched.drop,
      stops: [
        {
          id: `stp_${deliveryId}_0`,
          stopOrder: 0,
          stopType: 'PICKUP',
          address: sched.pickup.address,
          lat: sched.pickup.lat,
          lng: sched.pickup.lng,
        },
        {
          id: `stp_${deliveryId}_1`,
          stopOrder: 1,
          stopType: 'DROP',
          address: sched.drop.address,
          lat: sched.drop.lat,
          lng: sched.drop.lng,
        },
      ],
      packageType: sched.packageType,
      packageCategory: sched.packageCategory,
      packageWeightKg: sched.packageWeightKg,
      dimensions: chosen.vehicle.dimensionsLabel,
      parcelPhotos: [],
      needLoadingHelper: false,
      distanceKm: quote.distanceKm,
      durationMins: chosen.pricing.estimatedEtaMins,
      routeSource: quote.routeSource,
      pricingVersion: quote.pricingVersion,
      pricing: chosen.pricing,
      paymentMethod: 'ENTERPRISE_CREDIT',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 12,
      dispatchAttempts: 0,
      otps: {
        pickup: {
          otpType: 'PICKUP',
          otpHash: sha256(pickupOtp),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: otpExpiry,
          customerPreviewCode: pickupOtp,
        },
        delivery: {
          otpType: 'DELIVERY',
          otpHash: sha256(deliveryOtp),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: otpExpiry,
          customerPreviewCode: deliveryOtp,
        },
      },
      timeline: [
        {
          stage: 'BOOKING_CREATED',
          timestamp: nowIso,
          label: `Automated Recurring Dispatch (${sched.title})`,
          completed: true,
        },
      ],
      locationHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    mutatePlatformDb(store => {
      store.deliveries.unshift(booking);
      const targetSched = store.recurringBookings.find(r => r.id === sched.id);
      if (targetSched) {
        targetSched.lastRunAt = nowIso;
        targetSched.nextRunAt = addFrequencyInterval(nowIso, targetSched.frequency);
        targetSched.totalRuns += 1;
      }
    });

    dispatchDeliveryToDrivers(deliveryId);

    sendPlatformNotification({
      userId: sched.userId,
      title: `Recurring Dispatch Triggered #${trackingNumber}`,
      message: `Scheduled route "${sched.title}" created and broadcasted to drivers.`,
      type: 'DELIVERY',
      actionUrl: `/tracking/${deliveryId}`,
      channels: ['IN_APP', 'SMS'],
    });

    executed.push({ scheduleId: sched.id, deliveryId, trackingNumber });
  }

  const expiredTimedOut = sweepExpiredDispatchOffers();
  const scheduledDispatched = dispatchDueScheduledDeliveries();
  await flushPlatformDbToCloud();

  return NextResponse.json({
    success: true,
    executedCount: executed.length,
    executed,
    expiredTimedOutCount: expiredTimedOut.length,
    scheduledDispatchedCount: scheduledDispatched,
    timestamp: nowIso,
  });
}
