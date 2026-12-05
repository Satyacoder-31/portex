import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { generateNumericOtp, sha256 } from '@/lib/server/cryptoUtils';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { dispatchDeliveryToDrivers } from '@/lib/server/dispatchEngine';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import {
  captureAndReconcilePayment,
  createPaymentOrder,
  releaseOrderEscrowSettlement,
} from '@/lib/server/paymentService';
import { mutatePlatformDb, readPlatformDb } from '@/lib/server/platformStore';
import type {
  PlatformDeliveryRecord,
  PlatformOrderRecord,
} from '@/lib/server/platformTypes';
import { calculateDynamicFareQuote } from '@/lib/server/pricingEngine';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = readPlatformDb();
  const isAdmin = auth.user.role === 'ADMIN';
  const orders = isAdmin
    ? db.orders
    : db.orders.filter(o => o.buyerId === auth.user.id || o.sellerId === auth.user.id);

  return NextResponse.json({ success: true, orders });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const listingId = String(body.listingId || '');
    const dropAddress = String(body.dropAddress || '').trim();
    const dropLat = Number(body.dropLat) || 26.8854;
    const dropLng = Number(body.dropLng) || 80.9452;
    const paymentMethod = String(body.paymentMethod || 'RAZORPAY_UPI');

    if (!listingId || !dropAddress) {
      return NextResponse.json(
        { success: false, error: 'listingId and delivery dropAddress are required.' },
        { status: 400 }
      );
    }

    const dbSnap = readPlatformDb();
    const listing = dbSnap.listings.find(l => l.id === listingId);
    if (!listing) {
      return NextResponse.json({ success: false, error: 'Listing not found.' }, { status: 404 });
    }
    if (listing.status !== 'ACTIVE' && listing.status !== 'RESERVED') {
      return NextResponse.json({ success: false, error: 'Listing is no longer available.' }, { status: 409 });
    }

    const vehicleType = body.vehicleType || listing.recommendedVehicle || 'TATA_ACE_MINI_TRUCK';
    const quote = await calculateDynamicFareQuote({
      pickup: {
        lat: listing.location.lat,
        lng: listing.location.lng,
        city: listing.location.city,
      },
      drop: { lat: dropLat, lng: dropLng, city: listing.location.city },
      vehicleType,
      weightKg: listing.weightKg || 10,
      needLoadingHelper: Boolean(body.needLoadingHelper),
      userId: auth.user.id,
    });

    const deliveryFee = quote.selectedQuote.pricing.totalAmount;
    const platformFee = Math.round(listing.price * (dbSnap.settings.platformFeePercent / 100) * 100) / 100;
    const totalAmount = Math.round((listing.price + deliveryFee + platformFee) * 100) / 100;

    const nowIso = new Date().toISOString();
    const otpExp = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const pickupOtp = generateNumericOtp(4);
    const deliveryOtp = generateNumericOtp(4);

    const orderId = `ord_${Date.now()}`;
    const deliveryId = `del_ord_${Date.now()}`;
    const trackingNumber = `PRTX-${Math.floor(10000 + Math.random() * 90000)}-MKT`;

    const order: PlatformOrderRecord = {
      id: orderId,
      orderNumber: `MKT-${Math.floor(100000 + Math.random() * 899999)}`,
      buyerId: auth.user.id,
      buyerName: auth.user.fullName,
      sellerId: listing.sellerId,
      sellerName: listing.sellerName,
      listingId: listing.id,
      listingTitle: listing.title,
      listingImage: listing.images[0] || '',
      productPrice: listing.price,
      deliveryFee,
      platformFee,
      taxAmount: quote.selectedQuote.pricing.gstAmount,
      totalAmount,
      paymentMethod,
      paymentStatus: 'PENDING',
      escrowStatus: 'NONE',
      deliveryId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const linkedDelivery: PlatformDeliveryRecord = {
      id: deliveryId,
      trackingNumber,
      customerId: auth.user.id,
      customerName: auth.user.fullName,
      customerPhone: auth.user.phone,
      vehicleType,
      vehicleName: quote.selectedQuote.vehicle.name,
      status: 'SEARCHING_FOR_DRIVER',
      pickup: {
        address: listing.location.address,
        city: listing.location.city,
        contactName: listing.sellerName,
        contactPhone: listing.sellerPhone,
        lat: listing.location.lat,
        lng: listing.location.lng,
      },
      drop: {
        address: dropAddress,
        city: String(body.dropCity || listing.location.city),
        contactName: auth.user.fullName,
        contactPhone: auth.user.phone,
        lat: dropLat,
        lng: dropLng,
      },
      stops: [
        {
          id: `stp_${Date.now()}_0`,
          stopOrder: 0,
          stopType: 'PICKUP',
          address: listing.location.address,
          lat: listing.location.lat,
          lng: listing.location.lng,
          contactName: listing.sellerName,
          contactPhone: listing.sellerPhone,
        },
        {
          id: `stp_${Date.now()}_1`,
          stopOrder: 1,
          stopType: 'DROP',
          address: dropAddress,
          lat: dropLat,
          lng: dropLng,
          contactName: auth.user.fullName,
          contactPhone: auth.user.phone,
        },
      ],
      packageType: `Marketplace Order: ${listing.title}`,
      packageCategory: listing.category,
      packageWeightKg: listing.weightKg || 10,
      dimensions: listing.dimensions || quote.selectedQuote.vehicle.dimensionsLabel,
      parcelPhotos: listing.images.slice(0, 2),
      specialInstructions: `Seller pickup for Order #${order.orderNumber}. Escrow protected handover.`,
      needLoadingHelper: Boolean(body.needLoadingHelper),
      distanceKm: quote.distanceKm,
      durationMins: quote.selectedQuote.pricing.estimatedEtaMins,
      routeSource: quote.routeSource,
      pricing: quote.selectedQuote.pricing,
      paymentMethod,
      paymentStatus: 'PAID',
      dispatchRadiusKm: 12,
      dispatchAttempts: 0,
      otps: {
        pickup: {
          otpType: 'PICKUP',
          otpHash: sha256(pickupOtp),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: otpExp,
          customerPreviewCode: pickupOtp,
        },
        delivery: {
          otpType: 'DELIVERY',
          otpHash: sha256(deliveryOtp),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: otpExp,
          customerPreviewCode: deliveryOtp,
        },
      },
      timeline: [
        {
          stage: 'BOOKING_CREATED',
          timestamp: nowIso,
          label: `Order #${order.orderNumber} Confirmed & Auto-Logistics Dispatched`,
          completed: true,
        },
      ],
      locationHistory: [],
      linkedOrderId: orderId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    mutatePlatformDb(db => {
      db.orders.unshift(order);
      db.deliveries.unshift(linkedDelivery);
      const l = db.listings.find(x => x.id === listingId);
      if (l) {
        l.status = 'SOLD';
        l.updatedAt = nowIso;
      }
    });

    const payOrder = await createPaymentOrder({
      userId: auth.user.id,
      entityType: 'ORDER',
      entityId: orderId,
      amountInr: totalAmount,
      method: paymentMethod,
    });

    if (body.confirmSandboxImmediate) {
      captureAndReconcilePayment({
        providerOrderId: payOrder.payment.providerOrderId,
        isSandboxConfirm: true,
      });
    }

    dispatchDeliveryToDrivers(deliveryId);

    sendPlatformNotification({
      userId: listing.sellerId,
      title: `New Escrow Order #${order.orderNumber}`,
      message: `${auth.user.fullName} purchased "${listing.title}". Pickup OTP for driver handover: ${pickupOtp}`,
      type: 'ORDER',
      actionUrl: `/tracking/${deliveryId}`,
      channels: ['IN_APP', 'EMAIL', 'SMS'],
    });

    sendPlatformNotification({
      userId: auth.user.id,
      title: `Order Confirmed #${order.orderNumber}`,
      message: `Delivery #${trackingNumber} dispatched. Delivery OTP: ${deliveryOtp}`,
      type: 'ORDER',
      actionUrl: `/tracking/${deliveryId}`,
      channels: ['IN_APP', 'SMS'],
    });

    const latestOrder = readPlatformDb().orders.find(o => o.id === orderId) || order;

    return NextResponse.json(
      {
        success: true,
        order: latestOrder,
        delivery: sanitizeDeliveryForViewer(linkedDelivery, auth.user),
        paymentOrder: payOrder,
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
    const orderId = String(body.orderId || '');
    const action = body.action;

    const order = readPlatformDb().orders.find(o => o.id === orderId);
    if (!order) {
      return NextResponse.json({ success: false, error: 'Order not found.' }, { status: 404 });
    }

    if (order.buyerId !== auth.user.id && auth.user.role !== 'ADMIN') {
      return NextResponse.json({ success: false, error: 'Forbidden.' }, { status: 403 });
    }

    if (action === 'confirmReceipt') {
      const settled = releaseOrderEscrowSettlement(orderId);
      if (!settled.success) {
        return NextResponse.json({ success: false, error: settled.error }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        order: readPlatformDb().orders.find(o => o.id === orderId),
      });
    }

    if (action === 'raiseDispute') {
      const nowIso = new Date().toISOString();
      const dispute = mutatePlatformDb(db => {
        const target = db.orders.find(o => o.id === orderId);
        if (target) {
          target.escrowStatus = 'DISPUTED';
          target.updatedAt = nowIso;
        }
        const d = {
          id: `dsp_${Date.now()}`,
          raisedById: auth.user.id,
          raisedByName: auth.user.fullName,
          orderId,
          deliveryId: order.deliveryId,
          title: String(body.title || `Escrow Dispute for Order #${order.orderNumber}`),
          description: String(body.description || 'Item / delivery issue reported during inspection window.'),
          status: 'OPEN' as const,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.disputes.unshift(d);
        return d;
      });
      return NextResponse.json({ success: true, dispute });
    }

    return NextResponse.json({ success: false, error: 'Unsupported order action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
