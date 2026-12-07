import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import {
  dispatchDeliveryToDrivers,
  findEligibleVehicleForDriver,
  respondToDeliveryOffer,
  sweepExpiredDispatchOffers,
} from '@/lib/server/dispatchEngine';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { DEFAULT_VEHICLE_DIMENSIONS_CM, flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb } from '@/lib/server/platformStore';
import type { DriverVehicleRecord } from '@/lib/server/platformTypes';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  const swept = sweepExpiredDispatchOffers();
  if (Array.isArray(swept) ? swept.length > 0 : Boolean(swept)) {
    await flushPlatformDbToCloud();
  }

  const db = readPlatformDb();
  const driver = db.drivers.find(d => d.userId === auth.user.id) || null;
  const kycDocuments = db.kycDocuments.filter(k => k.userId === auth.user.id);

  const canReceiveNewOffers =
    auth.user.role === 'ADMIN' ||
    Boolean(driver && driver.isOnline && driver.isOnDuty && driver.kycStatus === 'APPROVED');

  const pendingOffers = canReceiveNewOffers
    ? db.dispatchOffers.filter(o => {
        if (o.status !== 'OFFERED' || new Date(o.expiresAt).getTime() <= Date.now()) return false;
        if (auth.user.role === 'ADMIN') return true;
        if (o.driverId !== auth.user.id || !driver) return false;
        const del = db.deliveries.find(d => d.id === o.deliveryId);
        return del ? Boolean(findEligibleVehicleForDriver(driver, del)) : false;
      })
    : [];

  // Open broadcast bookings strictly compatible with driver's Admin-approved vehicles
  const openRadarJobs = canReceiveNewOffers
    ? db.deliveries
        .filter(d => {
          const claimable = ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'].includes(d.status);
          if (!claimable || d.driverId) return false;
          if (auth.user.role === 'ADMIN') return true;
          return driver ? Boolean(findEligibleVehicleForDriver(driver, d)) : false;
        })
        .map(d => sanitizeDeliveryForViewer(d, auth.user))
    : [];

  // Fleet-wide live active/linked deliveries for visibility (strictly sanitized)
  const fleetDeliveries = db.deliveries
    .filter(d => !['DRAFT', 'CANCELLED'].includes(d.status))
    .map(d => sanitizeDeliveryForViewer(d, auth.user));

  const driverPayouts = db.payouts.filter(
    p => auth.user.role === 'ADMIN' || p.driverId === auth.user.id
  );
  const driverEarnings = db.driverEarnings.filter(
    e => auth.user.role === 'ADMIN' || e.driverId === auth.user.id
  );

  return NextResponse.json({
    success: true,
    driver,
    kycDocuments,
    pendingOffers,
    openRadarJobs,
    fleetDeliveries,
    driverPayouts,
    driverEarnings,
    vehicleCategories: db.vehicleCategories.filter(v => v.isAvailable),
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const action = body.action;
    const nowIso = new Date().toISOString();

    if (action === 'toggleDuty') {
      const updated = mutatePlatformDb(db => {
        const drv = db.drivers.find(d => d.userId === auth.user.id);
        if (!drv) return null;
        const approvedVehicles = (drv.vehicles || []).filter(v => v.kycStatus === 'APPROVED');

        if ((body.isOnline || body.isOnDuty) && drv.kycStatus !== 'APPROVED') {
          throw new Error(
            `Account KYC status is ${drv.kycStatus}. Wait for Admin identity approval before going On-Duty.`
          );
        }
        if ((body.isOnline || body.isOnDuty) && approvedVehicles.length === 0) {
          throw new Error(
            'At least one registered vehicle must be approved by Admin before going Online.'
          );
        }
        if (typeof body.isOnline === 'boolean') drv.isOnline = body.isOnline;
        if (typeof body.isOnDuty === 'boolean') drv.isOnDuty = body.isOnDuty;
        if (typeof body.lat === 'number' && typeof body.lng === 'number') {
          drv.currentLat = body.lat;
          drv.currentLng = body.lng;
        }
        if (typeof body.trackingPermissionGranted === 'boolean') {
          drv.trackingPermissionGranted = body.trackingPermissionGranted;
        }

        // Switch active vehicle ONLY among Admin-APPROVED vehicles owned by this driver
        if (body.vehicleId) {
          const chosenVeh = approvedVehicles.find(v => v.id === body.vehicleId);
          if (!chosenVeh) {
            throw new Error(
              'Selected vehicle is either not verified/approved by Admin or does not belong to you.'
            );
          }
          drv.activeVehicleId = chosenVeh.id;
          drv.vehicleType = chosenVeh.vehicleType;
          drv.vehicleModel = chosenVeh.vehicleModel;
          drv.vehicleRegNumber = chosenVeh.regNumber;
          drv.maxPayloadKg = chosenVeh.maxPayloadKg;
          for (const v of drv.vehicles || []) {
            v.isActive = v.id === chosenVeh.id;
          }
        }
        drv.updatedAt = nowIso;
        return drv;
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, driver: updated });
    }

    if (action === 'addVehicle') {
      const vehicleType = String(body.vehicleType || '') as DeliveryVehicleType;
      const vehicleModel = String(body.vehicleModel || '').trim();
      const regNumber = String(body.regNumber || '').trim().toUpperCase();
      const rcNumber = String(body.rcNumber || regNumber).trim().toUpperCase();
      const insuranceNumber = String(body.insuranceNumber || '').trim();
      const fitnessCertNo = String(body.fitnessCertNo || '').trim();
      const pollutionCertNo = String(body.pollutionCertNo || '').trim();

      if (!vehicleType || !vehicleModel || !regNumber || !rcNumber) {
        return NextResponse.json(
          { success: false, error: 'Vehicle category, model, registration number and RC number are required.' },
          { status: 400 }
        );
      }

      const added = mutatePlatformDb<{ ok: boolean; error?: string; driver?: any; vehicle?: DriverVehicleRecord }>(db => {
        const drv = db.drivers.find(d => d.userId === auth.user.id);
        if (!drv) return { ok: false, error: 'Driver profile not found.' };
        const cat = db.vehicleCategories.find(c => c.type === vehicleType);
        const dims = DEFAULT_VEHICLE_DIMENSIONS_CM[vehicleType] || { maxLengthCm: 150, maxWidthCm: 120, maxHeightCm: 120 };
        const existingDup = (drv.vehicles || []).some(v => v.regNumber.toUpperCase() === regNumber);
        if (existingDup) {
          return { ok: false, error: `Vehicle registration ${regNumber} is already added to your profile.` };
        }

        const newVeh: DriverVehicleRecord = {
          id: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          driverId: drv.userId,
          vehicleType,
          vehicleModel,
          regNumber,
          maxPayloadKg: Math.max(5, Number(body.maxPayloadKg) || cat?.maxPayloadKg || 500),
          maxLengthCm: Number(body.maxLengthCm) || cat?.maxLengthCm || dims.maxLengthCm,
          maxWidthCm: Number(body.maxWidthCm) || cat?.maxWidthCm || dims.maxWidthCm,
          maxHeightCm: Number(body.maxHeightCm) || cat?.maxHeightCm || dims.maxHeightCm,
          dimensionsLabel:
            String(body.dimensionsLabel || '').trim() ||
            cat?.dimensionsLabel ||
            `${dims.maxLengthCm} x ${dims.maxWidthCm} x ${dims.maxHeightCm} cm`,
          vehiclePhotos: Array.isArray(body.vehiclePhotos) ? body.vehiclePhotos.slice(0, 5) : [],
          rcNumber,
          rcDocUrl: body.rcDocUrl ? String(body.rcDocUrl) : undefined,
          insuranceNumber: insuranceNumber || 'PENDING-INS',
          insuranceDocUrl: body.insuranceDocUrl ? String(body.insuranceDocUrl) : undefined,
          fitnessCertNo: fitnessCertNo || 'PENDING-FIT',
          fitnessDocUrl: body.fitnessDocUrl ? String(body.fitnessDocUrl) : undefined,
          pollutionCertNo: pollutionCertNo || 'PENDING-PUC',
          pucDocUrl: body.pucDocUrl ? String(body.pucDocUrl) : undefined,
          otherDocs: Array.isArray(body.otherDocs) ? body.otherDocs : undefined,
          kycStatus: 'PENDING_REVIEW',
          isActive: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        if (!drv.vehicles) drv.vehicles = [];
        drv.vehicles.push(newVeh);
        drv.updatedAt = nowIso;

        // Also store documents in KYC document table for Admin review trail
        const docEntries: Array<[string, string, string | undefined]> = [
          [`VEHICLE_RC (${regNumber})`, rcNumber, newVeh.rcDocUrl],
          [`VEHICLE_INSURANCE (${regNumber})`, newVeh.insuranceNumber, newVeh.insuranceDocUrl],
          [`FITNESS_CERT (${regNumber})`, newVeh.fitnessCertNo, newVeh.fitnessDocUrl],
        ];
        for (const [docType, docNum, url] of docEntries) {
          db.kycDocuments.unshift({
            id: `kyc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            userId: drv.userId,
            docType,
            docNumber: docNum,
            fileUrl: url || 'https://images.unsplash.com/photo-1589829085413-56de8ae18c73?auto=format&fit=crop&w=600&q=80',
            status: 'PENDING_REVIEW',
            createdAt: nowIso,
          });
        }

        return { ok: true, driver: drv, vehicle: newVeh };
      });

      if (!added.ok) {
        return NextResponse.json({ success: false, error: added.error }, { status: 400 });
      }
      await flushPlatformDbToCloud();

      sendPlatformNotification({
        userId: 'usr_admin_01',
        title: `New Driver Vehicle Verification Request`,
        message: `${auth.user.fullName} submitted ${vehicleModel} (${regNumber}) for Admin approval.`,
        type: 'KYC',
        actionUrl: '/admin?tab=drivers',
        channels: ['IN_APP'],
      });

      return NextResponse.json({ success: true, driver: added.driver, vehicle: added.vehicle }, { status: 201 });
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
      await flushPlatformDbToCloud();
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
            createdAt: nowIso,
          });
          if (drv.kycStatus === 'NOT_SUBMITTED' || drv.kycStatus === 'REJECTED') {
            drv.kycStatus = 'UNDER_REVIEW';
          }
        }
        drv.updatedAt = nowIso;
        return drv;
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, driver: updated });
    }

    if (action === 'retryDispatch' && body.deliveryId) {
      const res = dispatchDeliveryToDrivers(String(body.deliveryId), {
        expandRadius: Boolean(body.expandRadius),
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, ...res });
    }

    return NextResponse.json({ success: false, error: 'Unsupported dispatch action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
