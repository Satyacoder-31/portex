import { mutatePlatformDb, readPlatformDb } from './platformStore';
import { haversineKm } from './pricingEngine';
import type {
  DeliveryAssignmentOffer,
  DriverPartnerRecord,
  PlatformDeliveryRecord,
} from './platformTypes';
import { sendPlatformNotification } from './notificationService';
import { publishRealtimeEvent } from './realtimeHub';

export interface MatchedDriverCandidate {
  driver: DriverPartnerRecord;
  distanceFromPickupKm: number;
  score: number;
}

export function findEligibleDriversForDelivery(
  delivery: PlatformDeliveryRecord,
  radiusKm: number,
  excludeDriverUserIds: string[] = []
): MatchedDriverCandidate[] {
  const db = readPlatformDb();

  const activeTripDriverIds = new Set(
    db.deliveries
      .filter(
        d =>
          d.driverId &&
          !['DELIVERED', 'CANCELLED', 'DRAFT', 'AWAITING_PAYMENT'].includes(d.status)
      )
      .map(d => d.driverId as string)
  );

  const candidates: MatchedDriverCandidate[] = [];

  for (const drv of db.drivers) {
    if (drv.kycStatus !== 'APPROVED') continue;
    if (!drv.isOnline || !drv.isOnDuty) continue;
    if (drv.vehicleType !== delivery.vehicleType) continue;
    if (drv.maxPayloadKg < delivery.packageWeightKg) continue;
    if (activeTripDriverIds.has(drv.userId)) continue;
    if (excludeDriverUserIds.includes(drv.userId)) continue;

    const dist = haversineKm(
      delivery.pickup.lat,
      delivery.pickup.lng,
      drv.currentLat,
      drv.currentLng
    );

    if (dist <= radiusKm) {
      const score = dist - drv.rating * 0.4;
      candidates.push({ driver: drv, distanceFromPickupKm: Math.round(dist * 10) / 10, score });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates;
}

export function dispatchDeliveryToDrivers(
  deliveryId: string,
  options?: { expandRadius?: boolean }
): {
  offeredCount: number;
  radiusKm: number;
  offers: DeliveryAssignmentOffer[];
} {
  const dbSnapshot = readPlatformDb();
  const del = dbSnapshot.deliveries.find(d => d.id === deliveryId);
  if (!del || del.driverId) {
    return { offeredCount: 0, radiusKm: del?.dispatchRadiusKm || 10, offers: [] };
  }

  let targetRadius = del.dispatchRadiusKm || dbSnapshot.settings.defaultDispatchRadiusKm;
  if (options?.expandRadius) {
    targetRadius = Math.min(dbSnapshot.settings.maxDispatchRadiusKm, Math.round(targetRadius * 1.75));
  }

  const previouslyRejected = dbSnapshot.dispatchOffers
    .filter(o => o.deliveryId === deliveryId && (o.status === 'REJECTED' || o.status === 'EXPIRED'))
    .map(o => o.driverId);

  let candidates = findEligibleDriversForDelivery(del, targetRadius, previouslyRejected);

  // Automatic radius expansion if initial radius finds zero compatible drivers
  if (candidates.length === 0 && targetRadius < dbSnapshot.settings.maxDispatchRadiusKm) {
    targetRadius = dbSnapshot.settings.maxDispatchRadiusKm;
    candidates = findEligibleDriversForDelivery(del, targetRadius, previouslyRejected);
  }

  const now = Date.now();
  const expiresAt = new Date(now + 120 * 1000).toISOString();
  const createdOffers: DeliveryAssignmentOffer[] = [];

  mutatePlatformDb(db => {
    const targetDel = db.deliveries.find(d => d.id === deliveryId);
    if (!targetDel || targetDel.driverId) return;

    targetDel.status = 'SEARCHING_FOR_DRIVER';
    targetDel.dispatchRadiusKm = targetRadius;
    targetDel.dispatchAttempts += 1;
    targetDel.updatedAt = new Date(now).toISOString();

    for (const c of candidates.slice(0, 5)) {
      const alreadyOffered = db.dispatchOffers.some(
        o => o.deliveryId === deliveryId && o.driverId === c.driver.userId && o.status === 'OFFERED'
      );
      if (alreadyOffered) continue;

      const offer: DeliveryAssignmentOffer = {
        id: `off_${now}_${Math.random().toString(36).slice(2, 7)}`,
        deliveryId,
        driverId: c.driver.userId,
        driverName: c.driver.fullName,
        status: 'OFFERED',
        distanceKm: c.distanceFromPickupKm,
        offeredFare: targetDel.pricing.driverEarning,
        expiresAt,
        createdAt: new Date(now).toISOString(),
      };
      db.dispatchOffers.unshift(offer);
      createdOffers.push(offer);
    }

    if (createdOffers.length === 0) {
      targetDel.timeline.push({
        stage: 'SEARCHING_FOR_DRIVER',
        timestamp: new Date(now).toISOString(),
        label: `No compatible ${targetDel.vehicleName} drivers within ${targetRadius} km yet`,
        completed: false,
      });
    }
  });

  for (const offer of createdOffers) {
    publishRealtimeEvent({
      type: 'dispatch:offer',
      targetUserId: offer.driverId,
      entityId: deliveryId,
      payload: offer,
    });
    sendPlatformNotification({
      userId: offer.driverId,
      title: `New Delivery Offer #${del.trackingNumber}`,
      message: `${del.pickup.address.split(',')[0]} -> ${del.drop.address.split(',')[0]} (${del.distanceKm} km, Earn ₹${offer.offeredFare})`,
      type: 'DISPATCH',
      actionUrl: '/driver',
      channels: ['IN_APP', 'PUSH'],
    });
  }

  if (createdOffers.length === 0) {
    sendPlatformNotification({
      userId: del.customerId,
      title: `Searching Drivers (#${del.trackingNumber})`,
      message: `Dispatch radius expanded to ${targetRadius} km for ${del.vehicleName}. We will notify you or you can retry/cancel anytime.`,
      type: 'DELIVERY',
      actionUrl: `/tracking/${deliveryId}`,
      channels: ['IN_APP'],
    });
  }

  return { offeredCount: createdOffers.length, radiusKm: targetRadius, offers: createdOffers };
}

/**
 * Atomic driver booking claim: guarantees at most ONE eligible driver can ever claim a booking
 * even under concurrent requests.
 */
export function respondToDeliveryOffer(params: {
  deliveryId: string;
  driverUserId: string;
  decision: 'ACCEPT' | 'REJECT';
  offerId?: string;
}):
  | { success: true; delivery: PlatformDeliveryRecord; message: string }
  | { success: false; status: number; error: string } {
  const { deliveryId, driverUserId, decision, offerId } = params;
  const nowIso = new Date().toISOString();

  const result = mutatePlatformDb<{
    success: boolean;
    status: number;
    error?: string;
    delivery?: PlatformDeliveryRecord;
    rejectedAndShouldReassign?: boolean;
  }>(db => {
    const driver = db.drivers.find(d => d.userId === driverUserId);
    if (!driver) {
      return { success: false, status: 403, error: 'Driver profile not found.' };
    }
    if (driver.kycStatus !== 'APPROVED') {
      return {
        success: false,
        status: 403,
        error: `Driver account KYC status is '${driver.kycStatus}'. Admin approval required before accepting deliveries.`,
      };
    }

    const del = db.deliveries.find(d => d.id === deliveryId);
    if (!del) {
      return { success: false, status: 404, error: 'Delivery booking not found.' };
    }

    const offer = offerId
      ? db.dispatchOffers.find(o => o.id === offerId && o.driverId === driverUserId)
      : db.dispatchOffers.find(o => o.deliveryId === deliveryId && o.driverId === driverUserId && o.status === 'OFFERED');

    if (decision === 'REJECT') {
      if (offer) {
        offer.status = 'REJECTED';
        offer.respondedAt = nowIso;
      }
      return { success: true, status: 200, delivery: del, rejectedAndShouldReassign: true };
    }

    // ACCEPT path — atomic race-condition guard!
    if (!driver.isOnline || !driver.isOnDuty) {
      return { success: false, status: 400, error: 'Switch Online & On-Duty before accepting deliveries.' };
    }
    if (driver.vehicleType !== del.vehicleType) {
      return {
        success: false,
        status: 400,
        error: `Vehicle mismatch: booking requires ${del.vehicleType}, your vehicle is ${driver.vehicleType}.`,
      };
    }
    if (driver.maxPayloadKg < del.packageWeightKg) {
      return {
        success: false,
        status: 400,
        error: `Payload exceeds vehicle limit (${del.packageWeightKg}kg > ${driver.maxPayloadKg}kg).`,
      };
    }

    // Ensure driver doesn't exceed concurrent active trip limit
    const activeCount = db.deliveries.filter(
      d =>
        d.driverId === driverUserId &&
        !['DELIVERED', 'CANCELLED', 'DRAFT', 'AWAITING_PAYMENT'].includes(d.status)
    ).length;
    if (activeCount > 0) {
      return {
        success: false,
        status: 409,
        error: 'Complete your existing active delivery before claiming another booking.',
      };
    }

    // Critical atomic check: has another driver already claimed this booking?
    const claimableStages = ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'];
    if (del.driverId || !claimableStages.includes(del.status)) {
      if (offer && offer.status === 'OFFERED') {
        offer.status = 'CANCELLED_TAKEN';
        offer.respondedAt = nowIso;
      }
      return {
        success: false,
        status: 409,
        error: 'Booking already assigned to another driver.',
      };
    }

    if (offer && new Date(offer.expiresAt).getTime() < Date.now()) {
      offer.status = 'EXPIRED';
      offer.respondedAt = nowIso;
      return {
        success: false,
        status: 410,
        error: 'Dispatch request expired.',
      };
    }

    // Atomic assignment
    del.driverId = driver.userId;
    del.driverName = driver.fullName;
    del.driverPhone = driver.phone;
    del.driverAvatar = driver.avatarUrl;
    del.driverVehicleNo = driver.vehicleRegNumber;
    del.driverRating = driver.rating;
    del.driverLat = driver.currentLat;
    del.driverLng = driver.currentLng;
    del.driverHeading = driver.currentHeading;
    del.driverSpeedKmph = driver.currentSpeedKmph;
    del.status = 'DRIVER_ASSIGNED';
    del.updatedAt = nowIso;
    del.timeline.push({
      stage: 'DRIVER_ASSIGNED',
      timestamp: nowIso,
      label: `Driver Assigned (${driver.fullName} • ${driver.vehicleRegNumber})`,
      completed: true,
    });

    // Mark winning offer & expire sibling offers atomically
    for (const o of db.dispatchOffers) {
      if (o.deliveryId === deliveryId) {
        if (o.driverId === driverUserId) {
          o.status = 'ACCEPTED';
          o.respondedAt = nowIso;
        } else if (o.status === 'OFFERED') {
          o.status = 'CANCELLED_TAKEN';
          o.respondedAt = nowIso;
        }
      }
    }

    return { success: true, status: 200, delivery: del };
  });

  if (!result.success || !result.delivery) {
    return { success: false, status: result.status, error: result.error || 'Dispatch claim failed.' };
  }

  if (result.rejectedAndShouldReassign) {
    dispatchDeliveryToDrivers(deliveryId, { expandRadius: true });
    return { success: true, delivery: result.delivery, message: 'Offer declined and reassigned.' };
  }

  publishRealtimeEvent({
    type: 'delivery:update',
    targetUserId: result.delivery.customerId,
    entityId: result.delivery.id,
    payload: result.delivery,
  });

  sendPlatformNotification({
    userId: result.delivery.customerId,
    title: `Driver Assigned — #${result.delivery.trackingNumber}`,
    message: `${result.delivery.driverName} (${result.delivery.driverVehicleNo}) is heading to your pickup.`,
    type: 'DELIVERY',
    actionUrl: `/tracking/${result.delivery.id}`,
    channels: ['IN_APP', 'SMS', 'PUSH'],
  });

  return { success: true, delivery: result.delivery, message: 'Delivery claimed successfully.' };
}
