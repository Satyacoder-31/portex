import { signSignedBlob, verifyHmacSha256 } from './cryptoUtils';
import { mutatePlatformDb, readPlatformDb } from './platformStore';
import type { PlatformPaymentRecord, PlatformRefundRecord } from './platformTypes';
import { sendPlatformNotification } from './notificationService';
import { dispatchDeliveryToDrivers } from './dispatchEngine';
import { publishRealtimeEvent } from './realtimeHub';

export function isRazorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export async function createPaymentOrder(params: {
  userId: string;
  entityType: 'DELIVERY' | 'ORDER' | 'SUBSCRIPTION';
  entityId: string;
  amountInr: number;
  method: string;
  idempotencyKey?: string;
}): Promise<{
  payment: PlatformPaymentRecord;
  providerMode: 'RAZORPAY_LIVE' | 'RAZORPAY_SANDBOX';
  razorpayKeyId?: string;
  signedOrderProof: string;
}> {
  const idemKey = params.idempotencyKey || `${params.entityType}_${params.entityId}_${Math.round(params.amountInr * 100)}`;

  const signProof = (p: PlatformPaymentRecord) =>
    signSignedBlob({
      pid: p.id,
      poid: p.providerOrderId,
      uid: p.userId,
      et: p.entityType,
      eid: p.entityId,
      amt: p.amount,
      m: p.method,
      ik: p.idempotencyKey,
      prov: p.provider,
      exp: Date.now() + 3600 * 1000,
    });

  // Idempotency guard: return existing pending/captured payment for same idempotencyKey
  const existing = readPlatformDb().payments.find(p => p.idempotencyKey === idemKey);
  if (existing) {
    return {
      payment: existing,
      providerMode: isRazorpayConfigured() ? 'RAZORPAY_LIVE' : 'RAZORPAY_SANDBOX',
      razorpayKeyId: process.env.RAZORPAY_KEY_ID,
      signedOrderProof: signProof(existing),
    };
  }

  let providerOrderId = `order_sbx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const configured = isRazorpayConfigured();

  if (configured) {
    try {
      const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(params.amountInr * 100),
          currency: 'INR',
          receipt: params.entityId.slice(0, 40),
          notes: { entityType: params.entityType, entityId: params.entityId, userId: params.userId },
        }),
      });
      if (rzpRes.ok) {
        const data = await rzpRes.json();
        if (data?.id) providerOrderId = data.id;
      }
    } catch (err) {
      console.error('[PORTEX Razorpay] Live order fallback to sandbox:', err);
    }
  }

  const nowIso = new Date().toISOString();
  const payment: PlatformPaymentRecord = {
    id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    userId: params.userId,
    entityType: params.entityType,
    entityId: params.entityId,
    provider: configured ? 'RAZORPAY' : 'SANDBOX_UPI',
    providerOrderId,
    idempotencyKey: idemKey,
    method: params.method || 'UPI',
    amount: Math.round(params.amountInr * 100) / 100,
    currency: 'INR',
    status: 'PENDING',
    webhookVerified: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  mutatePlatformDb(db => {
    db.payments.unshift(payment);
  });

  return {
    payment,
    providerMode: configured ? 'RAZORPAY_LIVE' : 'RAZORPAY_SANDBOX',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID,
    signedOrderProof: signProof(payment),
  };
}

export function captureAndReconcilePayment(params: {
  providerOrderId: string;
  providerPaymentId?: string;
  signature?: string;
  webhookEventId?: string;
  isSandboxConfirm?: boolean;
}):
  | { success: true; payment: PlatformPaymentRecord; idempotentReplay?: boolean }
  | { success: false; error: string } {
  const nowIso = new Date().toISOString();

  if (params.webhookEventId) {
    const alreadyProcessed = readPlatformDb().processedWebhookIds.includes(params.webhookEventId);
    if (alreadyProcessed) {
      const p = readPlatformDb().payments.find(x => x.providerOrderId === params.providerOrderId);
      if (p) return { success: true, payment: p, idempotentReplay: true };
    }
  }

  // Verify HMAC-SHA256 signature if Razorpay secret is configured and not explicitly sandbox test mode
  if (isRazorpayConfigured() && !params.isSandboxConfirm) {
    if (!params.providerPaymentId || !params.signature) {
      return { success: false, error: 'Missing Razorpay payment_id or signature.' };
    }
    const valid = verifyHmacSha256(
      `${params.providerOrderId}|${params.providerPaymentId}`,
      params.signature,
      process.env.RAZORPAY_KEY_SECRET!
    );
    if (!valid) {
      return { success: false, error: 'Invalid payment HMAC signature.' };
    }
  }

  let updatedDeliveryId: string | undefined;

  const outcome = mutatePlatformDb<{ success: true; payment: PlatformPaymentRecord } | { success: false; error: string }>(db => {
    const payment = db.payments.find(p => p.providerOrderId === params.providerOrderId);
    if (!payment) {
      return { success: false, error: 'Payment order not found.' };
    }
    if (payment.status === 'CAPTURED') {
      return { success: true, payment };
    }

    payment.providerPaymentId = params.providerPaymentId || `pay_sbx_${Date.now()}`;
    payment.signature = params.signature || 'sandbox_verified';
    payment.status = 'CAPTURED';
    payment.webhookVerified = Boolean(params.webhookEventId || isRazorpayConfigured());
    payment.updatedAt = nowIso;

    if (params.webhookEventId) {
      db.processedWebhookIds.unshift(params.webhookEventId);
      db.processedWebhookIds = db.processedWebhookIds.slice(0, 500);
    }

    if (payment.entityType === 'DELIVERY') {
      const del = db.deliveries.find(d => d.id === payment.entityId);
      if (del) {
        del.paymentStatus = 'PAID';
        del.paymentId = payment.id;
        if (del.status === 'AWAITING_PAYMENT' || del.status === 'DRAFT') {
          del.status = 'CONFIRMED';
          del.timeline.push({
            stage: 'CONFIRMED',
            timestamp: nowIso,
            label: `Payment Captured (${payment.provider} • ₹${payment.amount})`,
            completed: true,
          });
          updatedDeliveryId = del.id;
        }
        del.updatedAt = nowIso;
      }
    } else if (payment.entityType === 'ORDER') {
      const ord = db.orders.find(o => o.id === payment.entityId);
      if (ord) {
        ord.paymentStatus = 'CAPTURED';
        ord.paymentId = payment.id;
        ord.escrowStatus = isRazorpayConfigured()
          ? 'HELD_IN_PROVIDER_SETTLEMENT'
          : 'HELD_IN_PROVIDER_SETTLEMENT';
        ord.providerTransferRef = `esc_hold_${payment.id}`;
        ord.disputeWindowEndsAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
        ord.updatedAt = nowIso;
      }
    } else if (payment.entityType === 'SUBSCRIPTION') {
      const sub = db.userSubscriptions.find(s => s.id === payment.entityId);
      if (sub) {
        sub.status = 'ACTIVE';
        sub.paymentId = payment.id;
      }
    }

    return { success: true, payment };
  });

  if (outcome.success) {
    if (updatedDeliveryId) {
      dispatchDeliveryToDrivers(updatedDeliveryId);
    }
    sendPlatformNotification({
      userId: outcome.payment.userId,
      title: `Payment Confirmed (₹${outcome.payment.amount})`,
      message: `Transaction ${outcome.payment.providerPaymentId} completed via ${outcome.payment.method}.`,
      type: 'PAYMENT',
      channels: ['IN_APP', 'EMAIL'],
    });
  }

  return outcome;
}

export function processRefund(params: {
  paymentId: string;
  amount?: number;
  reason: string;
}): { success: true; refund: PlatformRefundRecord } | { success: false; error: string } {
  const nowIso = new Date().toISOString();

  return mutatePlatformDb(db => {
    const payment = db.payments.find(p => p.id === params.paymentId);
    if (!payment) return { success: false, error: 'Payment record not found.' };
    if (payment.status !== 'CAPTURED') {
      return { success: false, error: `Cannot refund payment in state '${payment.status}'.` };
    }

    const refundAmt = Math.min(payment.amount, params.amount ?? payment.amount);
    const refund: PlatformRefundRecord = {
      id: `rfnd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      paymentId: payment.id,
      entityType: payment.entityType,
      entityId: payment.entityId,
      amount: refundAmt,
      reason: params.reason,
      status: 'PROCESSED',
      providerRefundId: `rfnd_prv_${Date.now()}`,
      createdAt: nowIso,
    };

    payment.status = 'REFUNDED';
    payment.updatedAt = nowIso;
    db.refunds.unshift(refund);

    if (payment.entityType === 'DELIVERY') {
      const del = db.deliveries.find(d => d.id === payment.entityId);
      if (del) {
        del.paymentStatus = 'REFUNDED';
        del.status = 'CANCELLED';
        del.updatedAt = nowIso;
      }
    } else if (payment.entityType === 'ORDER') {
      const ord = db.orders.find(o => o.id === payment.entityId);
      if (ord) {
        ord.paymentStatus = 'REFUNDED';
        ord.escrowStatus = 'REFUNDED';
        ord.updatedAt = nowIso;
      }
    }

    return { success: true, refund };
  });
}

export function releaseOrderEscrowSettlement(orderId: string): {
  success: boolean;
  error?: string;
} {
  const nowIso = new Date().toISOString();
  const res = mutatePlatformDb<{ success: boolean; error?: string; sellerUserId?: string; netAmount?: number }>(db => {
    const order = db.orders.find(o => o.id === orderId);
    if (!order) return { success: false, error: 'Order not found.' };
    if (order.paymentStatus !== 'CAPTURED') return { success: false, error: 'Order payment is not captured.' };
    if (order.escrowStatus === 'SETTLED') return { success: true };

    const seller = db.sellers.find(s => s.userId === order.sellerId);
    const fee = Math.round(order.productPrice * (db.settings.platformFeePercent / 100) * 100) / 100;
    const netAmount = Math.round((order.productPrice - fee) * 100) / 100;

    order.escrowStatus = 'SETTLED';
    order.buyerConfirmedAt = order.buyerConfirmedAt || nowIso;
    order.updatedAt = nowIso;

    db.settlements.unshift({
      id: `stl_${Date.now()}`,
      sellerId: order.sellerId,
      sellerName: order.sellerName,
      orderId: order.id,
      grossAmount: order.productPrice,
      feeAmount: fee,
      netAmount,
      status: 'RELEASED',
      referenceId: `STL-RZP-${Date.now().toString().slice(-8)}`,
      settledAt: nowIso,
      createdAt: nowIso,
    });

    const sellerUser = db.users.find(u => u.id === order.sellerId);
    if (sellerUser) sellerUser.walletBalance = Math.round((sellerUser.walletBalance + netAmount) * 100) / 100;
    if (seller) {
      seller.totalSalesCount += 1;
      seller.totalRevenue = Math.round((seller.totalRevenue + netAmount) * 100) / 100;
    }

    return { success: true, sellerUserId: order.sellerId, netAmount };
  });

  if (res.success && res.sellerUserId) {
    publishRealtimeEvent({
      type: 'notification:new',
      targetUserId: res.sellerUserId,
      payload: { orderId },
    });
    sendPlatformNotification({
      userId: res.sellerUserId,
      title: `Escrow Settlement Released (₹${res.netAmount})`,
      message: `Buyer confirmed receipt for order ${orderId}. Funds released to your settlement ledger.`,
      type: 'SETTLEMENT',
      actionUrl: '/dashboard?tab=payouts',
      channels: ['IN_APP', 'EMAIL'],
    });
  }

  return res;
}
