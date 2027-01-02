import { mutatePlatformDb, readPlatformDb } from './platformStore';
import { haversineKm, parseDimensionsCm } from './pricingEngine';
import type {
  DeliveryAssignmentOffer,
  DriverPartnerRecord,
  DriverVehicleRecord,
  PlatformDeliveryRecord,
} from './platformTypes';
import { sendPlatformNotification } from './notificationService';
import { publishRealtimeEvent } from './realtimeHub';

export interface MatchedDriverCandidate {
  driver: DriverPartnerRecord;
  vehicle: DriverVehicleRecord;
  distanceFromPickupKm: number;
  score: number;
}

export interface DriverCompatibilityResult {
  eligible: boolean;
  vehicle: DriverVehicleRecord | null;
  needsVehicleSwitch: boolean;
  reason?: string;
}

const VEHICLE_SHORT_LABELS: Record<string, string> = {
  TWO_WHEELER: '2-Wheeler',
  THREE_WHEELER_AUTO: '3-Wheeler Auto',
  ELECTRIC_CARGO: 'Electric Cargo 3W',
  TATA_ACE_MINI_TRUCK: 'Tata Ace',
  PICKUP_8FT: 'Pickup 8ft',
  TEMPO_CLOSED: 'Closed Container 9ft',
  EICHER_14FT: 'Eicher 14ft Truck',
};

function getShortVehicleLabel(type?: string): string {
  if (!type) return 'Unknown Vehicle';
  return VEHICLE_SHORT_LABELS[type] || type.replace(/_/g, ' ');
}

function getSortedCargoDims(delivery: PlatformDeliveryRecord): number[] {
  return delivery.lengthCm && delivery.widthCm && delivery.heightCm
    ? [delivery.lengthCm, delivery.widthCm, delivery.heightCm].sort((a, b) => b - a)
    : (() => {
        const parsed = parseDimensionsCm(delivery.dimensions);
        return [parsed.lengthCm, parsed.widthCm, parsed.heightCm].sort((a, b) => b - a);
      })();
}

function vehicleFitsCargo(veh: DriverVehicleRecord, delivery: PlatformDeliveryRecord, cargoDims: number[]): 'OK' | 'TYPE' | 'WEIGHT' | 'DIMS' {
  if (veh.vehicleType !== delivery.vehicleType) return 'TYPE';
  if (veh.maxPayloadKg < delivery.packageWeightKg) return 'WEIGHT';
  const vSorted = [veh.maxLengthCm || 150, veh.maxWidthCm || 120, veh.maxHeightCm || 120].sort(
    (a, b) => b - a
  );
  if (cargoDims[0] > vSorted[0] || cargoDims[1] > vSorted[1] || cargoDims[2] > vSorted[2]) {
    return 'DIMS';
  }
  return 'OK';
}

export function getDriverCompatibility(
  driver: DriverPartnerRecord | null,
  delivery: PlatformDeliveryRecord,
  options?: { hasActiveTrip?: boolean; preferredVehicleId?: string }
): DriverCompatibilityResult {
  if (!driver) {
    return {
      eligible: false,
      vehicle: null,
      needsVehicleSwitch: false,
      reason: 'Sign in with a verified driver account to accept rides.',
    };
  }

  const claimableStages = ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'];
  if (delivery.driverId || !claimableStages.includes(delivery.status)) {
    return {
      eligible: false,
      vehicle: null,
      needsVehicleSwitch: false,
      reason:
        delivery.status === 'DELIVERED'
          ? 'Delivery already completed.'
          : delivery.status === 'CANCELLED'
          ? 'Delivery was cancelled.'
          : 'Booking already assigned to another driver.',
    };
  }

  if (driver.kycStatus !== 'APPROVED') {
    return {
      eligible: false,
      vehicle: null,
      needsVehicleSwitch: false,
      reason: `Driver KYC is ${driver.kycStatus}. Admin approval required.`,
    };
  }

  if (!driver.isOnline || !driver.isOnDuty) {
    return {
      eligible: false,
      vehicle: null,
      needsVehicleSwitch: false,
      reason: 'Switch Online & On-Duty to accept rides.',
    };
  }

  if (options?.hasActiveTrip) {
    return {
      eligible: false,
      vehicle: null,
      needsVehicleSwitch: false,
      reason: 'Complete your active trip first.',
    };
  }

  const allVehicles = driver.vehicles || [];
  const approvedVehicles = allVehicles.filter(v => v.kycStatus === 'APPROVED');
  if (approvedVehicles.length === 0) {
    const pendingSameType = allVehicles.find(v => v.vehicleType === delivery.vehicleType);
    return {
      eligible: false,
      vehicle: null,
      needsVehicleSwitch: false,
      reason: pendingSameType
        ? `Your ${getShortVehicleLabel(pendingSameType.vehicleType)} KYC is ${pendingSameType.kycStatus}.`
        : 'No admin-approved vehicle registered on your profile.',
    };
  }

  const cargoDims = getSortedCargoDims(delivery);
  const sortedApproved = [...approvedVehicles].sort((a, b) => {
    if (options?.preferredVehicleId) {
      if (a.id === options.preferredVehicleId) return -1;
      if (b.id === options.preferredVehicleId) return 1;
    }
    const aActive = a.id === driver.activeVehicleId ? 0 : 1;
    const bActive = b.id === driver.activeVehicleId ? 0 : 1;
    return aActive - bActive;
  });

  for (const veh of sortedApproved) {
    if (vehicleFitsCargo(veh, delivery, cargoDims) === 'OK') {
      return {
        eligible: true,
        vehicle: veh,
        needsVehicleSwitch: veh.id !== driver.activeVehicleId,
      };
    }
  }

  // Provide the most specific incompatibility reason
  const reqLabel = getShortVehicleLabel(delivery.vehicleType);
  const approvedSameType = approvedVehicles.find(v => v.vehicleType === delivery.vehicleType);
  if (approvedSameType) {
    const fit = vehicleFitsCargo(approvedSameType, delivery, cargoDims);
    if (fit === 'WEIGHT') {
      return {
        eligible: false,
        vehicle: null,
        needsVehicleSwitch: false,
        reason: `Cargo ${delivery.packageWeightKg}kg exceeds your ${approvedSameType.maxPayloadKg}kg limit.`,
      };
    }
    if (fit === 'DIMS') {
      return {
        eligible: false,
        vehicle: null,
        needsVehicleSwitch: false,
        reason: `Cargo size (${delivery.dimensions}) exceeds your vehicle bay.`,
      };
    }
  }

  const unapprovedSameType = allVehicles.find(
    v => v.vehicleType === delivery.vehicleType && v.kycStatus !== 'APPROVED'
  );
  if (unapprovedSameType) {
    return {
      eligible: false,
      vehicle: null,
      needsVehicleSwitch: false,
      reason: `Your ${reqLabel} is awaiting approval (${unapprovedSameType.kycStatus}).`,
    };
  }

  const activeVeh = approvedVehicles.find(v => v.id === driver.activeVehicleId) || approvedVehicles[0];
  return {
    eligible: false,
    vehicle: null,
    needsVehicleSwitch: false,
    reason: `Requires ${reqLabel} (your vehicle: ${getShortVehicleLabel(activeVeh?.vehicleType || driver.vehicleType)}).`,
  };
}

export function findEligibleVehicleForDriver(
  driver: DriverPartnerRecord,
  delivery: PlatformDeliveryRecord,
  preferredVehicleId?: string
): DriverVehicleRecord | null {
  if (driver.kycStatus !== 'APPROVED') return null;
  const approvedVehicles = (driver.vehicles || []).filter(v => v.kycStatus === 'APPROVED');
  if (approvedVehicles.length === 0) return null;

  const cargoDims = getSortedCargoDims(delivery);

  // Prioritize preferred or driver's active vehicle first, otherwise any approved matching vehicle on driver profile
  const sortedCandidates = [...approvedVehicles].sort((a, b) => {
    if (preferredVehicleId) {
      if (a.id === preferredVehicleId) return -1;
      if (b.id === preferredVehicleId) return 1;
    }
    const aActive = a.id === driver.activeVehicleId ? 0 : 1;
    const bActive = b.id === driver.activeVehicleId ? 0 : 1;
    return aActive - bActive;
  });

  for (const veh of sortedCandidates) {
    if (vehicleFitsCargo(veh, delivery, cargoDims) === 'OK') {
      return veh;
    }
  }
  return null;
}

export function sweepExpiredDispatchOffers(): string[] {
  const now = Date.now();
  const timedOutDeliveryIds = new Set<string>();
  mutatePlatformDb(db => {
    for (const offer of db.dispatchOffers) {
      if (offer.status === 'OFFERED' && new Date(offer.expiresAt).getTime() <= now) {
        offer.status = 'EXPIRED';
        offer.respondedAt = new Date(now).toISOString();
        timedOutDeliveryIds.add(offer.deliveryId);
      }
    }
  });

  for (const delId of timedOutDeliveryIds) {
    const del = readPlatformDb().deliveries.find(d => d.id === delId);
    if (del && !del.driverId && ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'].includes(del.status)) {
      dispatchDeliveryToDrivers(delId, { expandRadius: true });
    }
  }
  return Array.from(timedOutDeliveryIds);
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
    if (activeTripDriverIds.has(drv.userId)) continue;
    if (excludeDriverUserIds.includes(drv.userId)) continue;

    const matchedVehicle = findEligibleVehicleForDriver(drv, delivery);
    if (!matchedVehicle) continue;

    const dist = haversineKm(
      delivery.pickup.lat,
      delivery.pickup.lng,
      drv.currentLat,
      drv.currentLng
    );

    if (dist <= radiusKm) {
      const activeBonus = matchedVehicle.id === drv.activeVehicleId ? 0 : 1.0;
      const score = dist + activeBonus - drv.rating * 0.4;
      candidates.push({
        driver: drv,
        vehicle: matchedVehicle,
        distanceFromPickupKm: Math.round(dist * 10) / 10,
        score,
      });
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
  vehicleId?: string;
}):
  | { success: true; delivery: PlatformDeliveryRecord; message: string }
  | { success: false; status: number; error: string } {
  const { deliveryId, driverUserId, decision, offerId, vehicleId } = params;
  const nowIso = new Date().toISOString();

  const result = mutatePlatformDb<{
    success: boolean;
    status: number;
    error?: string;
    delivery?: PlatformDeliveryRecord;
    rejectedAndShouldReassign?: boolean;
    siblingDriverIdsToNotify?: string[];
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

    if (del.status === 'DELIVERED' || del.status === 'CANCELLED') {
      return {
        success: false,
        status: 409,
        error: `Cannot ${decision.toLowerCase()} a ${del.status === 'DELIVERED' ? 'completed' : 'cancelled'} delivery.`,
      };
    }

    const offer = offerId
      ? db.dispatchOffers.find(o => o.id === offerId && o.driverId === driverUserId)
      : db.dispatchOffers.find(o => o.deliveryId === deliveryId && o.driverId === driverUserId && o.status === 'OFFERED');

    if (decision === 'REJECT') {
      if (del.driverId && del.driverId !== driverUserId) {
        return { success: false, status: 409, error: 'Delivery is already assigned to another driver.' };
      }
      if (offer) {
        offer.status = 'REJECTED';
        offer.respondedAt = nowIso;
      } else {
        db.dispatchOffers.unshift({
          id: `off_rej_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          deliveryId,
          driverId: driverUserId,
          driverName: driver.fullName,
          status: 'REJECTED',
          distanceKm: 0,
          offeredFare: del.pricing.driverEarning,
          expiresAt: nowIso,
          respondedAt: nowIso,
          createdAt: nowIso,
        });
      }
      return { success: true, status: 200, delivery: del, rejectedAndShouldReassign: true };
    }

    // ACCEPT path — atomic race-condition guard!
    if (!driver.isOnline || !driver.isOnDuty) {
      return { success: false, status: 400, error: 'Switch Online & On-Duty before accepting deliveries.' };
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

    const compat = getDriverCompatibility(driver, del, {
      hasActiveTrip: false,
      preferredVehicleId: vehicleId,
    });
    const eligibleVehicle =
      compat.eligible && compat.vehicle
        ? vehicleId && compat.vehicle.id !== vehicleId
          ? null
          : compat.vehicle
        : null;
    if (!eligibleVehicle) {
      return {
        success: false,
        status: 403,
        error:
          compat.reason ||
          `No admin-approved ${del.vehicleType} vehicle on your account fits ${del.packageWeightKg}kg / ${del.dimensions}.`,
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

    // Atomically activate the matched approved vehicle on the driver profile if needed
    if (driver.activeVehicleId !== eligibleVehicle.id) {
      driver.activeVehicleId = eligibleVehicle.id;
      driver.vehicleType = eligibleVehicle.vehicleType;
      driver.vehicleModel = eligibleVehicle.vehicleModel;
      driver.vehicleRegNumber = eligibleVehicle.regNumber;
      driver.maxPayloadKg = eligibleVehicle.maxPayloadKg;
      for (const v of driver.vehicles || []) {
        v.isActive = v.id === eligibleVehicle.id;
      }
      driver.updatedAt = nowIso;
    }

    // Atomic assignment using matched verified vehicle
    del.driverId = driver.userId;
    del.driverName = driver.fullName;
    del.driverPhone = driver.phone;
    del.driverAvatar = driver.avatarUrl;
    del.driverVehicleId = eligibleVehicle.id;
    del.driverVehicleModel = eligibleVehicle.vehicleModel;
    del.driverVehicleNo = eligibleVehicle.regNumber;
    del.driverRating = driver.rating;
    if (Number.isFinite(driver.currentLat) && Number.isFinite(driver.currentLng)) {
      del.driverLat = driver.currentLat;
      del.driverLng = driver.currentLng;
    }
    del.driverHeading = driver.currentHeading;
    del.driverSpeedKmph = driver.currentSpeedKmph;
    del.status = 'DRIVER_ASSIGNED';
    del.updatedAt = nowIso;
    del.timeline.push({
      stage: 'DRIVER_ASSIGNED',
      timestamp: nowIso,
      label: `Driver Assigned (${driver.fullName} • ${eligibleVehicle.vehicleModel} • ${eligibleVehicle.regNumber})`,
      completed: true,
    });

    const siblingDriverIdsToNotify: string[] = [];
    // Mark winning offer & expire sibling offers atomically
    for (const o of db.dispatchOffers) {
      if (o.deliveryId === deliveryId) {
        if (o.driverId === driverUserId) {
          o.status = 'ACCEPTED';
          o.respondedAt = nowIso;
        } else if (o.status === 'OFFERED') {
          o.status = 'CANCELLED_TAKEN';
          o.respondedAt = nowIso;
          siblingDriverIdsToNotify.push(o.driverId);
        }
      }
    }

    return { success: true, status: 200, delivery: del, siblingDriverIdsToNotify };
  });

  if (!result.success || !result.delivery) {
    return { success: false, status: result.status, error: result.error || 'Dispatch claim failed.' };
  }

  if (result.rejectedAndShouldReassign) {
    dispatchDeliveryToDrivers(deliveryId, { expandRadius: true });
    publishRealtimeEvent({
      type: 'delivery:update',
      targetUserId: result.delivery.customerId,
      entityId: result.delivery.id,
      payload: { deliveryId: result.delivery.id, status: result.delivery.status },
    });
    return { success: true, delivery: result.delivery, message: 'Offer declined and returned to eligible driver pool.' };
  }

  publishRealtimeEvent({
    type: 'delivery:update',
    targetUserId: result.delivery.customerId,
    entityId: result.delivery.id,
    payload: result.delivery,
  });
  publishRealtimeEvent({
    type: 'delivery:update',
    targetUserId: driverUserId,
    entityId: result.delivery.id,
    payload: result.delivery,
  });

  sendPlatformNotification({
    userId: result.delivery.customerId,
    title: `Driver Assigned — #${result.delivery.trackingNumber}`,
    message: `${result.delivery.driverName} (${result.delivery.driverVehicleModel || result.delivery.vehicleName} • ${result.delivery.driverVehicleNo}) is heading to your pickup.`,
    type: 'DELIVERY',
    actionUrl: `/tracking/${result.delivery.id}`,
    channels: ['IN_APP', 'SMS', 'PUSH'],
  });

  // Notify sibling drivers that the offer was claimed by another partner
  for (const sibId of (result as any).siblingDriverIdsToNotify || []) {
    publishRealtimeEvent({
      type: 'delivery:update',
      targetUserId: sibId,
      entityId: deliveryId,
      payload: { deliveryId, status: 'CANCELLED_TAKEN' },
    });
  }

  // If tied to a Marketplace Order, also notify the seller
  if (result.delivery.linkedOrderId) {
    const linkedOrder = readPlatformDb().orders.find(o => o.id === result.delivery!.linkedOrderId);
    if (linkedOrder) {
      sendPlatformNotification({
        userId: linkedOrder.sellerId,
        title: `Driver Assigned for Order #${linkedOrder.orderNumber}`,
        message: `${result.delivery.driverName} (${result.delivery.driverVehicleNo}) is coming to pick up "${linkedOrder.listingTitle}".`,
        type: 'ORDER',
        actionUrl: `/tracking/${result.delivery.id}`,
        channels: ['IN_APP', 'PUSH'],
      });
    }
  }

  return { success: true, delivery: result.delivery, message: 'Delivery claimed successfully.' };
}
