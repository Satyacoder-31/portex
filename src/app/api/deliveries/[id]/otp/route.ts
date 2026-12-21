import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { verifyDeliveryHandoverOtp } from '@/lib/server/deliveryService';
import { flushPlatformDbToCloud, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const otpType = (body.otpType === 'DELIVERY' ? 'DELIVERY' : 'PICKUP') as 'PICKUP' | 'DELIVERY';
    const submittedOtp = String(body.otp || '').trim();
    const adminOverrideException = Boolean(body.adminOverrideException && auth.user.role === 'ADMIN');

    if (!submittedOtp && !adminOverrideException) {
      return NextResponse.json({ success: false, error: '4-digit OTP is required.' }, { status: 400 });
    }

    const result = verifyDeliveryHandoverOtp({
      deliveryId: id,
      actor: auth.user,
      otpType,
      otp: submittedOtp,
      receiverName: body.receiverName ? String(body.receiverName) : undefined,
      signatureDataUrl: body.signatureDataUrl ? String(body.signatureDataUrl) : undefined,
      deliveryPhotoUrl: body.deliveryPhotoUrl ? String(body.deliveryPhotoUrl) : undefined,
      pickupParcelPhotoUrl: body.pickupParcelPhotoUrl ? String(body.pickupParcelPhotoUrl) : undefined,
      packageCondition: body.packageCondition ? String(body.packageCondition) : undefined,
      lat: body.lat ? Number(body.lat) : undefined,
      lng: body.lng ? Number(body.lng) : undefined,
      adminOverrideException,
    });

    if (!result.ok || !result.delivery) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }

    await flushPlatformDbToCloud();

    return NextResponse.json({
      success: true,
      delivery: sanitizeDeliveryForViewer(result.delivery, auth.user),
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
