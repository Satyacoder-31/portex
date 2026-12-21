import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { verifySignedBlob } from '@/lib/server/cryptoUtils';
import {
  captureAndReconcilePayment,
  createPaymentOrder,
  processRefund,
} from '@/lib/server/paymentService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const isAdmin = auth.user.role === 'ADMIN';

  const payments = isAdmin
    ? db.payments
    : db.payments.filter(p => p.userId === auth.user.id);
  const refunds = isAdmin
    ? db.refunds
    : db.refunds.filter(r => payments.some(p => p.id === r.paymentId));

  return NextResponse.json({ success: true, payments, refunds });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const action = body.action;

    if (action === 'createOrder') {
      const entityType = body.entityType as 'DELIVERY' | 'ORDER' | 'SUBSCRIPTION';
      const entityId = String(body.entityId || '');
      const amountInr = Number(body.amountInr || 0);
      if (!entityType || !entityId || amountInr <= 0) {
        return NextResponse.json(
          { success: false, error: 'entityType, entityId, and positive amountInr are required.' },
          { status: 400 }
        );
      }

      const orderRes = await createPaymentOrder({
        userId: auth.user.id,
        entityType,
        entityId,
        amountInr,
        method: String(body.method || 'UPI'),
        idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey) : undefined,
      });

      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, ...orderRes });
    }

    if (action === 'verify') {
      const providerOrderId = String(body.providerOrderId || '');
      if (!providerOrderId) {
        return NextResponse.json({ success: false, error: 'providerOrderId is required.' }, { status: 400 });
      }

      let result = captureAndReconcilePayment({
        providerOrderId,
        providerPaymentId: body.providerPaymentId ? String(body.providerPaymentId) : undefined,
        signature: body.signature ? String(body.signature) : undefined,
        isSandboxConfirm: Boolean(body.isSandboxConfirm),
      });

      if (!result.success && result.error === 'Payment order not found.' && body.signedOrderProof) {
        const proof = verifySignedBlob<{
          pid: string;
          poid: string;
          uid: string;
          et: 'DELIVERY' | 'ORDER' | 'SUBSCRIPTION';
          eid: string;
          amt: number;
          m: string;
          ik: string;
          prov: 'RAZORPAY' | 'SANDBOX_UPI';
          exp: number;
        }>(String(body.signedOrderProof));

        if (proof && proof.uid === auth.user.id && proof.poid === providerOrderId) {
          const nowIso = new Date().toISOString();
          mutatePlatformDb(db => {
            if (!db.payments.some(p => p.providerOrderId === providerOrderId)) {
              db.payments.unshift({
                id: proof.pid,
                userId: proof.uid,
                entityType: proof.et,
                entityId: proof.eid,
                provider: proof.prov || 'SANDBOX_UPI',
                providerOrderId: proof.poid,
                idempotencyKey: proof.ik,
                method: proof.m || 'UPI',
                amount: proof.amt,
                currency: 'INR',
                status: 'PENDING',
                webhookVerified: false,
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
            if (
              proof.et === 'DELIVERY' &&
              body.bookingSnapshot &&
              body.bookingSnapshot.id === proof.eid &&
              !db.deliveries.some(d => d.id === proof.eid)
            ) {
              db.deliveries.unshift({
                ...body.bookingSnapshot,
                customerId: auth.user.id,
                otps: body.bookingSnapshot.otps || {
                  pickup: {
                    hash: '',
                    customerPreviewCode: body.bookingSnapshot.pickupOtp || '1234',
                    attempts: 0,
                    maxAttempts: 5,
                    expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
                  },
                  delivery: {
                    hash: '',
                    customerPreviewCode: body.bookingSnapshot.deliveryOtp || '5678',
                    attempts: 0,
                    maxAttempts: 5,
                    expiresAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
                  },
                },
                timeline: Array.isArray(body.bookingSnapshot.timeline) ? body.bookingSnapshot.timeline : [],
                locationHistory: [],
              });
            }
          });

          result = captureAndReconcilePayment({
            providerOrderId,
            providerPaymentId: body.providerPaymentId ? String(body.providerPaymentId) : undefined,
            signature: body.signature ? String(body.signature) : undefined,
            isSandboxConfirm: Boolean(body.isSandboxConfirm),
          });
        }
      }

      if (!result.success) {
        return NextResponse.json({ success: false, error: result.error }, { status: 400 });
      }
      await flushPlatformDbToCloud();
      return NextResponse.json(result);
    }

    if (action === 'refund') {
      if (auth.user.role !== 'ADMIN') {
        const payment = readPlatformDb().payments.find(p => p.id === body.paymentId);
        if (!payment || payment.userId !== auth.user.id) {
          return NextResponse.json({ success: false, error: 'Forbidden refund request.' }, { status: 403 });
        }
      }

      const rf = processRefund({
        paymentId: String(body.paymentId || ''),
        amount: body.amount ? Number(body.amount) : undefined,
        reason: String(body.reason || 'Customer cancellation / dispute refund'),
      });

      if (!rf.success) {
        return NextResponse.json({ success: false, error: rf.error }, { status: 400 });
      }

      if (auth.user.role === 'ADMIN') {
        mutatePlatformDb(db => {
          db.adminLogs.unshift({
            id: `alog_${Date.now()}`,
            adminId: auth.user.id,
            adminName: auth.user.fullName,
            action: 'PROCESS_REFUND',
            module: 'PAYMENTS',
            details: `Refunded ₹${rf.refund.amount} for payment ${rf.refund.paymentId}`,
            createdAt: new Date().toISOString(),
          });
        });
      }

      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, refund: rf.refund });
    }

    return NextResponse.json({ success: false, error: 'Unsupported payment action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
