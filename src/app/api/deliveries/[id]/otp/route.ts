import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sha256 } from '@/lib/server/cryptoUtils';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { mutatePlatformDb } from '@/lib/server/platformStore';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const nowIso = new Date().toISOString();

  try {
    const body = await request.json();
    const otpType = (body.otpType === 'DELIVERY' ? 'DELIVERY' : 'PICKUP') as 'PICKUP' | 'DELIVERY';
    const submittedOtp = String(body.otp || '').trim();

    if (!submittedOtp) {
      return NextResponse.json({ success: false, error: '4-digit OTP is required.' }, { status: 400 });
    }

    const result = mutatePlatformDb<{
      ok: boolean;
      status: number;
      error?: string;
      delivery?: any;
      driverUserId?: string;
    }>(db => {
      const del = db.deliveries.find(d => d.id === id);
      if (!del) return { ok: false, status: 404, error: 'Delivery not found.' };

      if (auth.user.role !== 'ADMIN' && del.driverId !== auth.user.id) {
        return { ok: false, status: 403, error: 'You are not assigned to this delivery.' };
      }

      const otpRecord = otpType === 'PICKUP' ? del.otps.pickup : del.otps.delivery;
      if (otpRecord.verifiedAt) {
        return { ok: false, status: 400, error: `${otpType} OTP already verified.` };
      }
      if (new Date(otpRecord.expiresAt).getTime() < Date.now()) {
        return { ok: false, status: 400, error: `${otpType} OTP has expired. Contact support.` };
      }
      if (otpRecord.attempts >= otpRecord.maxAttempts) {
        return {
          ok: false,
          status: 429,
          error: `Maximum OTP attempts (${otpRecord.maxAttempts}) exceeded. Locked for security.`,
        };
      }

      otpRecord.attempts += 1;
      if (sha256(submittedOtp) !== otpRecord.otpHash) {
        const left = Math.max(0, otpRecord.maxAttempts - otpRecord.attempts);
        return {
          ok: false,
          status: 400,
          error:
            left > 0
              ? `Invalid ${otpType} OTP. ${left} attempts remaining.`
              : `Maximum ${otpType} OTP attempts reached.`,
        };
      }

      // OTP Verified cleanly!
      otpRecord.verifiedAt = nowIso;
      del.updatedAt = nowIso;

      if (otpType === 'PICKUP') {
        del.status = 'ITEM_PICKED_UP';
        del.proofOfDelivery = {
          receiverName: del.drop.contactName,
          pickupParcelPhotoUrl: body.pickupParcelPhotoUrl || del.parcelPhotos?.[0],
          packageCondition: body.packageCondition || 'Intact & Sealed',
          deliveredAt: '',
        };
        del.timeline.push({
          stage: 'PICKUP_OTP_VERIFIED',
          timestamp: nowIso,
          label: 'Pickup OTP Verified',
          completed: true,
        });
        del.timeline.push({
          stage: 'ITEM_PICKED_UP',
          timestamp: nowIso,
          label: `Package Collected (${body.packageCondition || 'Intact & Sealed'})`,
          completed: true,
          lat: body.lat ? Number(body.lat) : del.pickup.lat,
          lng: body.lng ? Number(body.lng) : del.pickup.lng,
        });
      } else {
        const receiverName = String(body.receiverName || del.drop.contactName || 'Receiver').trim();
        del.status = 'DELIVERED';
        del.paymentStatus = 'PAID';
        del.proofOfDelivery = {
          ...(del.proofOfDelivery || {}),
          receiverName,
          signatureDataUrl: body.signatureDataUrl ? String(body.signatureDataUrl) : del.proofOfDelivery?.signatureDataUrl,
          deliveryPhotoUrl: body.deliveryPhotoUrl ? String(body.deliveryPhotoUrl) : del.proofOfDelivery?.deliveryPhotoUrl,
          packageCondition: body.packageCondition || del.proofOfDelivery?.packageCondition || 'Delivered Intact',
          verifiedLat: body.lat ? Number(body.lat) : del.drop.lat,
          verifiedLng: body.lng ? Number(body.lng) : del.drop.lng,
          deliveredAt: nowIso,
        };
        del.timeline.push({
          stage: 'DELIVERY_OTP_VERIFIED',
          timestamp: nowIso,
          label: `Delivery OTP Verified (Receiver: ${receiverName})`,
          completed: true,
        });
        del.timeline.push({
          stage: 'DELIVERED',
          timestamp: nowIso,
          label: 'Completed & Proof of Delivery Recorded',
          completed: true,
          lat: del.proofOfDelivery.verifiedLat,
          lng: del.proofOfDelivery.verifiedLng,
        });

        // Credit driver earnings & create payout ledger item
        if (del.driverId) {
          const drv = db.drivers.find(d => d.userId === del.driverId);
          const drvUser = db.users.find(u => u.id === del.driverId);
          if (drv) {
            drv.totalTrips += 1;
            drv.totalEarnings = Math.round((drv.totalEarnings + del.pricing.driverEarning) * 100) / 100;
            drv.commissionPaid = Math.round((drv.commissionPaid + del.pricing.platformCommission) * 100) / 100;
            drv.updatedAt = nowIso;

            db.payouts.unshift({
              id: `pyt_${Date.now()}`,
              driverId: drv.userId,
              driverName: drv.fullName,
              amount: del.pricing.driverEarning,
              bankAccount: drv.bankAccountNo ? `****${drv.bankAccountNo.slice(-4)}` : 'Linked Bank',
              status: 'PENDING',
              referenceId: `TRP-${del.trackingNumber}`,
              createdAt: nowIso,
            });
          }
          if (drvUser) {
            drvUser.walletBalance = Math.round((drvUser.walletBalance + del.pricing.driverEarning) * 100) / 100;
          }
        }

        // If tied to a Marketplace Order, mark escrow RELEASE_ELIGIBLE awaiting buyer confirmation
        if (del.linkedOrderId) {
          const ord = db.orders.find(o => o.id === del.linkedOrderId);
          if (ord && ord.escrowStatus === 'HELD_IN_PROVIDER_SETTLEMENT') {
            ord.escrowStatus = 'RELEASE_ELIGIBLE';
            ord.updatedAt = nowIso;
          }
        }
      }

      return { ok: true, status: 200, delivery: del, driverUserId: del.driverId };
    });

    if (!result.ok || !result.delivery) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }

    const sanitized = sanitizeDeliveryForViewer(result.delivery, auth.user);
    publishRealtimeEvent({
      type: 'delivery:update',
      entityId: result.delivery.id,
      targetUserId: result.delivery.customerId,
      payload: sanitized,
    });

    sendPlatformNotification({
      userId: result.delivery.customerId,
      title:
        otpType === 'PICKUP'
          ? `Parcel Picked Up — #${result.delivery.trackingNumber}`
          : `Delivered Safely — #${result.delivery.trackingNumber}`,
      message:
        otpType === 'PICKUP'
          ? `Driver verified pickup OTP and collected your shipment.`
          : `Delivery OTP verified by ${result.delivery.proofOfDelivery?.receiverName}. Invoice & POD ready.`,
      type: 'DELIVERY',
      actionUrl: `/tracking/${result.delivery.id}`,
      channels: ['IN_APP', 'SMS', 'PUSH'],
    });

    return NextResponse.json({ success: true, delivery: sanitized });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
