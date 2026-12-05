import { NextResponse } from 'next/server';
import { verifyHmacSha256 } from '@/lib/server/cryptoUtils';
import { captureAndReconcilePayment } from '@/lib/server/paymentService';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-razorpay-signature') || '';
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    // Enforce cryptographic HMAC verification whenever webhook secret is configured
    if (webhookSecret) {
      if (!signature || !verifyHmacSha256(rawBody, signature, webhookSecret)) {
        return NextResponse.json({ success: false, error: 'Invalid webhook signature.' }, { status: 401 });
      }
    }

    const event = JSON.parse(rawBody);
    const eventId = String(event.id || request.headers.get('x-razorpay-event-id') || `evt_${Date.now()}`);
    const entity = event?.payload?.payment?.entity || event;
    const providerOrderId = String(entity.order_id || event.providerOrderId || '');
    const providerPaymentId = String(entity.id || event.providerPaymentId || `pay_wh_${Date.now()}`);

    if (!providerOrderId) {
      return NextResponse.json({ success: false, error: 'Missing order_id in webhook payload.' }, { status: 400 });
    }

    const result = captureAndReconcilePayment({
      providerOrderId,
      providerPaymentId,
      webhookEventId: eventId,
      isSandboxConfirm: !webhookSecret,
    });

    if (!result.success) {
      return NextResponse.json({ success: false, error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      eventId,
      idempotentReplay: Boolean(result.idempotentReplay),
      status: result.payment.status,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
