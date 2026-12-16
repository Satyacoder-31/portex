import type { DeliveryVehicleType } from '@/types';
import { DEFAULT_VEHICLE_DIMENSIONS_CM, readPlatformDb } from './platformStore';
import type { FareBreakdown, PlatformCoupon, ShipmentItemRecord, VehicleCategoryConfig } from './platformTypes';
import { getOlaDirections } from './olaMaps/routingService';

export interface CargoDimensionsCm {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface ShipmentItemInput {
  name?: string;
  category?: string;
  description?: string;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  quantity?: number;
  isFragile?: boolean;
  specialInstructions?: string;
  photos?: string[];
}

export function parseDimensionsCm(raw?: string): CargoDimensionsCm {
  if (!raw || typeof raw !== 'string') {
    return { lengthCm: 30, widthCm: 25, heightCm: 20 };
  }
  const nums = raw.match(/\d+(?:\.\d+)?/g)?.map(Number).filter(n => Number.isFinite(n) && n > 0) || [];
  if (nums.length < 3) {
    return { lengthCm: 30, widthCm: 25, heightCm: 20 };
  }
  const isFeet = /\bft\b|feet|foot/i.test(raw);
  const factor = isFeet ? 30.48 : 1;
  return {
    lengthCm: Math.round(nums[0] * factor),
    widthCm: Math.round(nums[1] * factor),
    heightCm: Math.round(nums[2] * factor),
  };
}

export function computeCombinedCargoMetrics(params: {
  items?: ShipmentItemInput[];
  weightKg?: number;
  dimensions?: string | CargoDimensionsCm;
  packageQuantity?: number;
}): {
  combinedWeightKg: number;
  dimensionsCm: CargoDimensionsCm;
  dimensionsLabel: string;
  normalizedItems: ShipmentItemRecord[];
} {
  const { items, weightKg, dimensions, packageQuantity } = params;
  if (Array.isArray(items) && items.length > 0) {
    let totalWeight = 0;
    let maxL = 0;
    let maxW = 0;
    let totalStackedH = 0;
    const normalizedItems: ShipmentItemRecord[] = items.map((item, idx) => {
      const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
      const w = Math.max(0.1, Number(item.weightKg) || 1);
      const l = Math.max(1, Math.round(Number(item.lengthCm) || 30));
      const wi = Math.max(1, Math.round(Number(item.widthCm) || 20));
      const h = Math.max(1, Math.round(Number(item.heightCm) || 15));
      totalWeight += w * qty;
      maxL = Math.max(maxL, l);
      maxW = Math.max(maxW, wi);
      totalStackedH += h * qty;
      return {
        id: `itm_${Date.now()}_${idx}`,
        name: String(item.name || `Item ${idx + 1}`).trim(),
        category: String(item.category || 'General Goods').trim(),
        description: item.description ? String(item.description).trim() : undefined,
        weightKg: Math.round(w * 100) / 100,
        lengthCm: l,
        widthCm: wi,
        heightCm: h,
        quantity: qty,
        isFragile: Boolean(item.isFragile),
        specialInstructions: item.specialInstructions ? String(item.specialInstructions).trim() : undefined,
        photos: Array.isArray(item.photos) ? item.photos.slice(0, 4) : [],
      };
    });
    const combinedWeightKg = Math.round(Math.max(0.5, totalWeight) * 100) / 100;
    // Cap stacked height heuristically if multiple small items can sit side by side up to 2x footprint
    const effectiveH = Math.round(totalStackedH);
    const dims = { lengthCm: maxL, widthCm: maxW, heightCm: effectiveH };
    return {
      combinedWeightKg,
      dimensionsCm: dims,
      dimensionsLabel: `${dims.lengthCm} x ${dims.widthCm} x ${dims.heightCm} cm`,
      normalizedItems,
    };
  }

  const parsed = typeof dimensions === 'object' && dimensions !== null
    ? {
        lengthCm: Math.max(1, Math.round(dimensions.lengthCm)),
        widthCm: Math.max(1, Math.round(dimensions.widthCm)),
        heightCm: Math.max(1, Math.round(dimensions.heightCm)),
      }
    : parseDimensionsCm(typeof dimensions === 'string' ? dimensions : undefined);

  const qty = Math.max(1, Math.round(Number(packageQuantity) || 1));
  const combinedWeightKg = Math.round(Math.max(0.5, Number(weightKg) || 10) * 100) / 100;
  const dims = qty > 1
    ? { lengthCm: parsed.lengthCm, widthCm: parsed.widthCm, heightCm: parsed.heightCm * qty }
    : parsed;

  return {
    combinedWeightKg,
    dimensionsCm: dims,
    dimensionsLabel: `${dims.lengthCm} x ${dims.widthCm} x ${dims.heightCm} cm`,
    normalizedItems: [],
  };
}

export function checkVehicleCompatibility(
  vehicle: VehicleCategoryConfig,
  weightKg: number,
  dims: CargoDimensionsCm
): {
  isCompatibleWeight: boolean;
  isCompatibleDimensions: boolean;
  isCompatible: boolean;
  compatibilityReason?: string;
} {
  const isCompatibleWeight = weightKg <= vehicle.maxPayloadKg;
  const fallbackDims = DEFAULT_VEHICLE_DIMENSIONS_CM[vehicle.type] || {
    maxLengthCm: 150,
    maxWidthCm: 120,
    maxHeightCm: 120,
  };
  const vSorted = [
    vehicle.maxLengthCm || fallbackDims.maxLengthCm,
    vehicle.maxWidthCm || fallbackDims.maxWidthCm,
    vehicle.maxHeightCm || fallbackDims.maxHeightCm,
  ].sort((a, b) => b - a);
  const cSorted = [dims.lengthCm, dims.widthCm, dims.heightCm].sort((a, b) => b - a);

  const isCompatibleDimensions =
    cSorted[0] <= vSorted[0] && cSorted[1] <= vSorted[1] && cSorted[2] <= vSorted[2];

  const isCompatible = isCompatibleWeight && isCompatibleDimensions;
  let compatibilityReason: string | undefined;
  if (!isCompatibleWeight) {
    compatibilityReason = `Weight ${weightKg}kg exceeds ${vehicle.maxPayloadKg}kg payload limit`;
  } else if (!isCompatibleDimensions) {
    compatibilityReason = `Dimensions ${dims.lengthCm}x${dims.widthCm}x${dims.heightCm}cm exceed ${vSorted.join('x')}cm bay`;
  }
  return { isCompatibleWeight, isCompatibleDimensions, isCompatible, compatibilityReason };
}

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
  dimensions?: string | CargoDimensionsCm;
  items?: ShipmentItemInput[];
  packageQuantity?: number;
  needLoadingHelper?: boolean;
  waitingMinutes?: number;
  promoCode?: string;
  userId?: string;
}

export interface VehicleFareQuoteItem {
  vehicle: VehicleCategoryConfig;
  isCompatibleWeight: boolean;
  isCompatibleDimensions: boolean;
  isCompatible: boolean;
  isRecommended: boolean;
  compatibilityReason?: string;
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
  combinedWeightKg: number;
  combinedDimensions: CargoDimensionsCm;
  combinedDimensionsLabel: string;
  recommendedVehicleType?: DeliveryVehicleType;
  noSuitableVehicle: boolean;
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

  const cargo = computeCombinedCargoMetrics({
    items: input.items,
    weightKg: input.weightKg,
    dimensions: input.dimensions,
    packageQuantity: input.packageQuantity,
  });

  // 4. Promo coupon lookup (validating expiry, usage limit & vehicle restriction)
  let appliedPromo: PlatformCoupon | null = null;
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

  const activeVehicles = db.vehicleCategories
    .filter(v => v.isAvailable)
    .sort((a, b) => a.maxPayloadKg - b.maxPayloadKg);

  const rawQuotes = activeVehicles.map(vehicle => {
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
      weightKg: cargo.combinedWeightKg,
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
    const compat = checkVehicleCompatibility(vehicle, cargo.combinedWeightKg, cargo.dimensionsCm);
    return {
      vehicle,
      ...compat,
      isRecommended: false,
      pricing,
    };
  });

  const bestFit = rawQuotes.find(q => q.isCompatible);
  const quotes: VehicleFareQuoteItem[] = rawQuotes.map(q => ({
    ...q,
    isRecommended: Boolean(bestFit && bestFit.vehicle.type === q.vehicle.type),
  }));

  const preferred =
    quotes.find(q => q.vehicle.type === input.vehicleType && q.isCompatible) ||
    quotes.find(q => q.vehicle.type === input.vehicleType) ||
    bestFit ||
    quotes[quotes.length - 1];

  if (appliedPromo && preferred && preferred.pricing.promoDiscount === 0) {
    const isVehicleRestricted =
      Array.isArray(appliedPromo.eligibleVehicleTypes) &&
      appliedPromo.eligibleVehicleTypes.length > 0 &&
      !appliedPromo.eligibleVehicleTypes.includes(preferred.vehicle.type);

    if (isVehicleRestricted) {
      const eligibleNames = (appliedPromo.eligibleVehicleTypes || [])
        .map(t => db.vehicleCategories.find(v => v.type === t)?.name || t.replace(/_/g, ' '))
        .join(', ');
      promoError = `Promo "${appliedPromo.code}" applies only to ${eligibleNames} (not ${preferred.vehicle.name}).`;
    } else {
      const preDiscountFare =
        preferred.pricing.baseFare +
        preferred.pricing.distanceFare +
        preferred.pricing.weightSurcharge +
        preferred.pricing.loadingCharge +
        preferred.pricing.waitingCharge +
        preferred.pricing.multiStopCharge +
        preferred.pricing.tollCharge +
        preferred.pricing.peakSurcharge;
      promoError = `Promo "${appliedPromo.code}" requires minimum fare ₹${appliedPromo.minOrderAmount} on ${preferred.vehicle.name} (current fare ₹${Math.round(preDiscountFare)}).`;
    }
    appliedPromoCode = undefined;
  }

  return {
    distanceKm,
    durationMins,
    routeSource,
    polylineCoordinates,
    appliedPeakMultiplier: effectivePeakMultiplier,
    pricingVersion: db.settings.pricingVersion || 1,
    appliedPromoCode,
    promoError,
    combinedWeightKg: cargo.combinedWeightKg,
    combinedDimensions: cargo.dimensionsCm,
    combinedDimensionsLabel: cargo.dimensionsLabel,
    recommendedVehicleType: bestFit?.vehicle.type,
    noSuitableVehicle: !bestFit,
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
