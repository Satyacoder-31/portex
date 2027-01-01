import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { dispatchDeliveryToDrivers } from '@/lib/server/dispatchEngine';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const driver = db.drivers.find(d => d.userId === auth.user.id);
  if (!driver && auth.user.role !== 'ADMIN') {
    return NextResponse.json({ success: false, error: 'Driver profile not found.' }, { status: 404 });
  }

  const targetDriverId = driver?.userId || auth.user.id;
  const totalGross = driver ? driver.totalEarnings + driver.incentivesEarned : 0;
  const withdrawn = driver?.withdrawnAmount || 0;
  const pendingWithdrawal = db.withdrawalRequests
    .filter(w => w.driverId === targetDriverId && w.status === 'PENDING')
    .reduce((acc, w) => acc + w.amount, 0);
  const availableBalance = Math.max(0, Math.round((totalGross - withdrawn) * 100) / 100);

  const driverEarningsList = db.driverEarnings.filter(
    e => auth.user.role === 'ADMIN' || e.driverId === targetDriverId
  );
  const nowMs = Date.now();
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const weekAgoMs = nowMs - 7 * 86400_000;
  const monthPrefix = todayPrefix.slice(0, 7);

  const todayEarnings = Math.round(
    driverEarningsList
      .filter(e => e.createdAt.startsWith(todayPrefix))
      .reduce((s, e) => s + e.netEarning, 0) * 100
  ) / 100;
  const weeklyEarnings = Math.round(
    driverEarningsList
      .filter(e => new Date(e.createdAt).getTime() >= weekAgoMs)
      .reduce((s, e) => s + e.netEarning, 0) * 100
  ) / 100;
  const monthlyEarnings = Math.round(
    driverEarningsList
      .filter(e => e.createdAt.startsWith(monthPrefix))
      .reduce((s, e) => s + e.netEarning, 0) * 100
  ) / 100;
  const paidAmount = Math.round(
    db.payouts
      .filter(p => (auth.user.role === 'ADMIN' || p.driverId === targetDriverId) && (p.status === 'PAID' || p.status === 'COMPLETED'))
      .reduce((s, p) => s + p.amount, 0) * 100
  ) / 100;

  return NextResponse.json({
    success: true,
    balanceSummary: {
      totalCompletedTrips: driver?.totalTrips || 0,
      todayEarnings,
      weeklyEarnings,
      monthlyEarnings,
      totalEarnings: driver?.totalEarnings || 0,
      incentivesEarned: driver?.incentivesEarned || 0,
      commissionPaid: driver?.commissionPaid || 0,
      withdrawnAmount: withdrawn,
      pendingWithdrawal,
      paidAmount,
      availableBalance,
    },
    driverEarnings: driverEarningsList,
    withdrawalRequests: db.withdrawalRequests.filter(
      w => auth.user.role === 'ADMIN' || w.driverId === targetDriverId
    ),
    payouts: db.payouts.filter(p => auth.user.role === 'ADMIN' || p.driverId === targetDriverId),
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request, ['DRIVER']);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
    if (amount < 100) {
      return NextResponse.json(
        { success: false, error: 'Minimum bank withdrawal amount is ₹100.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const result = mutatePlatformDb<{ ok: boolean; error?: string; request?: any; availableBalance?: number }>(db => {
      const drv = db.drivers.find(d => d.userId === auth.user.id);
      if (!drv) return { ok: false, error: 'Driver profile not found.' };
      if (drv.kycStatus !== 'APPROVED') {
        return { ok: false, error: 'KYC approval is required before requesting payouts.' };
      }

      const available = Math.max(0, drv.totalEarnings + drv.incentivesEarned - (drv.withdrawnAmount || 0));
      if (amount > available) {
        return {
          ok: false,
          error: `Requested ₹${amount} exceeds withdrawable balance (₹${available.toFixed(2)}).`,
        };
      }

      drv.withdrawnAmount = Math.round(((drv.withdrawnAmount || 0) + amount) * 100) / 100;
      const reqRecord = {
        id: `wd_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        driverId: drv.userId,
        driverName: drv.fullName,
        amount,
        bankAccountNo: body.bankAccountNo ? String(body.bankAccountNo) : drv.bankAccountNo,
        bankIfsc: body.bankIfsc ? String(body.bankIfsc).toUpperCase() : drv.bankIfsc,
        status: 'PENDING' as const,
        referenceId: `WD-${Math.floor(100000 + Math.random() * 900000)}`,
        createdAt: nowIso,
      };
      db.withdrawalRequests.unshift(reqRecord);

      return {
        ok: true,
        request: reqRecord,
        availableBalance: Math.max(0, Math.round((available - amount) * 100) / 100),
      };
    });

    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: 400 });
    }

    sendPlatformNotification({
      userId: 'usr_admin_01',
      title: `Driver Payout Request ₹${amount}`,
      message: `${auth.user.fullName} requested bank withdrawal (${result.request.referenceId}).`,
      type: 'PAYOUT',
      actionUrl: '/admin',
      channels: ['IN_APP'],
    });

    await flushPlatformDbToCloud();
    return NextResponse.json({
      success: true,
      withdrawalRequest: result.request,
      availableBalance: result.availableBalance,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const action = body.action;
    const nowIso = new Date().toISOString();

    if (action === 'toggleTrackingPermission') {
      const granted = Boolean(body.granted);
      const drv = mutatePlatformDb(db => {
        const target = db.drivers.find(d => d.userId === auth.user.id);
        if (!target) return null;
        target.trackingPermissionGranted = granted;
        if (!granted) {
          target.isOnline = false;
          target.isOnDuty = false;
        }
        target.updatedAt = nowIso;
        return target;
      });
      if (!drv) return NextResponse.json({ success: false, error: 'Driver not found.' }, { status: 404 });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, driver: drv });
    }

    if (action === 'cancelTrip') {
      const deliveryId = String(body.deliveryId || '');
      const reason = String(body.reason || '').trim();
      if (!deliveryId) {
        return NextResponse.json({ success: false, error: 'deliveryId is required.' }, { status: 400 });
      }
      if (!reason) {
        return NextResponse.json({ success: false, error: 'Cancellation reason is required.' }, { status: 400 });
      }

      const res = mutatePlatformDb<{
        ok: boolean;
        status?: number;
        error?: string;
        customerId?: string;
        trackingNumber?: string;
      }>(db => {
        const del = db.deliveries.find(d => d.id === deliveryId);
        if (!del) return { ok: false, status: 404, error: 'Delivery not found.' };
        if (del.driverId !== auth.user.id && auth.user.role !== 'ADMIN') {
          return { ok: false, status: 403, error: 'Not assigned to this delivery.' };
        }
        if (del.status === 'DELIVERED' || del.status === 'CANCELLED') {
          return {
            ok: false,
            status: 409,
            error: `Cannot cancel a ${del.status === 'DELIVERED' ? 'completed' : 'cancelled'} delivery.`,
          };
        }
        if (
          [
            'PICKUP_OTP_VERIFIED',
            'ITEM_PICKED_UP',
            'IN_TRANSIT',
            'REACHED_DESTINATION',
            'NEAR_DESTINATION',
            'OUT_FOR_DELIVERY',
            'DELIVERY_OTP_VERIFIED',
          ].includes(del.status)
        ) {
          return {
            ok: false,
            status: 400,
            error: 'Cannot cancel after pickup OTP verification. Report an emergency/SOS instead.',
          };
        }

        const prevDriverId = del.driverId;
        const prevDriverName = del.driverName || auth.user.fullName;
        if (prevDriverId) {
          const acceptedOffer = db.dispatchOffers.find(
            o => o.deliveryId === del.id && o.driverId === prevDriverId && o.status === 'ACCEPTED'
          );
          if (acceptedOffer) {
            acceptedOffer.status = 'REJECTED';
            acceptedOffer.respondedAt = nowIso;
          } else {
            db.dispatchOffers.unshift({
              id: `off_dcan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              deliveryId: del.id,
              driverId: prevDriverId,
              driverName: prevDriverName,
              status: 'REJECTED',
              distanceKm: 0,
              offeredFare: del.pricing.driverEarning,
              expiresAt: nowIso,
              respondedAt: nowIso,
              createdAt: nowIso,
            });
          }
        }

        del.driverId = undefined;
        del.driverName = undefined;
        del.driverPhone = undefined;
        del.driverAvatar = undefined;
        del.driverVehicleId = undefined;
        del.driverVehicleModel = undefined;
        del.driverVehicleNo = undefined;
        del.driverRating = undefined;
        del.driverLat = undefined;
        del.driverLng = undefined;
        del.driverHeading = undefined;
        del.driverSpeedKmph = undefined;
        del.cancellationReason = reason;
        del.cancelledByRole = auth.user.role;
        del.status = 'SEARCHING_FOR_DRIVER';
        del.updatedAt = nowIso;
        del.timeline.push({
          stage: 'SEARCHING_FOR_DRIVER',
          timestamp: nowIso,
          label: `Driver Cancelled (${prevDriverName}: ${reason}) • Re-broadcasting nearby fleet`,
          completed: true,
        });
        return { ok: true, customerId: del.customerId, trackingNumber: del.trackingNumber };
      });

      if (!res.ok) {
        return NextResponse.json({ success: false, error: res.error }, { status: res.status || 400 });
      }

      // Re-dispatch immediately to other online drivers
      dispatchDeliveryToDrivers(deliveryId);

      if (res.customerId) {
        sendPlatformNotification({
          userId: res.customerId,
          title: 'Re-assigning Driver Partner',
          message: `Previous partner cancelled (${reason}). Matching another nearby verified driver.`,
          type: 'DELIVERY',
          actionUrl: `/tracking/${deliveryId}`,
          channels: ['IN_APP', 'SMS'],
        });
        sendPlatformNotification({
          userId: 'usr_admin_01',
          title: `Driver Cancelled #${res.trackingNumber || deliveryId}`,
          message: `${auth.user.fullName} cancelled: ${reason}. Returned to driver matching.`,
          type: 'DISPATCH',
          actionUrl: '/admin?tab=deliveries',
          channels: ['IN_APP'],
        });
        publishRealtimeEvent({
          type: 'delivery:update',
          entityId: deliveryId,
          targetUserId: res.customerId,
          payload: { deliveryId, status: 'SEARCHING_FOR_DRIVER', cancellationReason: reason },
        });
      }

      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, message: 'Trip released and re-dispatched.' });
    }

    if (action === 'reportSos') {
      const deliveryId = String(body.deliveryId || '');
      const severity = (body.severity || 'BREAKDOWN') as
        | 'EMERGENCY'
        | 'BREAKDOWN'
        | 'ACCIDENT'
        | 'CUSTOMER_UNREACHABLE';
      const note = String(body.note || 'Immediate ops assistance needed');

      const result = mutatePlatformDb<{ ok: boolean; error?: string; delivery?: any }>(db => {
        const del = db.deliveries.find(d => d.id === deliveryId);
        if (!del) return { ok: false, error: 'Delivery not found.' };
        if (del.driverId !== auth.user.id && auth.user.role !== 'ADMIN') {
          return { ok: false, error: 'Unauthorized for this delivery.' };
        }
        if (!del.sosIncidents) del.sosIncidents = [];
        del.sosIncidents.unshift({
          id: `sos_${Date.now()}`,
          severity,
          note,
          reportedAt: nowIso,
          lat: body.lat ? Number(body.lat) : del.driverLat,
          lng: body.lng ? Number(body.lng) : del.driverLng,
          resolved: false,
        });
        del.updatedAt = nowIso;

        db.supportTickets.unshift({
          id: `tkt_sos_${Date.now()}`,
          userId: auth.user.id,
          name: auth.user.fullName,
          email: auth.user.email,
          phone: auth.user.phone,
          category: 'SAFETY',
          subject: `[${severity}] Driver SOS on #${del.trackingNumber}`,
          message: note,
          refCode: del.trackingNumber,
          status: 'OPEN',
          createdAt: nowIso,
        });
        return { ok: true, delivery: del };
      });

      if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: 400 });

      sendPlatformNotification({
        userId: result.delivery.customerId,
        title: `Trip Safety Alert #${result.delivery.trackingNumber}`,
        message: `Driver reported ${severity}: ${note}. Ops support has been alerted.`,
        type: 'DELIVERY',
        actionUrl: `/tracking/${deliveryId}`,
        channels: ['IN_APP', 'SMS'],
      });

      publishRealtimeEvent({
        type: 'delivery:update',
        entityId: deliveryId,
        targetUserId: result.delivery.customerId,
        payload: { sosAlert: { severity, note, reportedAt: nowIso } },
      });

      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, sosIncidents: result.delivery.sosIncidents });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
