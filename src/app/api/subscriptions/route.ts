import { NextResponse } from 'next/server';
import { getAuthContext, requireUser } from '@/lib/server/authService';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { captureAndReconcilePayment, createPaymentOrder } from '@/lib/server/paymentService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import { normalizePaymentMethod } from '@/lib/utils/payment';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  await syncPlatformDbFromCloud();
  const db = readPlatformDb();
  const auth = await getAuthContext(request);
  const userSub = auth
    ? db.userSubscriptions.filter(s => s.userId === auth.user.id)
    : [];

  return NextResponse.json({
    success: true,
    plans: db.subscriptionPlans.filter(p => p.isActive || auth?.user.role === 'ADMIN'),
    activeSubscription: userSub.find(s => s.status === 'ACTIVE') || null,
    history: userSub,
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const action = body.action || 'subscribe';

    if (action === 'cancel') {
      mutatePlatformDb(db => {
        db.userSubscriptions.forEach(s => {
          if (s.userId === auth.user.id && s.status === 'ACTIVE') {
            s.autoRenew = false;
            if (body.immediate) s.status = 'CANCELLED';
          }
        });
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, message: 'Subscription renewal cancelled.' });
    }

    const planCode = body.planCode as 'FREE' | 'BASIC' | 'ELITE_BUYER';
    const plan = readPlatformDb().subscriptionPlans.find(p => p.code === planCode && p.isActive);
    if (!plan) {
      return NextResponse.json({ success: false, error: 'Subscription plan not found.' }, { status: 404 });
    }

    const now = Date.now();
    const subId = `usub_${now}`;
    const newSub = {
      id: subId,
      userId: auth.user.id,
      planCode: plan.code,
      planName: plan.name,
      status: 'ACTIVE' as const,
      pricePaid: plan.priceMonthly,
      startsAt: new Date(now).toISOString(),
      expiresAt: new Date(now + plan.durationDays * 86400 * 1000).toISOString(),
      autoRenew: true,
    };

    mutatePlatformDb(db => {
      db.userSubscriptions.forEach(s => {
        if (s.userId === auth.user.id && s.status === 'ACTIVE') s.status = 'EXPIRED';
      });
      db.userSubscriptions.unshift(newSub);
    });

    let paymentOrder = null;
    if (plan.priceMonthly > 0) {
      paymentOrder = await createPaymentOrder({
        userId: auth.user.id,
        entityType: 'SUBSCRIPTION',
        entityId: subId,
        amountInr: plan.priceMonthly,
        method: normalizePaymentMethod(body.paymentMethod ? String(body.paymentMethod) : 'ONLINE_PAYMENT') || 'ONLINE_PAYMENT',
      });
      if (body.confirmSandboxImmediate !== false) {
        captureAndReconcilePayment({
          providerOrderId: paymentOrder.payment.providerOrderId,
          isSandboxConfirm: true,
        });
      }
    }

    sendPlatformNotification({
      userId: auth.user.id,
      title: `${plan.name} Membership Activated`,
      message: `Enjoy ${plan.deliveryDiscountPct}% delivery discount and ${plan.maxListings} marketplace listings.`,
      type: 'SUBSCRIPTION',
      actionUrl: '/dashboard',
      channels: ['IN_APP', 'EMAIL'],
    });

    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true, subscription: newSub, paymentOrder }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
