import type { DeliveryVehicleType } from '@/types';
import { generateNumericOtp, sha256 } from './cryptoUtils';
import { normalizeCheckoutPaymentMethod } from '@/lib/utils/payment';
import { sanitizeDeliveryForViewer } from './deliverySecurity';
import {
  dispatchDeliveryToDrivers,
  findEligibleDriversForDelivery,
  respondToDeliveryOffer,
} from './dispatchEngine';
import { sendPlatformNotification } from './notificationService';
import { createPaymentOrder } from './paymentService';
import { mutatePlatformDb, readPlatformDb } from './platformStore';
import type {
  DriverEarningRecord,
  ExtendedDeliveryStage,
  PlatformDeliveryRecord,
  PlatformUserRecord,
} from './platformTypes';
import {
  calculateDynamicFareQuote,
  computeCombinedCargoMetrics,
  type CargoDimensionsCm,
  type ShipmentItemInput,
} from './pricingEngine';
import { publishRealtimeEvent } from './realtimeHub';

export {
  calculateDynamicFareQuote,
  findEligibleDriversForDelivery,
  dispatchDeliveryToDrivers,
  respondToDeliveryOffer,
};

export interface CreateUnifiedDeliveryInput {
  customer: PlatformUserRecord;
  pickup: {
    address: string;
    city?: string;
    contactName?: string;
    contactPhone?: string;
    lat?: number;
    lng?: number;
  };
  drop: {
    address: string;
    city?: string;
    contactName?: string;
    contactPhone?: string;
    lat?: number;
    lng?: number;
  };
  waypoints?: Array<{ address?: string; lat: number; lng: number; notes?: string }>;
  vehicleType?: DeliveryVehicleType;
  weightKg?: number;
  dimensions?: string | CargoDimensionsCm;
  items?: ShipmentItemInput[];
  packageType?: string;
  packageCategory?: string;
  packageQuantity?: number;
  isFragile?: boolean;
  parcelPhotos?: string[];
  specialInstructions?: string;
  needLoadingHelper?: boolean;
  scheduledFor?: string;
  promoCode?: string;
  paymentMethod?: string;
  linkedOrderId?: string;
  forceImmediatePaid?: boolean;
  createPayment?: boolean;
}

/**
 * Shared Unified Delivery Creation Engine used by:
 * 1. Direct PORTER bookings (/api/deliveries)
 * 2. OLX Marketplace Home Delivery orders (/api/orders)
 * 3. Scheduled / Recurring dispatches (/api/jobs/run-scheduled)
 */
export async function createUnifiedDeliveryBooking(input: CreateUnifiedDeliveryInput): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  delivery?: PlatformDeliveryRecord;
  paymentOrder?: any;
}> {
  const pickupAddr = String(input.pickup.address || '').trim();
  const dropAddr = String(input.drop.address || '').trim();
  if (!pickupAddr || !dropAddr) {
    return { ok: false, status: 400, error: 'Pickup address and drop destination are required.' };
  }

  const waypoints = (input.waypoints || []).filter(
    w => Number.isFinite(Number(w.lat)) && Number.isFinite(Number(w.lng))
  );

  const cargo = computeCombinedCargoMetrics({
    items: input.items,
    weightKg: input.weightKg,
    dimensions: input.dimensions,
    packageQuantity: input.packageQuantity,
  });

  const quote = await calculateDynamicFareQuote({
    pickup: {
      lat: Number(input.pickup.lat) || 26.8505,
      lng: Number(input.pickup.lng) || 81.0065,
      city: input.pickup.city || 'Lucknow',
    },
    drop: {
      lat: Number(input.drop.lat) || 26.8854,
      lng: Number(input.drop.lng) || 80.9452,
      city: input.drop.city || 'Lucknow',
    },
    waypoints: waypoints.map(w => ({ lat: Number(w.lat), lng: Number(w.lng) })),
    vehicleType: input.vehicleType,
    weightKg: cargo.combinedWeightKg,
    dimensions: cargo.dimensionsCm,
    items: input.items,
    packageQuantity: input.packageQuantity,
    needLoadingHelper: Boolean(input.needLoadingHelper),
    promoCode: input.promoCode,
    userId: input.customer.id,
  });

  if (quote.noSuitableVehicle) {
    return {
      ok: false,
      status: 400,
      error: `No active vehicle can accommodate ${cargo.combinedWeightKg}kg / ${cargo.dimensionsLabel}. Please split cargo into multiple trips or contact Enterprise Heavy Freight.`,
    };
  }

  const requestedType = input.vehicleType || quote.recommendedVehicleType;
  const chosenQuote =
    quote.quotes.find(q => q.vehicle.type === requestedType) || quote.selectedQuote;

  if (!chosenQuote.isCompatible) {
    return {
      ok: false,
      status: 400,
      error:
        chosenQuote.compatibilityReason ||
        `${chosenQuote.vehicle.name} cannot fit ${cargo.combinedWeightKg}kg (${cargo.dimensionsLabel}). Recommended: ${
          quote.recommendedVehicleType || 'larger vehicle'
        }.`,
    };
  }

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const otpExpiryIso = new Date(now + 48 * 3600 * 1000).toISOString();
  const pickupOtpPlain = generateNumericOtp(4);
  let deliveryOtpPlain = generateNumericOtp(4);
  while (deliveryOtpPlain === pickupOtpPlain) {
    deliveryOtpPlain = generateNumericOtp(4);
  }

  const isScheduledFuture =
    Boolean(input.scheduledFor) && new Date(String(input.scheduledFor)).getTime() - now > 15 * 60_000;

  const deliveryId = input.linkedOrderId
    ? `del_ord_${now}_${Math.random().toString(36).slice(2, 5)}`
    : `del-${now}-${Math.random().toString(36).slice(2, 5)}`;
  const trackingNumber = input.linkedOrderId
    ? `PRTX-${Math.floor(10000 + Math.random() * 90000)}-MKT`
    : `PRTX-${Math.floor(10000 + Math.random() * 90000)}-LKO`;

  const resolvedPaymentMethod =
    normalizeCheckoutPaymentMethod(input.paymentMethod || 'ONLINE_PAYMENT', {
      allowEnterpriseCredit: true,
    }) || 'ONLINE_PAYMENT';
  const isCashOrImmediate =
    input.forceImmediatePaid || resolvedPaymentMethod === 'CASH_ON_DELIVERY';
  const initialStatus: ExtendedDeliveryStage = isCashOrImmediate
    ? isScheduledFuture
      ? 'CONFIRMED'
      : 'BOOKING_CREATED'
    : 'AWAITING_PAYMENT';

  const stops = [
    {
      id: `stp_${now}_0`,
      stopOrder: 0,
      stopType: 'PICKUP' as const,
      address: pickupAddr,
      lat: Number(input.pickup.lat) || 26.8505,
      lng: Number(input.pickup.lng) || 81.0065,
      contactName: String(input.pickup.contactName || input.customer.fullName),
      contactPhone: String(input.pickup.contactPhone || input.customer.phone),
    },
    ...waypoints.map((w, idx) => ({
      id: `stp_${now}_w_${idx}`,
      stopOrder: idx + 1,
      stopType: 'WAYPOINT' as const,
      address: String(w.address || `Stop ${idx + 1}`),
      lat: Number(w.lat),
      lng: Number(w.lng),
      notes: w.notes ? String(w.notes) : undefined,
    })),
    {
      id: `stp_${now}_end`,
      stopOrder: waypoints.length + 1,
      stopType: 'DROP' as const,
      address: dropAddr,
      lat: Number(input.drop.lat) || 26.8854,
      lng: Number(input.drop.lng) || 80.9452,
      contactName: String(input.drop.contactName || input.customer.fullName),
      contactPhone: String(input.drop.contactPhone || input.customer.phone),
    },
  ];

  const allItemPhotos = cargo.normalizedItems.flatMap(i => i.photos || []);
  const combinedPhotos = Array.from(
    new Set([...(input.parcelPhotos || []), ...allItemPhotos])
  ).slice(0, 6);

  const newBooking: PlatformDeliveryRecord = {
    id: deliveryId,
    trackingNumber,
    customerId: input.customer.id,
    customerName: input.customer.fullName,
    customerPhone: input.customer.phone,
    vehicleType: chosenQuote.vehicle.type,
    vehicleName: chosenQuote.vehicle.name,
    status: initialStatus,
    pickup: {
      address: pickupAddr,
      city: String(input.pickup.city || 'Lucknow'),
      contactName: String(input.pickup.contactName || input.customer.fullName),
      contactPhone: String(input.pickup.contactPhone || input.customer.phone),
      lat: Number(input.pickup.lat) || 26.8505,
      lng: Number(input.pickup.lng) || 81.0065,
    },
    drop: {
      address: dropAddr,
      city: String(input.drop.city || 'Lucknow'),
      contactName: String(input.drop.contactName || input.customer.fullName),
      contactPhone: String(input.drop.contactPhone || input.customer.phone),
      lat: Number(input.drop.lat) || 26.8854,
      lng: Number(input.drop.lng) || 80.9452,
    },
    stops,
    shipmentItems: cargo.normalizedItems.length > 0 ? cargo.normalizedItems : undefined,
    packageType:
      String(
        input.packageType ||
          (cargo.normalizedItems.length > 0
            ? cargo.normalizedItems.map(i => `${i.quantity}x ${i.name}`).join(', ')
            : 'Commercial / Household Parcel')
      ),
    packageCategory: String(input.packageCategory || cargo.normalizedItems[0]?.category || 'General Goods'),
    packageWeightKg: cargo.combinedWeightKg,
    packageQuantity:
      cargo.normalizedItems.length > 0
        ? cargo.normalizedItems.reduce((s, i) => s + i.quantity, 0)
        : Math.max(1, Number(input.packageQuantity) || 1),
    lengthCm: cargo.dimensionsCm.lengthCm,
    widthCm: cargo.dimensionsCm.widthCm,
    heightCm: cargo.dimensionsCm.heightCm,
    isFragile:
      Boolean(input.isFragile) || cargo.normalizedItems.some(i => i.isFragile),
    dimensions: cargo.dimensionsLabel,
    parcelPhotos: combinedPhotos,
    specialInstructions: input.specialInstructions,
    needLoadingHelper: Boolean(input.needLoadingHelper),
    scheduledFor: input.scheduledFor,
    distanceKm: quote.distanceKm,
    durationMins: chosenQuote.pricing.estimatedEtaMins,
    routeSource: quote.routeSource,
    pricingVersion: quote.pricingVersion,
    pricing: chosenQuote.pricing,
    promoCode: chosenQuote.pricing.promoDiscount > 0 ? quote.appliedPromoCode : undefined,
    paymentMethod: resolvedPaymentMethod,
    paymentStatus: input.forceImmediatePaid ? 'PAID' : 'PENDING',
    dispatchRadiusKm: 12,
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
        label: isScheduledFuture
          ? `Booking Confirmed • Scheduled Dispatch for ${new Date(String(input.scheduledFor)).toLocaleString('en-IN')}`
          : isCashOrImmediate
          ? 'Booking Confirmed • Matching Eligible Fleet Drivers'
          : 'Booking Created • Awaiting Payment Confirmation',
        completed: true,
      },
    ],
    locationHistory: [],
    linkedOrderId: input.linkedOrderId,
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
  if (input.createPayment !== false && !isCashOrImmediate) {
    paymentOrder = await createPaymentOrder({
      userId: input.customer.id,
      entityType: 'DELIVERY',
      entityId: deliveryId,
      amountInr: chosenQuote.pricing.totalAmount,
      method: newBooking.paymentMethod,
    });
  } else if (!isScheduledFuture && isCashOrImmediate) {
    dispatchDeliveryToDrivers(deliveryId);
  }

  sendPlatformNotification({
    userId: input.customer.id,
    title: `Booking Created #${trackingNumber}`,
    message: `Pickup OTP: ${pickupOtpPlain} • Delivery OTP: ${deliveryOtpPlain}. Share only at verified handover.`,
    type: 'DELIVERY',
    actionUrl: `/tracking/${deliveryId}`,
    channels: ['IN_APP', 'SMS'],
  });

  const latest = readPlatformDb().deliveries.find(d => d.id === deliveryId) || newBooking;
  publishRealtimeEvent({
    type: 'delivery:update',
    entityId: latest.id,
    targetUserId: latest.customerId,
    payload: sanitizeDeliveryForViewer(latest, input.customer),
  });
  return { ok: true, status: 201, delivery: latest, paymentOrder };
}

/**
 * Unified Pickup / Delivery OTP Verification, Proof-of-Delivery & Driver Earnings Recording.
 * Used identically by Direct Porter Trips and OLX Marketplace Home Deliveries.
 */
export function verifyDeliveryHandoverOtp(params: {
  deliveryId: string;
  actor: PlatformUserRecord;
  otpType: 'PICKUP' | 'DELIVERY';
  otp: string;
  receiverName?: string;
  signatureDataUrl?: string;
  deliveryPhotoUrl?: string;
  pickupParcelPhotoUrl?: string;
  packageCondition?: string;
  lat?: number;
  lng?: number;
  adminOverrideException?: boolean;
}): { ok: boolean; status: number; error?: string; delivery?: PlatformDeliveryRecord } {
  const { deliveryId, actor, otpType, otp, adminOverrideException } = params;
  const nowIso = new Date().toISOString();

  const result = mutatePlatformDb<{
    ok: boolean;
    status: number;
    error?: string;
    delivery?: PlatformDeliveryRecord;
    sellerIdToNotify?: string;
  }>(db => {
    const del = db.deliveries.find(d => d.id === deliveryId);
    if (!del) return { ok: false, status: 404, error: 'Delivery not found.' };

    if (actor.role !== 'ADMIN' && del.driverId !== actor.id) {
      return { ok: false, status: 403, error: 'You are not assigned to this delivery.' };
    }

    if (del.status === 'CANCELLED') {
      return { ok: false, status: 409, error: 'Delivery is cancelled and OTP verification is disabled.' };
    }
    if (del.status === 'DELIVERED') {
      return { ok: false, status: 409, error: 'Delivery is already completed.' };
    }

    if (otpType === 'DELIVERY' && !del.otps.pickup.verifiedAt && !(actor.role === 'ADMIN' && adminOverrideException)) {
      return {
        ok: false,
        status: 400,
        error: 'Pickup OTP must be verified at the sender location before Delivery OTP can complete the trip.',
      };
    }

    const otpRecord = otpType === 'PICKUP' ? del.otps.pickup : del.otps.delivery;
    if (otpRecord.verifiedAt) {
      return { ok: false, status: 400, error: `${otpType} OTP already verified.` };
    }

    if (!(actor.role === 'ADMIN' && adminOverrideException)) {
      if (new Date(otpRecord.expiresAt).getTime() < Date.now()) {
        return { ok: false, status: 400, error: `${otpType} OTP has expired. Contact support.` };
      }
      if (otpRecord.attempts >= otpRecord.maxAttempts) {
        return {
          ok: false,
          status: 429,
          error: `Maximum OTP attempts (${otpRecord.maxAttempts}) exceeded. Locked for security.`,
        };
      }

      otpRecord.attempts += 1;
      if (sha256(otp.trim()) !== otpRecord.otpHash) {
        const left = Math.max(0, otpRecord.maxAttempts - otpRecord.attempts);
        return {
          ok: false,
          status: 400,
          error:
            left > 0
              ? `Invalid ${otpType} OTP. ${left} attempts remaining.`
              : `Maximum ${otpType} OTP attempts reached.`,
        };
      }
    }

    otpRecord.verifiedAt = nowIso;
    del.updatedAt = nowIso;

    if (otpType === 'PICKUP') {
      del.status = 'ITEM_PICKED_UP';
      del.proofOfDelivery = {
        receiverName: del.drop.contactName,
        pickupParcelPhotoUrl: params.pickupParcelPhotoUrl || del.parcelPhotos?.[0],
        packageCondition: params.packageCondition || 'Intact & Sealed',
        deliveredAt: '',
      };
      del.timeline.push({
        stage: 'PICKUP_OTP_VERIFIED',
        timestamp: nowIso,
        label: adminOverrideException
          ? `Pickup Handover Authorized by Admin (${actor.fullName})`
          : 'Pickup OTP Verified',
        completed: true,
      });
      del.timeline.push({
        stage: 'ITEM_PICKED_UP',
        timestamp: nowIso,
        label: `Package Collected (${params.packageCondition || 'Intact & Sealed'})`,
        completed: true,
        lat: params.lat ?? del.pickup.lat,
        lng: params.lng ?? del.pickup.lng,
      });
    } else {
      const receiverName = String(params.receiverName || del.drop.contactName || 'Receiver').trim();
      del.status = 'DELIVERED';
      del.paymentStatus = 'PAID';
      del.proofOfDelivery = {
        ...(del.proofOfDelivery || {}),
        receiverName,
        signatureDataUrl: params.signatureDataUrl || del.proofOfDelivery?.signatureDataUrl,
        deliveryPhotoUrl: params.deliveryPhotoUrl || del.proofOfDelivery?.deliveryPhotoUrl,
        packageCondition: params.packageCondition || del.proofOfDelivery?.packageCondition || 'Delivered Intact',
        verifiedLat: params.lat ?? del.drop.lat,
        verifiedLng: params.lng ?? del.drop.lng,
        deliveredAt: nowIso,
      };
      del.timeline.push({
        stage: 'DELIVERY_OTP_VERIFIED',
        timestamp: nowIso,
        label: adminOverrideException
          ? `Delivery Exception Completed by Admin (${actor.fullName})`
          : `Delivery OTP Verified (Receiver: ${receiverName})`,
        completed: true,
      });
      del.timeline.push({
        stage: 'DELIVERED',
        timestamp: nowIso,
        label: 'Completed & Proof of Delivery Recorded',
        completed: true,
        lat: del.proofOfDelivery.verifiedLat,
        lng: del.proofOfDelivery.verifiedLng,
      });

      // Immutable Driver Earning Record + Driver Wallet Balance update
      if (del.driverId) {
        const drv = db.drivers.find(d => d.userId === del.driverId);
        const drvUser = db.users.find(u => u.id === del.driverId);
        const alreadyRecorded = db.driverEarnings.some(e => e.deliveryId === del.id);

        if (drv && !alreadyRecorded) {
          drv.totalTrips += 1;
          drv.totalEarnings = Math.round((drv.totalEarnings + del.pricing.driverEarning) * 100) / 100;
          drv.commissionPaid = Math.round((drv.commissionPaid + del.pricing.platformCommission) * 100) / 100;
          drv.updatedAt = nowIso;

          const earningRec: DriverEarningRecord = {
            id: `earn_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            driverId: drv.userId,
            deliveryId: del.id,
            trackingNumber: del.trackingNumber,
            vehicleType: del.vehicleType,
            customerFare: del.pricing.totalAmount,
            platformCharge: del.pricing.gstAmount,
            commissionDeduction: del.pricing.platformCommission,
            incentiveBonus: 0,
            otherDeductions: 0,
            netEarning: del.pricing.driverEarning,
            status: 'AVAILABLE',
            createdAt: nowIso,
          };
          db.driverEarnings.unshift(earningRec);
        }
        if (drvUser && !alreadyRecorded) {
          drvUser.walletBalance = Math.round((drvUser.walletBalance + del.pricing.driverEarning) * 100) / 100;
        }
      }

      if (del.linkedOrderId) {
        const ord = db.orders.find(o => o.id === del.linkedOrderId);
        if (ord) {
          if (ord.escrowStatus === 'HELD_IN_PROVIDER_SETTLEMENT') {
            ord.escrowStatus = 'RELEASE_ELIGIBLE';
          }
          ord.updatedAt = nowIso;
          return { ok: true, status: 200, delivery: del, sellerIdToNotify: ord.sellerId };
        }
      }
    }

    if (del.linkedOrderId) {
      const ord = db.orders.find(o => o.id === del.linkedOrderId);
      return { ok: true, status: 200, delivery: del, sellerIdToNotify: ord?.sellerId };
    }
    return { ok: true, status: 200, delivery: del };
  });

  if (!result.ok || !result.delivery) {
    return result;
  }

  const sanitized = sanitizeDeliveryForViewer(result.delivery, actor);
  publishRealtimeEvent({
    type: 'delivery:update',
    entityId: result.delivery.id,
    targetUserId: result.delivery.customerId,
    payload: sanitized,
  });

  sendPlatformNotification({
    userId: result.delivery.customerId,
    title:
      otpType === 'PICKUP'
        ? `Parcel Picked Up — #${result.delivery.trackingNumber}`
        : `Delivered Safely — #${result.delivery.trackingNumber}`,
    message:
      otpType === 'PICKUP'
        ? 'Driver verified pickup OTP and collected your shipment.'
        : `Delivery OTP verified by ${result.delivery.proofOfDelivery?.receiverName}. Invoice & POD ready.`,
    type: 'DELIVERY',
    actionUrl: `/tracking/${result.delivery.id}`,
    channels: ['IN_APP', 'SMS', 'PUSH'],
  });

  if (result.delivery.driverId && otpType === 'DELIVERY') {
    sendPlatformNotification({
      userId: result.delivery.driverId,
      title: `Earnings Credited (+₹${result.delivery.pricing.driverEarning})`,
      message: `Completed #${result.delivery.trackingNumber}. ₹${result.delivery.pricing.driverEarning} added to available balance.`,
      type: 'PAYOUT',
      actionUrl: '/driver',
      channels: ['IN_APP', 'PUSH'],
    });
  }

  if (result.sellerIdToNotify) {
    sendPlatformNotification({
      userId: result.sellerIdToNotify,
      title:
        otpType === 'PICKUP'
          ? `Order Picked Up — #${result.delivery.trackingNumber}`
          : `Order Delivered — #${result.delivery.trackingNumber}`,
      message:
        otpType === 'PICKUP'
          ? 'Driver verified pickup OTP and is en route to buyer.'
          : 'Buyer received product via Delivery OTP. Escrow is eligible for release.',
      type: 'ORDER',
      actionUrl: `/tracking/${result.delivery.id}`,
      channels: ['IN_APP', 'EMAIL'],
    });
  }

  return { ok: true, status: 200, delivery: result.delivery };
}

export function dispatchDueScheduledDeliveries(): number {
  const db = readPlatformDb();
  const now = Date.now();
  let dispatchedCount = 0;
  for (const del of db.deliveries) {
    if (
      del.scheduledFor &&
      !del.driverId &&
      ['BOOKING_CREATED', 'CONFIRMED'].includes(del.status) &&
      new Date(del.scheduledFor).getTime() - now <= 15 * 60_000
    ) {
      const outcome = dispatchDeliveryToDrivers(del.id);
      if (outcome.offeredCount > 0 || del.status === 'SEARCHING_FOR_DRIVER') {
        dispatchedCount += 1;
      }
    }
  }
  return dispatchedCount;
}
