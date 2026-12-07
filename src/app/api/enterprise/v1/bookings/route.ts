import { NextResponse } from 'next/server';
import { generateNumericOtp, sha256 } from '@/lib/server/cryptoUtils';
import { dispatchDeliveryToDrivers } from '@/lib/server/dispatchEngine';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { PlatformDeliveryRecord } from '@/lib/server/platformTypes';
import { calculateDynamicFareQuote } from '@/lib/server/pricingEngine';
import { checkRateLimit } from '@/lib/server/rateLimit';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

function authenticateEnterpriseKey(request: Request) {
  const rawKey = request.headers.get('x-portex-api-key') || '';
  if (!rawKey) return null;
  const keyHash = sha256(rawKey.trim());
  const db = readPlatformDb();
  const keyRec = db.enterpriseApiKeys.find(k => k.keyHash === keyHash && k.isActive);
  if (!keyRec) return null;
  const account = db.businessAccounts.find(b => b.id === keyRec.businessAccountId) || null;
  const user = db.users.find(u => u.id === keyRec.userId) || null;
  return { keyRec, account, user };
}

export async function GET(request: Request) {
  await syncPlatformDbFromCloud();
  const auth = authenticateEnterpriseKey(request);
  if (!auth) {
    return NextResponse.json(
      { success: false, error: 'Invalid or missing x-portex-api-key header.' },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`ent_api:${auth.keyRec.id}`, auth.keyRec.rateLimitPerMin || 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: `API rate limit exceeded. Retry in ${rl.resetAfterSeconds}s.` },
      { status: 429 }
    );
  }

  mutatePlatformDb(db => {
    const k = db.enterpriseApiKeys.find(x => x.id === auth.keyRec.id);
    if (k) {
      k.usageCount += 1;
      k.lastUsedAt = new Date().toISOString();
    }
  });

  const db = readPlatformDb();
  const shipments = db.deliveries.filter(
    d => d.customerId === auth.keyRec.userId || d.businessAccountId === auth.keyRec.businessAccountId
  );

  return NextResponse.json({
    success: true,
    company: auth.account?.companyName || 'Enterprise Partner',
    gstin: auth.account?.gstin,
    creditAvailable: auth.account ? auth.account.creditLimit - auth.account.usedCredit : 0,
    totalShipments: shipments.length,
    shipments: shipments.slice(0, 50).map(s => ({
      id: s.id,
      trackingNumber: s.trackingNumber,
      status: s.status,
      vehicleType: s.vehicleType,
      distanceKm: s.distanceKm,
      totalAmount: s.pricing.totalAmount,
      pickupAddress: s.pickup.address,
      dropAddress: s.drop.address,
      createdAt: s.createdAt,
    })),
  });
}

export async function POST(request: Request) {
  await syncPlatformDbFromCloud();
  const auth = authenticateEnterpriseKey(request);
  if (!auth || !auth.user) {
    return NextResponse.json(
      { success: false, error: 'Invalid or missing x-portex-api-key header.' },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`ent_api:${auth.keyRec.id}`, auth.keyRec.rateLimitPerMin || 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: `API rate limit exceeded. Retry in ${rl.resetAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const pickup = body.pickup || {};
    const drop = body.drop || {};
    if (!pickup.address || !drop.address) {
      return NextResponse.json(
        { success: false, error: 'pickup.address and drop.address are required.' },
        { status: 400 }
      );
    }

    const vehicleType = (body.vehicleType || 'TATA_ACE_MINI_TRUCK') as DeliveryVehicleType;
    const weightKg = Math.max(1, Number(body.weightKg) || 25);
    const quote = await calculateDynamicFareQuote({
      pickup: { lat: Number(pickup.lat) || 26.8467, lng: Number(pickup.lng) || 80.9462, city: pickup.city || 'Lucknow' },
      drop: { lat: Number(drop.lat) || 26.8854, lng: Number(drop.lng) || 80.9452, city: drop.city || 'Lucknow' },
      vehicleType,
      weightKg,
      userId: auth.user.id,
    });
    const chosen = quote.quotes.find(q => q.vehicle.type === vehicleType) || quote.selectedQuote;
    const nowIso = new Date().toISOString();
    const otpExpiry = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const pickupOtp = generateNumericOtp(4);
    const deliveryOtp = generateNumericOtp(4);
    const deliveryId = `del-api-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const trackingNumber = `PRTX-API-${Math.floor(1000 + Math.random() * 9000)}`;

    const booking: PlatformDeliveryRecord = {
      id: deliveryId,
      trackingNumber,
      customerId: auth.user.id,
      customerName: auth.account?.companyName || auth.user.fullName,
      customerPhone: auth.user.phone,
      businessAccountId: auth.keyRec.businessAccountId,
      vehicleType: chosen.vehicle.type,
      vehicleName: chosen.vehicle.name,
      status: 'BOOKING_CREATED',
      pickup: {
        address: String(pickup.address),
        city: String(pickup.city || 'Lucknow'),
        contactName: String(pickup.contactName || auth.account?.companyName || 'Warehouse'),
        contactPhone: String(pickup.contactPhone || auth.user.phone),
        lat: Number(pickup.lat) || 26.8467,
        lng: Number(pickup.lng) || 80.9462,
      },
      drop: {
        address: String(drop.address),
        city: String(drop.city || 'Lucknow'),
        contactName: String(drop.contactName || 'Receiver'),
        contactPhone: String(drop.contactPhone || auth.user.phone),
        lat: Number(drop.lat) || 26.8854,
        lng: Number(drop.lng) || 80.9452,
      },
      stops: [
        {
          id: `stp_${deliveryId}_0`,
          stopOrder: 0,
          stopType: 'PICKUP',
          address: String(pickup.address),
          lat: Number(pickup.lat) || 26.8467,
          lng: Number(pickup.lng) || 80.9462,
        },
        {
          id: `stp_${deliveryId}_1`,
          stopOrder: 1,
          stopType: 'DROP',
          address: String(drop.address),
          lat: Number(drop.lat) || 26.8854,
          lng: Number(drop.lng) || 80.9452,
        },
      ],
      packageType: String(body.packageType || 'API Freight Shipment'),
      packageCategory: String(body.packageCategory || 'Commercial Goods'),
      packageWeightKg: weightKg,
      dimensions: chosen.vehicle.dimensionsLabel,
      parcelPhotos: [],
      needLoadingHelper: Boolean(body.needLoadingHelper),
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
          label: `Created via Enterprise API (${auth.keyRec.name})`,
          completed: true,
        },
      ],
      locationHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    mutatePlatformDb(db => {
      db.deliveries.unshift(booking);
      const k = db.enterpriseApiKeys.find(x => x.id === auth.keyRec.id);
      if (k) {
        k.usageCount += 1;
        k.lastUsedAt = nowIso;
      }
      const biz = db.businessAccounts.find(b => b.id === auth.keyRec.businessAccountId);
      if (biz) {
        biz.usedCredit = Math.round((biz.usedCredit + chosen.pricing.totalAmount) * 100) / 100;
      }
    });

    dispatchDeliveryToDrivers(deliveryId);
    await flushPlatformDbToCloud();

    return NextResponse.json(
      {
        success: true,
        shipment: {
          id: booking.id,
          trackingNumber: booking.trackingNumber,
          status: booking.status,
          distanceKm: booking.distanceKm,
          pricing: booking.pricing,
          pickupOtp,
          deliveryOtp,
          trackingUrl: `/tracking/${booking.id}`,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
