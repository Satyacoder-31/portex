import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import {
  dispatchDeliveryToDrivers,
  respondToDeliveryOffer,
} from '@/lib/server/dispatchEngine';
import { mutatePlatformDb, readPlatformDb } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  const db = readPlatformDb();
  const driver = db.drivers.find(d => d.userId === auth.user.id) || null;
  const kycDocuments = db.kycDocuments.filter(k => k.userId === auth.user.id);

  const canReceiveNewOffers = auth.user.role === 'ADMIN' || Boolean(driver && driver.isOnline && driver.isOnDuty && driver.kycStatus === 'APPROVED');

  const pendingOffers = canReceiveNewOffers
    ? db.dispatchOffers.filter(
        o =>
          (auth.user.role === 'ADMIN' || o.driverId === auth.user.id) &&
          o.status === 'OFFERED' &&
          new Date(o.expiresAt).getTime() > Date.now()
      )
    : [];

  // Include all compatible open broadcast bookings from small 2-wheelers up to driver's max payload capacity
  const openRadarJobs = canReceiveNewOffers
    ? db.deliveries
        .filter(d => {
          const claimable = ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'].includes(d.status);
          if (!claimable || d.driverId) return false;
          if (auth.user.role === 'ADMIN') return true;
          return driver && driver.kycStatus === 'APPROVED' && d.packageWeightKg <= driver.maxPayloadKg;
        })
        .sort((a, b) => {
          const aExact = driver && a.vehicleType === driver.vehicleType ? 0 : 1;
          const bExact = driver && b.vehicleType === driver.vehicleType ? 0 : 1;
          return aExact - bExact;
        })
        .map(d => sanitizeDeliveryForViewer(d, auth.user))
    : [];

  // Fleet-wide live active/linked deliveries across all vehicle classes (2-Wheelers -> 14ft Trucks)
  const fleetDeliveries = db.deliveries
    .filter(d => !['DRAFT', 'CANCELLED'].includes(d.status))
    .map(d => sanitizeDeliveryForViewer(d, auth.user));

  const driverPayouts = db.payouts.filter(
    p => auth.user.role === 'ADMIN' || p.driverId === auth.user.id
  );

  return NextResponse.json({
    success: true,
    driver,
    kycDocuments,
    pendingOffers,
    openRadarJobs,
    fleetDeliveries,
    driverPayouts,
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const action = body.action;

    if (action === 'toggleDuty') {
      const updated = mutatePlatformDb(db => {
        const drv = db.drivers.find(d => d.userId === auth.user.id);
        if (!drv) return null;
        if (drv.kycStatus !== 'APPROVED' && (body.isOnline || body.isOnDuty)) {
          throw new Error(`Account KYC status is ${drv.kycStatus}. Wait for Admin approval before going On-Duty.`);
        }
        if (typeof body.isOnline === 'boolean') drv.isOnline = body.isOnline;
        if (typeof body.isOnDuty === 'boolean') drv.isOnDuty = body.isOnDuty;
        if (typeof body.lat === 'number' && typeof body.lng === 'number') {
          drv.currentLat = body.lat;
          drv.currentLng = body.lng;
        }
        if (body.vehicleType) {
          const cat = db.vehicleCategories.find(v => v.type === body.vehicleType);
          if (cat) {
            drv.vehicleType = cat.type;
            drv.maxPayloadKg = cat.maxPayloadKg;
            drv.vehicleModel = cat.name;
          }
        }
        drv.updatedAt = new Date().toISOString();
        return drv;
      });
      return NextResponse.json({ success: true, driver: updated });
    }

    if (action === 'respond') {
      const deliveryId = String(body.deliveryId || '');
      const decision = body.decision === 'REJECT' ? 'REJECT' : 'ACCEPT';
      if (!deliveryId) {
        return NextResponse.json({ success: false, error: 'deliveryId is required.' }, { status: 400 });
      }
      const outcome = respondToDeliveryOffer({
        deliveryId,
        driverUserId: auth.user.id,
        decision,
        offerId: body.offerId ? String(body.offerId) : undefined,
      });

      if (!outcome.success) {
        return NextResponse.json({ success: false, error: outcome.error }, { status: outcome.status });
      }
      return NextResponse.json({
        success: true,
        message: outcome.message,
        delivery: sanitizeDeliveryForViewer(outcome.delivery, auth.user),
      });
    }

    if (action === 'updateKycProfile') {
      const updated = mutatePlatformDb(db => {
        const drv = db.drivers.find(d => d.userId === auth.user.id);
        if (!drv) return null;
        if (body.residentialAddress) drv.residentialAddress = String(body.residentialAddress).trim();
        if (body.preferredArea) drv.preferredArea = String(body.preferredArea).trim();
        if (body.vehiclePhotoUrl) {
          drv.vehiclePhotos = [String(body.vehiclePhotoUrl).trim(), ...(drv.vehiclePhotos || [])].slice(0, 5);
        }
        if (body.docType && body.docUrl) {
          db.kycDocuments.unshift({
            id: `kyc_${Date.now()}`,
            userId: auth.user.id,
            docType: String(body.docType),
            docNumber: String(body.docNumber || drv.vehicleRegNumber),
            fileUrl: String(body.docUrl),
            status: 'UNDER_REVIEW',
            createdAt: new Date().toISOString(),
          });
          if (drv.kycStatus === 'NOT_SUBMITTED' || drv.kycStatus === 'REJECTED') {
            drv.kycStatus = 'UNDER_REVIEW';
          }
        }
        drv.updatedAt = new Date().toISOString();
        return drv;
      });
      return NextResponse.json({ success: true, driver: updated });
    }

    if (action === 'retryDispatch' && body.deliveryId) {
      const res = dispatchDeliveryToDrivers(String(body.deliveryId), {
        expandRadius: Boolean(body.expandRadius),
      });
      return NextResponse.json({ success: true, ...res });
    }

    return NextResponse.json({ success: false, error: 'Unsupported dispatch action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
