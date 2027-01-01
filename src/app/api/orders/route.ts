import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { generateNumericOtp, sha256 } from '@/lib/server/cryptoUtils';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { createUnifiedDeliveryBooking } from '@/lib/server/deliveryService';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import {
  captureAndReconcilePayment,
  createPaymentOrder,
  releaseOrderEscrowSettlement,
} from '@/lib/server/paymentService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { OrderFulfillmentMode, PlatformOrderRecord } from '@/lib/server/platformTypes';
import { normalizePaymentMethod } from '@/lib/utils/payment';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const isAdmin = auth.user.role === 'ADMIN';
  const orders = (isAdmin
    ? db.orders
    : db.orders.filter(o => o.buyerId === auth.user.id || o.sellerId === auth.user.id)
  ).map(o => {
    const linkedDelivery = o.deliveryId ? db.deliveries.find(d => d.id === o.deliveryId) : undefined;
    const isBuyer = o.buyerId === auth.user.id;
    return {
      ...o,
      // Only show buyer handover code to buyer/seller/admin cleanly
      handoverCodePreview: isBuyer || isAdmin ? o.handoverCodePreview : undefined,
      delivery: linkedDelivery ? sanitizeDeliveryForViewer(linkedDelivery, auth.user) : undefined,
    };
  });

  return NextResponse.json({ success: true, orders });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const listingId = String(body.listingId || '');
    const fulfillmentMode: OrderFulfillmentMode =
      body.fulfillmentMode === 'SELF_PICKUP' ? 'SELF_PICKUP' : 'PORTER_DELIVERY';
    const dropAddress = String(body.dropAddress || '').trim();
    const dropLat = Number(body.dropLat) || 26.8854;
    const dropLng = Number(body.dropLng) || 80.9452;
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

    if (!listingId) {
      return NextResponse.json({ success: false, error: 'listingId is required.' }, { status: 400 });
    }
    if (fulfillmentMode === 'PORTER_DELIVERY' && !dropAddress) {
      return NextResponse.json(
        { success: false, error: 'Delivery address is required for Porter Home Delivery.' },
        { status: 400 }
      );
    }

    const dbSnap = await syncPlatformDbFromCloud();
    const listing = dbSnap.listings.find(l => l.id === listingId);
    if (!listing) {
      return NextResponse.json({ success: false, error: 'Listing not found.' }, { status: 404 });
    }
    if (listing.status !== 'ACTIVE' && listing.status !== 'RESERVED') {
      return NextResponse.json({ success: false, error: 'Listing is no longer available.' }, { status: 409 });
    }
    if (listing.sellerId === auth.user.id) {
      return NextResponse.json(
        { success: false, error: 'You cannot purchase your own listing.' },
        { status: 400 }
      );
    }

    // Honor any verified ACCEPTED offer from this buyer on this listing
    const acceptedOffer = dbSnap.conversations
      .filter(c => c.listingId === listingId && (c.participant1Id === auth.user.id || c.participant2Id === auth.user.id))
      .flatMap(c => dbSnap.messages[c.id] || [])
      .find(m => m.offerAmount && m.offerStatus === 'ACCEPTED');

    const productPrice = acceptedOffer?.offerAmount || (body.offerPrice ? Number(body.offerPrice) : listing.price);
    const platformFee = Math.round(productPrice * (dbSnap.settings.platformFeePercent / 100) * 100) / 100;
    const nowIso = new Date().toISOString();
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const orderNumber = `MKT-${Math.floor(100000 + Math.random() * 899999)}`;

    // OPTION A: SELF PICKUP (NO Porter driver assigned)
    if (fulfillmentMode === 'SELF_PICKUP') {
      const handoverOtp = generateNumericOtp(4);
      const totalAmount = Math.round((productPrice + platformFee) * 100) / 100;

      const order: PlatformOrderRecord = {
        id: orderId,
        orderNumber,
        buyerId: auth.user.id,
        buyerName: auth.user.fullName,
        sellerId: listing.sellerId,
        sellerName: listing.sellerName,
        listingId: listing.id,
        listingTitle: listing.title,
        listingImage: listing.images[0] || '',
        fulfillmentMode: 'SELF_PICKUP',
        selfPickupStatus: 'AWAITING_SELLER_CONFIRM',
        handoverCodeHash: sha256(handoverOtp),
        handoverCodePreview: handoverOtp,
        productPrice,
        deliveryFee: 0,
        platformFee,
        taxAmount: 0,
        totalAmount,
        paymentMethod,
        paymentStatus: 'PENDING',
        escrowStatus: 'NONE',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      mutatePlatformDb(db => {
        db.orders.unshift(order);
        const l = db.listings.find(x => x.id === listingId);
        if (l) {
          l.status = 'RESERVED';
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

      if (body.confirmSandboxImmediate !== false) {
        captureAndReconcilePayment({
          providerOrderId: payOrder.payment.providerOrderId,
          isSandboxConfirm: true,
        });
      }

      sendPlatformNotification({
        userId: listing.sellerId,
        title: `New Self-Pickup Order #${orderNumber}`,
        message: `${auth.user.fullName} selected Self-Pickup for "${listing.title}". Confirm item availability to share pickup details.`,
        type: 'ORDER',
        actionUrl: `/dashboard?tab=seller`,
        channels: ['IN_APP', 'EMAIL', 'SMS'],
      });

      sendPlatformNotification({
        userId: auth.user.id,
        title: `Self-Pickup Order Placed #${orderNumber}`,
        message: `Handover confirmation code: ${handoverOtp}. Show this to the seller when collecting your item.`,
        type: 'ORDER',
        actionUrl: `/dashboard?tab=orders`,
        channels: ['IN_APP', 'SMS'],
      });

      const latestOrder = readPlatformDb().orders.find(o => o.id === orderId) || order;
      await flushPlatformDbToCloud();
      return NextResponse.json(
        {
          success: true,
          fulfillmentMode: 'SELF_PICKUP',
          order: latestOrder,
          sellerPickupDetails: {
            sellerName: listing.sellerName,
            sellerPhone: listing.sellerPhone,
            address: listing.location.address,
            city: listing.location.city,
          },
          paymentOrder: payOrder,
        },
        { status: 201 }
      );
    }

    // OPTION B: PORTER HOME DELIVERY (Unified Delivery Service -> Auto-recommend + Dispatch + Track)
    const unifiedDelivery = await createUnifiedDeliveryBooking({
      customer: auth.user,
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
        contactName: String(body.dropContactName || auth.user.fullName),
        contactPhone: String(body.dropContactPhone || auth.user.phone),
        lat: dropLat,
        lng: dropLng,
      },
      vehicleType: body.vehicleType || listing.recommendedVehicle,
      weightKg: listing.weightKg || 10,
      dimensions: listing.dimensions || '40 x 30 x 20 cm',
      packageType: `Marketplace Order: ${listing.title}`,
      packageCategory: listing.category,
      parcelPhotos: listing.images.slice(0, 2),
      specialInstructions: String(
        body.specialInstructions || `Seller pickup for Order #${orderNumber}. Escrow protected handover.`
      ),
      needLoadingHelper: Boolean(body.needLoadingHelper),
      promoCode: body.promoCode ? String(body.promoCode) : undefined,
      paymentMethod,
      linkedOrderId: orderId,
      forceImmediatePaid: true,
      createPayment: false,
    });

    if (!unifiedDelivery.ok || !unifiedDelivery.delivery) {
      return NextResponse.json(
        { success: false, error: unifiedDelivery.error || 'Could not schedule Porter delivery.' },
        { status: unifiedDelivery.status }
      );
    }

    const linkedDelivery = unifiedDelivery.delivery;
    const deliveryFee = linkedDelivery.pricing.totalAmount;
    const totalAmount = Math.round((productPrice + deliveryFee + platformFee) * 100) / 100;

    const order: PlatformOrderRecord = {
      id: orderId,
      orderNumber,
      buyerId: auth.user.id,
      buyerName: auth.user.fullName,
      sellerId: listing.sellerId,
      sellerName: listing.sellerName,
      listingId: listing.id,
      listingTitle: listing.title,
      listingImage: listing.images[0] || '',
      fulfillmentMode: 'PORTER_DELIVERY',
      productPrice,
      deliveryFee,
      platformFee,
      taxAmount: linkedDelivery.pricing.gstAmount,
      totalAmount,
      paymentMethod,
      paymentStatus: 'PENDING',
      escrowStatus: 'NONE',
      deliveryId: linkedDelivery.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    mutatePlatformDb(db => {
      db.orders.unshift(order);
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

    if (body.confirmSandboxImmediate !== false) {
      captureAndReconcilePayment({
        providerOrderId: payOrder.payment.providerOrderId,
        isSandboxConfirm: true,
      });
    }

    const pickupOtp = linkedDelivery.otps.pickup.customerPreviewCode;
    const deliveryOtp = linkedDelivery.otps.delivery.customerPreviewCode;

    sendPlatformNotification({
      userId: listing.sellerId,
      title: `New Porter Delivery Order #${orderNumber}`,
      message: `${auth.user.fullName} purchased "${listing.title}" with Home Delivery. Share Pickup OTP ${pickupOtp} with assigned driver.`,
      type: 'ORDER',
      actionUrl: `/tracking/${linkedDelivery.id}`,
      channels: ['IN_APP', 'EMAIL', 'SMS'],
    });

    sendPlatformNotification({
      userId: auth.user.id,
      title: `Order Confirmed #${orderNumber}`,
      message: `Delivery #${linkedDelivery.trackingNumber} dispatched (${linkedDelivery.vehicleName}). Delivery OTP: ${deliveryOtp}`,
      type: 'ORDER',
      actionUrl: `/tracking/${linkedDelivery.id}`,
      channels: ['IN_APP', 'SMS'],
    });

    const latestOrder = readPlatformDb().orders.find(o => o.id === orderId) || order;
    const latestDel = readPlatformDb().deliveries.find(d => d.id === linkedDelivery.id) || linkedDelivery;
    await flushPlatformDbToCloud();

    return NextResponse.json(
      {
        success: true,
        fulfillmentMode: 'PORTER_DELIVERY',
        order: latestOrder,
        delivery: sanitizeDeliveryForViewer(latestDel, auth.user),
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
    const nowIso = new Date().toISOString();

    await syncPlatformDbFromCloud();
    const order = readPlatformDb().orders.find(o => o.id === orderId);
    if (!order) {
      return NextResponse.json({ success: false, error: 'Order not found.' }, { status: 404 });
    }

    const isBuyer = order.buyerId === auth.user.id;
    const isSeller = order.sellerId === auth.user.id;
    const isAdmin = auth.user.role === 'ADMIN';

    if (!isBuyer && !isSeller && !isAdmin) {
      return NextResponse.json({ success: false, error: 'Forbidden.' }, { status: 403 });
    }

    // Seller confirms item availability for Self-Pickup order
    if (action === 'confirmAvailability') {
      if (!isSeller && !isAdmin) {
        return NextResponse.json({ success: false, error: 'Only seller or admin can confirm availability.' }, { status: 403 });
      }
      if (order.fulfillmentMode !== 'SELF_PICKUP') {
        return NextResponse.json({ success: false, error: 'Not a self-pickup order.' }, { status: 400 });
      }
      const updated = mutatePlatformDb(db => {
        const target = db.orders.find(o => o.id === orderId)!;
        target.selfPickupStatus = 'READY_FOR_PICKUP';
        target.sellerConfirmedAt = nowIso;
        target.updatedAt = nowIso;
        return target;
      });
      sendPlatformNotification({
        userId: updated.buyerId,
        title: `Ready for Self-Pickup #${updated.orderNumber}`,
        message: `${updated.sellerName} confirmed availability. Visit pickup location with code ${updated.handoverCodePreview || ''}.`,
        type: 'ORDER',
        actionUrl: `/dashboard?tab=orders`,
        channels: ['IN_APP', 'SMS'],
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, order: updated });
    }

    // Complete Self-Pickup handover (verify buyer handover code or mutual confirmation)
    if (action === 'completeSelfPickup') {
      if (order.fulfillmentMode !== 'SELF_PICKUP') {
        return NextResponse.json({ success: false, error: 'Not a self-pickup order.' }, { status: 400 });
      }
      const submittedCode = String(body.handoverCode || '').trim();
      if (!isAdmin && order.handoverCodeHash && submittedCode) {
        if (sha256(submittedCode) !== order.handoverCodeHash) {
          return NextResponse.json({ success: false, error: 'Invalid self-pickup handover code.' }, { status: 400 });
        }
      } else if (!isAdmin && !isBuyer && isSeller && !submittedCode) {
        return NextResponse.json(
          { success: false, error: 'Enter the buyer’s 4-digit handover code to complete self-pickup.' },
          { status: 400 }
        );
      }

      mutatePlatformDb(db => {
        const target = db.orders.find(o => o.id === orderId)!;
        target.selfPickupStatus = 'COMPLETED';
        target.handoverCompletedAt = nowIso;
        target.escrowStatus = 'RELEASE_ELIGIBLE';
        target.updatedAt = nowIso;
        const l = db.listings.find(x => x.id === target.listingId);
        if (l) {
          l.status = 'SOLD';
          l.updatedAt = nowIso;
        }
      });

      const settled = releaseOrderEscrowSettlement(orderId);
      const snap = readPlatformDb();
      const refreshed = snap.orders.find(o => o.id === orderId);
      const settlement = snap.settlements.find(s => s.orderId === orderId);
      await flushPlatformDbToCloud();
      return NextResponse.json({
        success: true,
        order: refreshed,
        settlement: settled.success ? settlement : undefined,
      });
    }

    if (action === 'confirmReceipt') {
      if (!isBuyer && !isAdmin) {
        return NextResponse.json({ success: false, error: 'Only buyer or admin can confirm receipt.' }, { status: 403 });
      }
      const settled = releaseOrderEscrowSettlement(orderId);
      if (!settled.success) {
        return NextResponse.json({ success: false, error: settled.error }, { status: 400 });
      }
      await flushPlatformDbToCloud();
      return NextResponse.json({
        success: true,
        order: readPlatformDb().orders.find(o => o.id === orderId),
      });
    }

    if (action === 'raiseDispute') {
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
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, dispute });
    }

    return NextResponse.json({ success: false, error: 'Unsupported order action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
