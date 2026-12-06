import type { DeliveryVehicleType } from '@/types';
import { readPlatformDb } from './platformStore';
import type { FareBreakdown, VehicleCategoryConfig } from './platformTypes';
import { getOlaDirections } from './olaMaps/routingService';

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface FareQuoteInput {
  pickup: { lat: number; lng: number; city?: string };
  drop: { lat: number; lng: number; city?: string };
  waypoints?: Array<{ lat: number; lng: number }>;
  vehicleType?: DeliveryVehicleType;
  weightKg: number;
  needLoadingHelper?: boolean;
  waitingMinutes?: number;
  promoCode?: string;
  userId?: string;
}

export interface VehicleFareQuoteItem {
  vehicle: VehicleCategoryConfig;
  isCompatibleWeight: boolean;
  pricing: FareBreakdown;
}

export interface DynamicQuoteResult {
  distanceKm: number;
  durationMins: number;
  routeSource: 'OLA_MAPS' | 'HAVERSINE_FALLBACK';
  polylineCoordinates: [number, number][];
  appliedPeakMultiplier: number;
  pricingVersion: number;
  appliedPromoCode?: string;
  promoError?: string;
  quotes: VehicleFareQuoteItem[];
  selectedQuote: VehicleFareQuoteItem;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeVehicleBreakdown(params: {
  vehicle: VehicleCategoryConfig;
  distanceKm: number;
  durationMins: number;
  weightKg: number;
  waypointCount: number;
  needLoadingHelper: boolean;
  waitingMinutes: number;
  peakMultiplier: number;
  gstRatePercent: number;
  commissionPercent: number;
  multiStopFeePerStop: number;
  waitingFreeMinutes: number;
  membershipDiscountPct: number;
  promo?: { discountType: 'PERCENT' | 'FLAT'; discountValue: number; maxDiscount?: number; minOrderAmount: number } | null;
}): FareBreakdown {
  const {
    vehicle,
    distanceKm,
    durationMins,
    weightKg,
    waypointCount,
    needLoadingHelper,
    waitingMinutes,
    peakMultiplier,
    gstRatePercent,
    commissionPercent,
    multiStopFeePerStop,
    waitingFreeMinutes,
    membershipDiscountPct,
    promo,
  } = params;

  const baseFare = round2(vehicle.baseFare);
  const rawDistanceFare = round2(Math.max(distanceKm, 0.5) * vehicle.perKmRate);
  const distanceFare = Math.max(rawDistanceFare, Math.max(0, round2(vehicle.minimumFare - baseFare)));

  const extraKg = Math.max(0, weightKg - vehicle.freeWeightKg);
  const weightSurcharge = round2(extraKg * vehicle.extraWeightChargePerKg);
  const loadingCharge = needLoadingHelper ? round2(vehicle.loadingCharge) : 0;
  const billableWaitMins = Math.max(0, waitingMinutes - waitingFreeMinutes);
  const waitingCharge = round2(billableWaitMins * vehicle.waitingChargePerMin);
  const multiStopCharge = round2(Math.max(0, waypointCount) * multiStopFeePerStop);

  // Toll estimation for longer commercial highway legs (>25 km)
  const tollCharge = distanceKm >= 25 ? (vehicle.maxPayloadKg >= 750 ? 90 : 35) : 0;

  const prePeak = baseFare + distanceFare + weightSurcharge + loadingCharge + waitingCharge + multiStopCharge + tollCharge;
  const peakSurcharge = peakMultiplier > 1 ? round2(prePeak * (peakMultiplier - 1)) : 0;
  const preDiscount = prePeak + peakSurcharge;

  const membershipDiscount = membershipDiscountPct > 0 ? round2((preDiscount * membershipDiscountPct) / 100) : 0;

  let promoDiscount = 0;
  if (promo && preDiscount >= promo.minOrderAmount) {
    if (promo.discountType === 'FLAT') {
      promoDiscount = Math.min(promo.discountValue, preDiscount - membershipDiscount);
    } else {
      const pctAmt = (preDiscount * promo.discountValue) / 100;
      promoDiscount = promo.maxDiscount ? Math.min(pctAmt, promo.maxDiscount) : pctAmt;
    }
    promoDiscount = round2(Math.max(0, promoDiscount));
  }

  const subtotal = round2(Math.max(vehicle.minimumFare * 0.5, preDiscount - membershipDiscount - promoDiscount));
  const gstAmount = round2((subtotal * gstRatePercent) / 100);
  const totalAmount = round2(subtotal + gstAmount);

  const platformCommission = round2((subtotal * commissionPercent) / 100);
  const driverEarning = round2(Math.max(0, subtotal - platformCommission));

  return {
    baseFare,
    distanceFare,
    weightSurcharge,
    loadingCharge,
    waitingCharge,
    multiStopCharge,
    tollCharge,
    peakSurcharge,
    membershipDiscount,
    promoDiscount,
    subtotal,
    gstPercent: gstRatePercent,
    gstAmount,
    totalAmount,
    driverEarning,
    platformCommission,
    estimatedEtaMins: Math.max(8, Math.round(durationMins)),
    driverArrivalMins: vehicle.etaBaseMinutes,
  };
}

export async function calculateDynamicFareQuote(input: FareQuoteInput): Promise<DynamicQuoteResult> {
  const db = readPlatformDb();
  const waypoints = (input.waypoints || []).filter(w => Number.isFinite(w.lat) && Number.isFinite(w.lng));

  // 1. Compute real road distance & polyline via Ola Maps Directions API
  let distanceKm = 0;
  let durationMins = 0;
  let routeSource: 'OLA_MAPS' | 'HAVERSINE_FALLBACK' = 'HAVERSINE_FALLBACK';
  let polylineCoordinates: [number, number][] = [
    [input.pickup.lng, input.pickup.lat],
    ...waypoints.map(w => [w.lng, w.lat] as [number, number]),
    [input.drop.lng, input.drop.lat],
  ];

  try {
    const mode = input.vehicleType === 'TWO_WHEELER' ? 'bike' : 'driving';
    const res = await getOlaDirections({
      origin: [input.pickup.lng, input.pickup.lat],
      destination: [input.drop.lng, input.drop.lat],
      waypoints: waypoints.map(w => [w.lng, w.lat]),
      mode,
      alternatives: false,
    });
    if (res.ok && res.routes.length > 0) {
      const best = res.routes[0];
      distanceKm = Math.max(0.5, round2(best.distanceMeters / 1000));
      durationMins = Math.max(5, Math.round(best.durationSeconds / 60));
      routeSource = 'OLA_MAPS';
      if (best.coordinates.length >= 2) {
        polylineCoordinates = best.coordinates;
      }
    }
  } catch {
    // Fallback computed below
  }

  if (distanceKm === 0) {
    const chain = [
      { lat: input.pickup.lat, lng: input.pickup.lng },
      ...waypoints,
      { lat: input.drop.lat, lng: input.drop.lng },
    ];
    let totalStraight = 0;
    for (let i = 0; i < chain.length - 1; i++) {
      totalStraight += haversineKm(chain[i].lat, chain[i].lng, chain[i + 1].lat, chain[i + 1].lng);
    }
    // Urban road detour factor ~1.32x
    distanceKm = Math.max(1.0, round2(totalStraight * 1.32));
    durationMins = Math.max(8, Math.round((distanceKm / 24) * 60));
  }

  // 2. Determine service area peak multiplier
  const area = db.serviceAreas.find(
    a =>
      a.isActive &&
      (input.pickup.city?.toLowerCase() === a.city.toLowerCase() ||
        haversineKm(input.pickup.lat, input.pickup.lng, a.centerLat, a.centerLng) <= a.radiusKm)
  );
  const peakMultiplier = area?.peakMultiplier || 1.0;

  // 3. Membership discount lookup
  let membershipDiscountPct = 0;
  if (input.userId) {
    const sub = db.userSubscriptions.find(
      s => s.userId === input.userId && s.status === 'ACTIVE' && new Date(s.expiresAt).getTime() > Date.now()
    );
    if (sub) {
      const plan = db.subscriptionPlans.find(p => p.code === sub.planCode);
      membershipDiscountPct = plan?.deliveryDiscountPct || 0;
    }
  }

  // 4. Promo coupon lookup (validating expiry, usage limit & vehicle restriction)
  let appliedPromo: PlatformDatabaseCoupon | null = null;
  let promoError: string | undefined;
  let appliedPromoCode: string | undefined;

  if (input.promoCode && input.promoCode.trim()) {
    const code = input.promoCode.trim().toUpperCase();
    const match = db.coupons.find(c => c.code === code && c.isActive);
    if (!match) {
      promoError = `Promo code "${code}" is invalid or inactive.`;
    } else if (match.expiresAt && new Date(match.expiresAt).getTime() < Date.now()) {
      promoError = `Promo code "${code}" has expired.`;
    } else if (typeof match.usageLimit === 'number' && match.usedCount >= match.usageLimit) {
      promoError = `Promo code "${code}" has reached its redemption limit.`;
    } else {
      appliedPromo = match;
      appliedPromoCode = match.code;
    }
  }

  // Optional night surcharge (23:00 - 05:00 IST) when enabled by Admin
  const hourIst = (new Date().getUTCHours() + 5) % 24;
  const nightMultiplier =
    db.settings.nightHoursEnabled && (hourIst >= 23 || hourIst < 5)
      ? 1 + (db.settings.nightSurchargePercent || 0) / 100
      : 1;
  const effectivePeakMultiplier = round2(peakMultiplier * nightMultiplier);

  const activeVehicles = db.vehicleCategories.filter(v => v.isAvailable);
  const quotes: VehicleFareQuoteItem[] = activeVehicles.map(vehicle => {
    const vDuration = routeSource === 'OLA_MAPS' ? durationMins : Math.max(6, Math.round((distanceKm / vehicle.avgSpeedKmph) * 60));
    const promoEligibleForVehicle =
      appliedPromo &&
      (!appliedPromo.eligibleVehicleTypes ||
        appliedPromo.eligibleVehicleTypes.length === 0 ||
        appliedPromo.eligibleVehicleTypes.includes(vehicle.type))
        ? appliedPromo
        : null;

    const pricing = computeVehicleBreakdown({
      vehicle,
      distanceKm,
      durationMins: vDuration,
      weightKg: input.weightKg,
      waypointCount: waypoints.length,
      needLoadingHelper: Boolean(input.needLoadingHelper),
      waitingMinutes: input.waitingMinutes || 0,
      peakMultiplier: effectivePeakMultiplier,
      gstRatePercent: db.settings.gstRatePercent,
      commissionPercent: db.settings.deliveryCommissionPercent,
      multiStopFeePerStop: db.settings.multiStopFeePerStop,
      waitingFreeMinutes: db.settings.waitingFreeMinutes,
      membershipDiscountPct,
      promo: promoEligibleForVehicle,
    });
    return {
      vehicle,
      isCompatibleWeight: input.weightKg <= vehicle.maxPayloadKg,
      pricing,
    };
  });

  if (appliedPromo && quotes.length > 0 && quotes.every(q => q.pricing.promoDiscount === 0)) {
    promoError = `Promo "${appliedPromo.code}" requires minimum order ₹${appliedPromo.minOrderAmount} on eligible vehicles.`;
  }

  const preferred =
    quotes.find(q => q.vehicle.type === input.vehicleType && q.isCompatibleWeight) ||
    quotes.find(q => q.isCompatibleWeight) ||
    quotes[quotes.length - 1];

  return {
    distanceKm,
    durationMins,
    routeSource,
    polylineCoordinates,
    appliedPeakMultiplier: effectivePeakMultiplier,
    pricingVersion: db.settings.pricingVersion || 1,
    appliedPromoCode,
    promoError,
    quotes,
    selectedQuote: preferred,
  };
}

type PlatformDatabaseCoupon = {
  code: string;
  discountType: 'PERCENT' | 'FLAT';
  discountValue: number;
  maxDiscount?: number;
  minOrderAmount: number;
  eligibleVehicleTypes?: DeliveryVehicleType[];
};
