import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import {
  dispatchDeliveryToDrivers,
  findEligibleVehicleForDriver,
  getDriverCompatibility,
  respondToDeliveryOffer,
  sweepExpiredDispatchOffers,
} from '@/lib/server/dispatchEngine';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { DEFAULT_VEHICLE_DIMENSIONS_CM, flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { DriverVehicleRecord } from '@/lib/server/platformTypes';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request, ['DRIVER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  await syncPlatformDbFromCloud();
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

  const nowMs = Date.now();
  const excludedDeliveryIds = new Set(
    db.dispatchOffers
      .filter(
        o =>
          o.driverId === auth.user.id &&
          (o.status === 'REJECTED' ||
            o.status === 'EXPIRED' ||
            (o.status === 'OFFERED' && new Date(o.expiresAt).getTime() <= nowMs))
      )
      .map(o => o.deliveryId)
  );

  const pendingOffers = canReceiveNewOffers
    ? db.dispatchOffers.filter(o => {
        if (o.status !== 'OFFERED' || new Date(o.expiresAt).getTime() <= nowMs) return false;
        if (auth.user.role === 'ADMIN') return true;
        if (o.driverId !== auth.user.id || !driver) return false;
        const del = db.deliveries.find(d => d.id === o.deliveryId);
        return del && !del.driverId ? Boolean(findEligibleVehicleForDriver(driver, del)) : false;
      })
    : [];

  const claimableDeliveries = canReceiveNewOffers
    ? db.deliveries.filter(d => {
        const claimable = ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'].includes(d.status);
        if (!claimable || d.driverId) return false;
        if (auth.user.role !== 'ADMIN' && excludedDeliveryIds.has(d.id)) return false;
        return true;
      })
    : [];

  const hasActiveTrip = driver
    ? db.deliveries.some(
        d =>
          d.driverId === driver.userId &&
          !['DELIVERED', 'CANCELLED', 'DRAFT', 'AWAITING_PAYMENT'].includes(d.status)
      )
    : false;

  const enrichWithCompatibility = (d: any) => {
    const compat =
      auth.user.role === 'ADMIN' && !driver
        ? {
            eligible: false,
            vehicle: null,
            needsVehicleSwitch: false,
            reason: 'Admin preview mode — assign a driver from Admin Console or sign in as a Driver.',
          }
        : getDriverCompatibility(driver, d, { hasActiveTrip });
    return {
      ...sanitizeDeliveryForViewer(d, auth.user),
      compatibility: {
        eligible: compat.eligible,
        reason: compat.reason || null,
        needsVehicleSwitch: compat.needsVehicleSwitch,
        matchingVehicleId: compat.vehicle?.id || null,
        matchingVehicleModel: compat.vehicle?.vehicleModel || null,
      },
    };
  };

  // Open broadcast bookings strictly compatible with driver's Admin-approved vehicles
  const openRadarJobs = claimableDeliveries
    .filter(d => {
      if (auth.user.role === 'ADMIN') return true;
      return driver ? Boolean(findEligibleVehicleForDriver(driver, d)) : false;
    })
    .map(enrichWithCompatibility);

  // All unclaimed claimable bookings across the fleet (for "All Fleet" view when Online)
  const allFleetRadarJobs = claimableDeliveries.map(enrichWithCompatibility);

  // Restrict fleetDeliveries for DRIVER strictly to their own assigned/booked deliveries
  const fleetDeliveries = db.deliveries
    .filter(d => {
      if (['DRAFT', 'CANCELLED'].includes(d.status)) return false;
      if (auth.user.role === 'ADMIN') return true;
      return d.driverId === auth.user.id || d.customerId === auth.user.id;
    })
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
    allFleetRadarJobs,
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
    await syncPlatformDbFromCloud();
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

    if (action === 'updateVehicle') {
      const vehicleId = String(body.vehicleId || '');
      const vehicleType = body.vehicleType ? (String(body.vehicleType) as DeliveryVehicleType) : undefined;
      const vehicleModel = body.vehicleModel !== undefined ? String(body.vehicleModel).trim() : undefined;
      const regNumber = body.regNumber !== undefined ? String(body.regNumber).trim().toUpperCase() : undefined;
      const rcNumber = body.rcNumber !== undefined ? String(body.rcNumber).trim().toUpperCase() : undefined;

      if (!vehicleId) {
        return NextResponse.json({ success: false, error: 'vehicleId is required.' }, { status: 400 });
      }
      if (vehicleModel !== undefined && vehicleModel.length < 2) {
        return NextResponse.json({ success: false, error: 'Enter a valid vehicle model.' }, { status: 400 });
      }
      if (regNumber !== undefined && regNumber.length < 4) {
        return NextResponse.json({ success: false, error: 'Enter a valid registration number.' }, { status: 400 });
      }

      const updated = mutatePlatformDb<{ ok: boolean; error?: string; driver?: any; vehicle?: DriverVehicleRecord }>(db => {
        const drv = db.drivers.find(d => d.userId === auth.user.id);
        if (!drv) return { ok: false, error: 'Driver profile not found.' };
        const veh = (drv.vehicles || []).find(v => v.id === vehicleId);
        if (!veh) return { ok: false, error: 'Vehicle not found on your profile.' };

        if (vehicleType) {
          const cat = db.vehicleCategories.find(c => c.type === vehicleType);
          const dims = DEFAULT_VEHICLE_DIMENSIONS_CM[vehicleType];
          veh.vehicleType = vehicleType;
          if (cat) {
            veh.maxLengthCm = cat.maxLengthCm ?? veh.maxLengthCm;
            veh.maxWidthCm = cat.maxWidthCm ?? veh.maxWidthCm;
            veh.maxHeightCm = cat.maxHeightCm ?? veh.maxHeightCm;
            veh.dimensionsLabel = cat.dimensionsLabel || veh.dimensionsLabel;
          } else if (dims) {
            veh.maxLengthCm = dims.maxLengthCm;
            veh.maxWidthCm = dims.maxWidthCm;
            veh.maxHeightCm = dims.maxHeightCm;
          }
        }
        if (vehicleModel !== undefined) veh.vehicleModel = vehicleModel;
        if (regNumber !== undefined) veh.regNumber = regNumber;
        if (rcNumber !== undefined) veh.rcNumber = rcNumber;
        if (body.maxPayloadKg !== undefined && Number(body.maxPayloadKg) > 0) {
          veh.maxPayloadKg = Number(body.maxPayloadKg);
        }
        if (body.insuranceNumber !== undefined) veh.insuranceNumber = String(body.insuranceNumber).trim().toUpperCase() || 'PENDING-INS';
        if (body.fitnessCertNo !== undefined) veh.fitnessCertNo = String(body.fitnessCertNo).trim().toUpperCase() || 'PENDING-FIT';
        if (body.pollutionCertNo !== undefined) veh.pollutionCertNo = String(body.pollutionCertNo).trim().toUpperCase() || 'PENDING-PUC';
        if (Array.isArray(body.vehiclePhotos) && body.vehiclePhotos.length > 0) {
          veh.vehiclePhotos = body.vehiclePhotos.slice(0, 5);
        }

        // Driver-corrected details must be re-verified before dispatch
        veh.kycStatus = 'PENDING_REVIEW';
        veh.isActive = false;
        veh.reviewNotes = undefined;
        veh.updatedAt = nowIso;

        const isPrimary = drv.activeVehicleId === veh.id || (drv.vehicles || []).length === 1;
        if (isPrimary) {
          if (vehicleType) drv.vehicleType = veh.vehicleType;
          drv.vehicleModel = veh.vehicleModel;
          drv.vehicleRegNumber = veh.regNumber;
          drv.maxPayloadKg = veh.maxPayloadKg;
          drv.rcNumber = veh.rcNumber;
          drv.insuranceNumber = veh.insuranceNumber;
          drv.fitnessCertNo = veh.fitnessCertNo;
          drv.pollutionCertNo = veh.pollutionCertNo;
        }
        drv.updatedAt = nowIso;

        db.kycDocuments.forEach(doc => {
          if (doc.userId !== auth.user.id) return;
          const type = doc.docType.toUpperCase();
          if (type.startsWith('VEHICLE_RC')) {
            doc.docNumber = veh.rcNumber;
            doc.status = 'PENDING_REVIEW';
          } else if (type.startsWith('VEHICLE_INSURANCE')) {
            doc.docNumber = veh.insuranceNumber;
            doc.status = 'PENDING_REVIEW';
          } else if (type.startsWith('FITNESS_CERT')) {
            doc.docNumber = veh.fitnessCertNo;
            doc.status = 'PENDING_REVIEW';
          } else if (type.startsWith('POLLUTION_CERT')) {
            doc.docNumber = veh.pollutionCertNo;
            doc.status = 'PENDING_REVIEW';
          }
        });

        return { ok: true, driver: drv, vehicle: veh };
      });

      if (!updated.ok) {
        return NextResponse.json({ success: false, error: updated.error }, { status: 400 });
      }
      await flushPlatformDbToCloud();

      sendPlatformNotification({
        userId: 'usr_admin_01',
        title: 'Driver updated vehicle details',
        message: `${auth.user.fullName} submitted corrected details for ${updated.vehicle?.vehicleModel} (${updated.vehicle?.regNumber}). Awaiting admin verification.`,
        type: 'KYC',
        actionUrl: '/admin?tab=drivers',
        channels: ['IN_APP'],
      });

      return NextResponse.json({ success: true, driver: updated.driver, vehicle: updated.vehicle });
    }

    if (action === 'updateKycDetails') {
      const dl = String(body.drivingLicense || '').trim().toUpperCase();
      const pan = String(body.panNumber || '').trim().toUpperCase();
      const aadhaar = String(body.aadhaarNumber || '').replace(/\D/g, '');

      if (!dl && !pan && aadhaar.length < 4) {
        return NextResponse.json(
          { success: false, error: 'Enter a driving licence, PAN, or the last 4 Aadhaar digits.' },
          { status: 400 }
        );
      }

      const updated = mutatePlatformDb<{ ok: boolean; error?: string; driver?: any }>(db => {
        const drv = db.drivers.find(d => d.userId === auth.user.id);
        if (!drv) return { ok: false, error: 'Driver profile not found.' };

        if (dl) drv.drivingLicense = dl;
        if (pan) drv.panNumber = pan;
        if (aadhaar.length >= 4) drv.aadhaarMasked = `XXXX-XXXX-${aadhaar.slice(-4)}`;

        db.kycDocuments.forEach(doc => {
          if (doc.userId !== auth.user.id) return;
          const type = doc.docType.toUpperCase();
          if (dl && type === 'DRIVING_LICENCE') {
            doc.docNumber = dl;
            doc.status = 'PENDING_REVIEW';
          } else if (pan && type === 'PAN') {
            doc.docNumber = pan;
            doc.status = 'PENDING_REVIEW';
          } else if (aadhaar.length >= 4 && type === 'AADHAAR') {
            doc.docNumber = drv.aadhaarMasked;
            doc.status = 'PENDING_REVIEW';
          }
        });

        // Any identity edit needs a fresh admin review
        drv.kycStatus = 'PENDING_REVIEW';
        drv.updatedAt = nowIso;

        const usr = db.users.find(u => u.id === auth.user.id);
        if (usr) usr.isVerified = false;

        return { ok: true, driver: drv };
      });

      if (!updated.ok) {
        return NextResponse.json({ success: false, error: updated.error }, { status: 400 });
      }
      await flushPlatformDbToCloud();

      sendPlatformNotification({
        userId: 'usr_admin_01',
        title: 'Driver updated KYC details',
        message: `${auth.user.fullName} submitted identity details for verification.`,
        type: 'KYC',
        actionUrl: '/admin?tab=drivers',
        channels: ['IN_APP'],
      });

      return NextResponse.json({ success: true, driver: updated.driver });
    }

    if (action === 'switchVehicle') {
      const targetVehicleId = String(body.vehicleId || '').trim();
      if (!targetVehicleId) {
        return NextResponse.json({ success: false, error: 'vehicleId is required.' }, { status: 400 });
      }
      const switched = mutatePlatformDb<{ ok: boolean; status: number; error?: string; driver?: any }>(db => {
        const drv = db.drivers.find(d => d.userId === auth.user.id);
        if (!drv) return { ok: false, status: 404, error: 'Driver profile not found.' };
        const chosenVeh = (drv.vehicles || []).find(
          v => v.id === targetVehicleId && v.kycStatus === 'APPROVED'
        );
        if (!chosenVeh) {
          return {
            ok: false,
            status: 403,
            error: 'Selected vehicle is either not verified/approved by Admin or does not belong to you.',
          };
        }
        drv.activeVehicleId = chosenVeh.id;
        drv.vehicleType = chosenVeh.vehicleType;
        drv.vehicleModel = chosenVeh.vehicleModel;
        drv.vehicleRegNumber = chosenVeh.regNumber;
        drv.maxPayloadKg = chosenVeh.maxPayloadKg;
        for (const v of drv.vehicles || []) {
          v.isActive = v.id === chosenVeh.id;
        }
        drv.updatedAt = nowIso;
        return { ok: true, status: 200, driver: drv };
      });
      if (!switched.ok) {
        return NextResponse.json({ success: false, error: switched.error }, { status: switched.status });
      }
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, driver: switched.driver });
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
        vehicleId: body.vehicleId ? String(body.vehicleId) : undefined,
      });

      if (!outcome.success) {
        return NextResponse.json({ success: false, error: outcome.error }, { status: outcome.status });
      }
      await flushPlatformDbToCloud();
      return NextResponse.json({
        success: true,
        decision,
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
