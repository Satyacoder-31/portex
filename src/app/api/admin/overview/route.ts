import { NextResponse } from 'next/server';
import { requireUser, sanitizeUser } from '@/lib/server/authService';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { isRazorpayConfigured, processRefund, releaseOrderEscrowSettlement } from '@/lib/server/paymentService';
import { isPostgresConfigured } from '@/lib/server/prismaClient';
import { getOlaCredentials } from '@/lib/server/olaMapsClient';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, reconcilePartnerProfiles, syncPlatformDbFromCloud, writePlatformDb } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

function toCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(request: Request) {
  const auth = await requireUser(request, ['ADMIN']);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const exportMode = searchParams.get('export');
  const dataset = searchParams.get('dataset') || 'deliveries';

  // Force a cloud read so freshly registered drivers/sellers show up even when this
  // serverless instance is still holding an older snapshot.
  const db = await syncPlatformDbFromCloud(true);

  // Repair partner accounts created without a profile (e.g. Google sign-up) so every
  // KYC submission is visible on the approval desks.
  const repair = reconcilePartnerProfiles(db);
  if (repair.createdDrivers || repair.createdSellers || repair.createdDocs || repair.updatedDocs) {
    writePlatformDb(db);
    await flushPlatformDbToCloud(db);
  }

  if (exportMode === 'csv') {
    let headers: string[] = [];
    let rows: unknown[][] = [];

    if (dataset === 'payments') {
      headers = ['PaymentID', 'EntityType', 'EntityID', 'Provider', 'OrderID', 'Method', 'AmountINR', 'Status', 'CreatedAt'];
      rows = db.payments.map(p => [p.id, p.entityType, p.entityId, p.provider, p.providerOrderId, p.method, p.amount, p.status, p.createdAt]);
    } else if (dataset === 'payouts') {
      headers = ['PayoutID', 'DriverID', 'DriverName', 'AmountINR', 'BankAccount', 'Status', 'ReferenceID', 'CreatedAt'];
      rows = db.payouts.map(p => [p.id, p.driverId, p.driverName, p.amount, p.bankAccount, p.status, p.referenceId, p.createdAt]);
    } else if (dataset === 'settlements') {
      headers = ['SettlementID', 'SellerName', 'OrderID', 'GrossAmount', 'PlatformFee', 'NetAmount', 'Status', 'ReferenceID', 'SettledAt'];
      rows = db.settlements.map(s => [s.id, s.sellerName, s.orderId, s.grossAmount, s.feeAmount, s.netAmount, s.status, s.referenceId, s.settledAt || '']);
    } else {
      headers = ['TrackingNo', 'Customer', 'VehicleType', 'Driver', 'Status', 'PickupCity', 'DistanceKm', 'Subtotal', 'GST', 'TotalFare', 'DriverEarning', 'PaymentStatus', 'CreatedAt'];
      rows = db.deliveries.map(d => [
        d.trackingNumber,
        d.customerName,
        d.vehicleType,
        d.driverName || 'UNASSIGNED',
        d.status,
        d.pickup.city,
        d.distanceKm,
        d.pricing.subtotal,
        d.pricing.gstAmount,
        d.pricing.totalAmount,
        d.pricing.driverEarning,
        d.paymentStatus,
        d.createdAt,
      ]);
    }

    const csv = [headers.map(toCsvCell).join(','), ...rows.map(r => r.map(toCsvCell).join(','))].join('\n');
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="portex_${dataset}_${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const totalCustomers = db.users.filter(u => u.role === 'BUYER' || u.role === 'ENTERPRISE').length;
  const pendingDriverKyc = db.drivers.filter(
    d => d.kycStatus === 'PENDING_REVIEW' || d.kycStatus === 'UNDER_REVIEW'
  ).length;
  const pendingSellerKyc = db.sellers.filter(
    s => s.kycStatus === 'PENDING_REVIEW' || s.kycStatus === 'UNDER_REVIEW'
  ).length;
  const pendingVehicleApprovals = db.drivers.reduce(
    (sum, d) =>
      sum +
      (d.vehicles || []).filter(
        v => v.kycStatus === 'PENDING_REVIEW' || v.kycStatus === 'UNDER_REVIEW'
      ).length,
    0
  );
  const activeDeliveries = db.deliveries.filter(
    d => !['DELIVERED', 'CANCELLED', 'DRAFT'].includes(d.status)
  ).length;
  const completedDeliveries = db.deliveries.filter(d => d.status === 'DELIVERED').length;
  const cancelledDeliveries = db.deliveries.filter(d => d.status === 'CANCELLED').length;
  const logisticsRevenue = db.deliveries
    .filter(d => d.status !== 'CANCELLED')
    .reduce((acc, d) => acc + d.pricing.platformCommission, 0);
  const gmvOrders = db.orders.reduce((acc, o) => acc + o.totalAmount, 0);
  const gmvDeliveries = db.deliveries.reduce((acc, d) => acc + d.pricing.totalAmount, 0);
  const totalPayouts = db.payouts.reduce((acc, p) => acc + p.amount, 0);
  const totalRefunds = db.refunds.reduce((acc, r) => acc + r.amount, 0);
  const heldEscrow = db.orders
    .filter(o => o.escrowStatus === 'HELD_IN_PROVIDER_SETTLEMENT' || o.escrowStatus === 'RELEASE_ELIGIBLE')
    .reduce((acc, o) => acc + o.productPrice, 0);

  const ola = getOlaCredentials();
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);
  const todayRevenue = db.deliveries
    .filter(d => d.status !== 'CANCELLED' && d.createdAt.startsWith(todayStr))
    .reduce((acc, d) => acc + d.pricing.totalAmount, 0);
  const monthlyRevenue = db.deliveries
    .filter(d => d.status !== 'CANCELLED' && d.createdAt.startsWith(monthPrefix))
    .reduce((acc, d) => acc + d.pricing.totalAmount, 0);

  const vehicleRevenueBreakdown = db.vehicleCategories.map(v => {
    const matched = db.deliveries.filter(d => d.vehicleType === v.type && d.status !== 'CANCELLED');
    return {
      vehicleType: v.type,
      name: v.name,
      bookingsCount: matched.length,
      gmv: Math.round(matched.reduce((a, b) => a + b.pricing.totalAmount, 0) * 100) / 100,
    };
  });

  return NextResponse.json({
    success: true,
    kpis: {
      totalUsers: db.users.length,
      totalCustomers,
      totalDrivers: db.drivers.length,
      totalSellers: db.sellers.length,
      pendingDriverKyc,
      pendingSellerKyc,
      pendingVehicleApprovals,
      activeDeliveries,
      completedDeliveries,
      cancelledDeliveries,
      totalBookings: db.deliveries.length,
      totalListings: db.listings.length,
      pendingListings: db.listings.filter(l => l.verificationStatus === 'PENDING').length,
      totalOrders: db.orders.length,
      gmvTotal: Math.round((gmvOrders + gmvDeliveries) * 100) / 100,
      todayRevenue: Math.round(todayRevenue * 100) / 100,
      monthlyRevenue: Math.round(monthlyRevenue * 100) / 100,
      platformRevenue: Math.round((logisticsRevenue + db.orders.reduce((a, o) => a + o.platformFee, 0)) * 100) / 100,
      totalPayouts: Math.round(totalPayouts * 100) / 100,
      totalRefunds: Math.round(totalRefunds * 100) / 100,
      heldEscrow: Math.round(heldEscrow * 100) / 100,
      openDisputes: db.disputes.filter(d => d.status === 'OPEN').length,
      openTickets: db.supportTickets.filter(t => t.status === 'OPEN').length,
      pendingWithdrawals: db.withdrawalRequests.filter(w => w.status === 'PENDING').length,
    },
    users: db.users.map(sanitizeUser),
    drivers: db.drivers,
    sellers: db.sellers.map(s => {
      const usr = db.users.find(u => u.id === s.userId);
      const sellerDocs = db.kycDocuments.filter(
        k => k.userId === s.userId && k.docType.startsWith('SELLER_')
      );
      return {
        ...s,
        fullName: usr?.fullName || s.storeName,
        email: usr?.email || '',
        phone: usr?.phone || '',
        avatarUrl: s.profilePhotoUrl || usr?.avatarUrl || '',
        documents: sellerDocs,
      };
    }),
    orders: db.orders.map(o => ({
      ...o,
      linkedDelivery: o.deliveryId ? db.deliveries.find(d => d.id === o.deliveryId) || null : null,
    })),
    listings: db.listings,
    deliveries: db.deliveries,
    kycDocuments: db.kycDocuments,
    driverEarnings: db.driverEarnings,
    verificationLogs: db.verificationLogs.slice(0, 100),
    vehicleCategories: db.vehicleCategories,
    serviceAreas: db.serviceAreas,
    coupons: db.coupons,
    subscriptionPlans: db.subscriptionPlans,
    payments: db.payments,
    refunds: db.refunds,
    payouts: db.payouts,
    withdrawalRequests: db.withdrawalRequests,
    settlements: db.settlements,
    disputes: db.disputes,
    supportTickets: db.supportTickets,
    referralTransactions: db.referralTransactions,
    businessAccounts: db.businessAccounts,
    recurringBookings: db.recurringBookings,
    vehicleRevenueBreakdown,
    adminLogs: db.adminLogs.slice(0, 100),
    settings: db.settings,
    integrations: {
      postgresDatabase: isPostgresConfigured(),
      olaMaps: Boolean(ola.apiKey && ola.clientId && ola.clientSecret),
      razorpay: isRazorpayConfigured(),
      googleOAuth: Boolean(process.env.GOOGLE_CLIENT_ID),
      smsGateway: Boolean(process.env.TWILIO_ACCOUNT_SID || process.env.MSG91_AUTH_KEY),
      emailSmtp: Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST),
    },
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request, ['ADMIN']);
  if (!auth.ok) return auth.response;

  const response = await (async (): Promise<NextResponse> => {
  try {
    const body = await request.json();
    const action = body.action;
    const nowIso = new Date().toISOString();

    if (action === 'reviewDriverKyc') {
      const driverUserId = String(body.userId || '');
      const decision = body.decision as 'APPROVED' | 'REJECTED' | 'SUSPENDED';

      const drv = mutatePlatformDb(db => {
        const target = db.drivers.find(d => d.userId === driverUserId || d.id === driverUserId);
        if (!target) return null;
        target.kycStatus = decision;
        target.kycReviewNotes = body.notes ? String(body.notes) : undefined;
        if (decision === 'APPROVED') {
          target.approvedAt = nowIso;
          // If driver only has their primary registered vehicle still PENDING_REVIEW and this was a bulk driver approve, leave explicit vehicle status OR allow explicit vehicle approval below
          if (body.approvePrimaryVehicle !== false && target.vehicles && target.vehicles.length === 1 && target.vehicles[0].kycStatus === 'PENDING_REVIEW') {
            target.vehicles[0].kycStatus = 'APPROVED';
            target.vehicles[0].reviewedAt = nowIso;
            target.vehicles[0].reviewedBy = auth.user.fullName;
            target.vehicles[0].isActive = true;
            target.activeVehicleId = target.vehicles[0].id;
          }
          const hasApprovedVehicle = (target.vehicles || []).some(v => v.kycStatus === 'APPROVED');
          if (hasApprovedVehicle) {
            target.isOnline = true;
            target.isOnDuty = true;
          }
        } else {
          target.isOnline = false;
          target.isOnDuty = false;
        }
        target.updatedAt = nowIso;

        const usr = db.users.find(u => u.id === target.userId);
        if (usr) {
          usr.isVerified = decision === 'APPROVED';
          usr.isSuspended = decision === 'SUSPENDED';
        }
        db.kycDocuments.forEach(doc => {
          if (doc.userId === target.userId && !doc.docType.startsWith('SELLER_')) {
            doc.status = decision;
            doc.reviewedAt = nowIso;
            doc.reviewNotes = body.notes ? String(body.notes) : undefined;
          }
        });
        db.verificationLogs.unshift({
          id: `vlog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          targetType: 'DRIVER',
          targetId: target.id,
          targetUserId: target.userId,
          decision,
          reason: body.notes ? String(body.notes) : undefined,
          createdAt: nowIso,
        });
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: `DRIVER_KYC_${decision}`,
          module: 'DRIVERS',
          details: `Driver ${target.fullName} (${target.vehicleRegNumber}) marked ${decision}.`,
          createdAt: nowIso,
        });
        return target;
      });

      if (!drv) return NextResponse.json({ success: false, error: 'Driver not found.' }, { status: 404 });

      sendPlatformNotification({
        userId: drv.userId,
        title: `Driver KYC ${decision}`,
        message:
          decision === 'APPROVED'
            ? 'Your identity & verified vehicles passed verification. You can go On-Duty now!'
            : `Your KYC status changed to ${decision}. ${body.notes ? `Note: ${body.notes}` : 'Check Driver portal.'}`,
        type: 'KYC',
        actionUrl: '/driver',
        channels: ['IN_APP', 'SMS', 'EMAIL'],
      });

      return NextResponse.json({ success: true, driver: drv });
    }

    if (action === 'updateDriverVehicle') {
      const driverUserId = String(body.userId || body.driverId || '');
      const vehicleId = String(body.vehicleId || '');
      const fields = (body.fields || {}) as Record<string, unknown>;

      const result = mutatePlatformDb(db => {
        const drv = db.drivers.find(d => d.userId === driverUserId || d.id === driverUserId);
        if (!drv) return { ok: false as const };
        const veh = (drv.vehicles || []).find(v => v.id === vehicleId);
        if (!veh) return { ok: false as const };

        const nextType = fields.vehicleType
          ? (String(fields.vehicleType) as typeof veh.vehicleType)
          : veh.vehicleType;
        const cat = db.vehicleCategories.find(v => v.type === nextType);

        veh.vehicleType = nextType;
        if (fields.vehicleModel !== undefined) {
          veh.vehicleModel = String(fields.vehicleModel).trim() || veh.vehicleModel;
        }
        if (fields.regNumber !== undefined) {
          veh.regNumber = String(fields.regNumber).trim().toUpperCase() || veh.regNumber;
        }
        if (fields.maxPayloadKg !== undefined && Number(fields.maxPayloadKg) > 0) {
          veh.maxPayloadKg = Number(fields.maxPayloadKg);
        }
        if (fields.rcNumber !== undefined) veh.rcNumber = String(fields.rcNumber).trim().toUpperCase();
        if (fields.insuranceNumber !== undefined) veh.insuranceNumber = String(fields.insuranceNumber).trim().toUpperCase();
        if (fields.fitnessCertNo !== undefined) veh.fitnessCertNo = String(fields.fitnessCertNo).trim().toUpperCase();
        if (fields.pollutionCertNo !== undefined) veh.pollutionCertNo = String(fields.pollutionCertNo).trim().toUpperCase();
        if (cat) {
          veh.maxLengthCm = cat.maxLengthCm ?? veh.maxLengthCm;
          veh.maxWidthCm = cat.maxWidthCm ?? veh.maxWidthCm;
          veh.maxHeightCm = cat.maxHeightCm ?? veh.maxHeightCm;
          veh.dimensionsLabel = cat.dimensionsLabel || veh.dimensionsLabel;
        }

        // Edited details must be re-verified before dispatch
        veh.kycStatus = 'PENDING_REVIEW';
        veh.updatedAt = nowIso;

        const isPrimary = drv.activeVehicleId === veh.id || (drv.vehicles || []).length === 1;
        if (isPrimary) {
          drv.vehicleType = veh.vehicleType;
          drv.vehicleModel = veh.vehicleModel;
          drv.vehicleRegNumber = veh.regNumber;
          drv.maxPayloadKg = veh.maxPayloadKg;
          drv.rcNumber = veh.rcNumber;
          drv.insuranceNumber = veh.insuranceNumber;
          drv.fitnessCertNo = veh.fitnessCertNo;
          drv.pollutionCertNo = veh.pollutionCertNo;
          drv.updatedAt = nowIso;
        }

        const docNumbers: Record<string, string> = {
          VEHICLE_RC: veh.rcNumber,
          VEHICLE_INSURANCE: veh.insuranceNumber,
          FITNESS_CERTIFICATE: veh.fitnessCertNo,
          POLLUTION_CERTIFICATE: veh.pollutionCertNo,
        };
        db.kycDocuments.forEach(doc => {
          if (doc.userId === drv.userId && docNumbers[doc.docType] !== undefined) {
            doc.docNumber = docNumbers[doc.docType];
          }
        });

        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: 'UPDATE_DRIVER_VEHICLE',
          module: 'DRIVERS',
          details: `Entered vehicle details for ${drv.fullName}: ${veh.vehicleModel} (${veh.regNumber}), RC ${veh.rcNumber}, Ins ${veh.insuranceNumber}.`,
          createdAt: nowIso,
        });

        return { ok: true as const, driver: drv, vehicle: veh };
      });

      if (!result.ok) {
        return NextResponse.json({ success: false, error: 'Driver or vehicle not found.' }, { status: 404 });
      }

      return NextResponse.json({ success: true, driver: result.driver, vehicle: result.vehicle });
    }

    if (action === 'reviewDriverVehicle') {
      const driverUserId = String(body.userId || body.driverId || '');
      const vehicleId = String(body.vehicleId || '');
      const decision = body.decision as 'APPROVED' | 'REJECTED' | 'SUSPENDED';
      const notes = body.notes ? String(body.notes) : undefined;

      const res = mutatePlatformDb<{ ok: boolean; driver?: any; vehicle?: any }>(db => {
        const drv = db.drivers.find(d => d.userId === driverUserId || d.id === driverUserId);
        if (!drv) return { ok: false };
        const veh = (drv.vehicles || []).find(v => v.id === vehicleId);
        if (!veh) return { ok: false };

        veh.kycStatus = decision;
        veh.reviewNotes = notes;
        veh.reviewedAt = nowIso;
        veh.reviewedBy = auth.user.fullName;
        veh.updatedAt = nowIso;

        if (decision === 'APPROVED') {
          const currentActiveApproved = (drv.vehicles || []).some(
            v => v.id === drv.activeVehicleId && v.kycStatus === 'APPROVED'
          );
          if (!currentActiveApproved) {
            drv.activeVehicleId = veh.id;
            drv.vehicleType = veh.vehicleType;
            drv.vehicleModel = veh.vehicleModel;
            drv.vehicleRegNumber = veh.regNumber;
            drv.maxPayloadKg = veh.maxPayloadKg;
            veh.isActive = true;
          }
        } else {
          veh.isActive = false;
          if (drv.activeVehicleId === veh.id) {
            const fallback = (drv.vehicles || []).find(v => v.kycStatus === 'APPROVED');
            if (fallback) {
              drv.activeVehicleId = fallback.id;
              drv.vehicleType = fallback.vehicleType;
              drv.vehicleModel = fallback.vehicleModel;
              drv.vehicleRegNumber = fallback.regNumber;
              drv.maxPayloadKg = fallback.maxPayloadKg;
              fallback.isActive = true;
            } else {
              drv.activeVehicleId = undefined;
              drv.isOnline = false;
              drv.isOnDuty = false;
            }
          }
        }

        drv.updatedAt = nowIso;
        db.verificationLogs.unshift({
          id: `vlog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          targetType: 'DRIVER_VEHICLE',
          targetId: veh.id,
          targetUserId: drv.userId,
          decision,
          reason: notes,
          createdAt: nowIso,
        });
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: `DRIVER_VEHICLE_${decision}`,
          module: 'DRIVERS',
          details: `Vehicle ${veh.vehicleModel} (${veh.regNumber}) for ${drv.fullName} marked ${decision}${notes ? `: ${notes}` : ''}.`,
          createdAt: nowIso,
        });
        return { ok: true, driver: drv, vehicle: veh };
      });

      if (!res.ok) {
        return NextResponse.json({ success: false, error: 'Driver or vehicle not found.' }, { status: 404 });
      }

      sendPlatformNotification({
        userId: res.driver.userId,
        title: `Vehicle ${decision}: ${res.vehicle.vehicleModel} (${res.vehicle.regNumber})`,
        message:
          decision === 'APPROVED'
            ? `Your ${res.vehicle.vehicleModel} is approved for ${res.vehicle.vehicleType} dispatch orders.`
            : `Vehicle ${res.vehicle.regNumber} was marked ${decision}${notes ? `: ${notes}` : ''}.`,
        type: 'KYC',
        actionUrl: '/driver',
        channels: ['IN_APP', 'SMS'],
      });

      return NextResponse.json({ success: true, driver: res.driver, vehicle: res.vehicle });
    }

    if (action === 'reviewSellerKyc') {
      const sellerUserId = String(body.userId || '');
      const decision = body.decision as 'APPROVED' | 'REJECTED' | 'SUSPENDED';
      const notes = body.notes ? String(body.notes) : undefined;

      const sel = mutatePlatformDb(db => {
        const target = db.sellers.find(s => s.userId === sellerUserId || s.id === sellerUserId);
        if (!target) return null;
        target.kycStatus = decision;
        target.reviewNotes = notes;
        target.reviewedAt = nowIso;
        target.reviewedBy = auth.user.fullName;
        target.badgeType = decision === 'APPROVED' ? 'VERIFIED_STORE' : decision;
        const usr = db.users.find(u => u.id === target.userId);
        if (usr) {
          usr.isVerified = decision === 'APPROVED';
          usr.isSuspended = decision === 'SUSPENDED';
        }
        db.kycDocuments.forEach(doc => {
          if (doc.userId === target.userId && doc.docType.startsWith('SELLER_')) {
            doc.status = decision;
            doc.reviewedAt = nowIso;
            doc.reviewNotes = notes;
          }
        });
        db.verificationLogs.unshift({
          id: `vlog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          targetType: 'SELLER',
          targetId: target.id,
          targetUserId: target.userId,
          decision,
          reason: notes,
          createdAt: nowIso,
        });
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: `SELLER_KYC_${decision}`,
          module: 'MARKETPLACE',
          details: `Seller ${target.storeName} marked ${decision}${notes ? `: ${notes}` : ''}.`,
          createdAt: nowIso,
        });
        return target;
      });

      if (!sel) return NextResponse.json({ success: false, error: 'Seller not found.' }, { status: 404 });

      sendPlatformNotification({
        userId: sel.userId,
        title: `Seller Verification ${decision}`,
        message:
          decision === 'APPROVED'
            ? `Your store "${sel.storeName}" is now KYC Verified! You can publish Marketplace listings.`
            : `Seller verification status: ${decision}${notes ? ` (${notes})` : ''}.`,
        type: 'KYC',
        actionUrl: '/dashboard?tab=seller',
        channels: ['IN_APP', 'EMAIL'],
      });

      return NextResponse.json({ success: true, seller: sel });
    }

    if (action === 'resolveDispute') {
      const disputeId = String(body.disputeId || '');
      const resolutionStatus = body.status as 'RESOLVED_REFUND' | 'RESOLVED_RELEASE' | 'REJECTED';
      const resolutionNote = String(body.resolution || 'Resolved by Operations Admin');

      const dispute = readPlatformDb().disputes.find(d => d.id === disputeId);
      if (!dispute) {
        return NextResponse.json({ success: false, error: 'Dispute not found.' }, { status: 404 });
      }

      if (resolutionStatus === 'RESOLVED_RELEASE' && dispute.orderId) {
        releaseOrderEscrowSettlement(dispute.orderId);
      } else if (resolutionStatus === 'RESOLVED_REFUND') {
        const pay = readPlatformDb().payments.find(
          p =>
            (p.entityId === dispute.orderId || p.entityId === dispute.deliveryId) &&
            p.status === 'CAPTURED'
        );
        if (pay) {
          processRefund({ paymentId: pay.id, reason: resolutionNote });
        }
      }

      const updatedDispute = mutatePlatformDb(db => {
        const target = db.disputes.find(d => d.id === disputeId)!;
        target.status = resolutionStatus;
        target.resolution = resolutionNote;
        target.updatedAt = nowIso;
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: `RESOLVE_DISPUTE_${resolutionStatus}`,
          module: 'DISPUTES',
          details: `Dispute ${target.title}: ${resolutionNote}`,
          createdAt: nowIso,
        });
        return target;
      });

      return NextResponse.json({ success: true, dispute: updatedDispute });
    }

    if (action === 'adjustDeliveryCharges') {
      const deliveryId = String(body.deliveryId || '');
      const newAdjustment = Number(body.adjustmentAmount) || 0;
      const reason = String(body.reason || 'Admin fare adjustment');
      const updated = mutatePlatformDb(db => {
        const del = db.deliveries.find(d => d.id === deliveryId);
        if (!del) return null;
        del.pricing.totalAmount = Math.max(0, Math.round((del.pricing.totalAmount + newAdjustment) * 100) / 100);
        del.updatedAt = nowIso;
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: 'ADJUST_DELIVERY_CHARGES',
          module: 'FINANCE',
          details: `Adjusted #${del.trackingNumber} by ₹${newAdjustment} (${reason}). New total: ₹${del.pricing.totalAmount}`,
          createdAt: nowIso,
        });
        return del;
      });
      if (!updated) return NextResponse.json({ success: false, error: 'Delivery not found.' }, { status: 404 });
      return NextResponse.json({ success: true, delivery: updated });
    }

    if (action === 'completeDriverPayout') {
      const payoutId = String(body.payoutId || '');
      const payout = mutatePlatformDb(db => {
        const p = db.payouts.find(x => x.id === payoutId);
        if (!p) return null;
        p.status = 'COMPLETED';
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: 'RELEASE_DRIVER_PAYOUT',
          module: 'FINANCE',
          details: `Completed payout ₹${p.amount} (${p.referenceId}) to ${p.driverName}`,
          createdAt: nowIso,
        });
        return p;
      });
      if (!payout) return NextResponse.json({ success: false, error: 'Payout not found.' }, { status: 404 });
      sendPlatformNotification({
        userId: payout.driverId,
        title: `Payout Settled (₹${payout.amount})`,
        message: `UTR ${payout.referenceId} credited to ${payout.bankAccount}.`,
        type: 'PAYOUT',
        actionUrl: '/driver',
        channels: ['IN_APP', 'SMS'],
      });
      return NextResponse.json({ success: true, payout });
    }

    if (action === 'upsertCoupon') {
      const code = String(body.code || '').trim().toUpperCase();
      if (!code) return NextResponse.json({ success: false, error: 'Coupon code required.' }, { status: 400 });
      const coupon = mutatePlatformDb(db => {
        const existing = db.coupons.find(c => c.code === code);
        if (existing) {
          existing.description = String(body.description || existing.description);
          existing.discountType = body.discountType || existing.discountType;
          existing.discountValue = Number(body.discountValue ?? existing.discountValue);
          existing.maxDiscount = body.maxDiscount !== undefined ? Number(body.maxDiscount) : existing.maxDiscount;
          existing.minOrderAmount = Number(body.minOrderAmount ?? existing.minOrderAmount);
          existing.usageLimit = body.usageLimit !== undefined ? Number(body.usageLimit) : existing.usageLimit;
          existing.expiresAt = body.expiresAt ? String(body.expiresAt) : existing.expiresAt;
          existing.eligibleVehicleTypes = Array.isArray(body.eligibleVehicleTypes)
            ? body.eligibleVehicleTypes
            : existing.eligibleVehicleTypes;
          existing.isActive = typeof body.isActive === 'boolean' ? body.isActive : existing.isActive;
          return existing;
        }
        const rec = {
          id: `cpn_${Date.now()}`,
          code,
          description: String(body.description || `${code} promotional discount`),
          discountType: (body.discountType || 'FLAT') as 'PERCENT' | 'FLAT',
          discountValue: Number(body.discountValue) || 50,
          maxDiscount: body.maxDiscount ? Number(body.maxDiscount) : undefined,
          minOrderAmount: Number(body.minOrderAmount) || 100,
          usageLimit: body.usageLimit ? Number(body.usageLimit) : 200,
          usedCount: 0,
          expiresAt: body.expiresAt ? String(body.expiresAt) : new Date(Date.now() + 90 * 86400 * 1000).toISOString(),
          eligibleVehicleTypes: Array.isArray(body.eligibleVehicleTypes) ? body.eligibleVehicleTypes : undefined,
          isActive: true,
        };
        db.coupons.unshift(rec);
        return rec;
      });
      return NextResponse.json({ success: true, coupon });
    }

    if (action === 'toggleCustomerStatus') {
      const targetUserId = String(body.userId || '');
      const suspend = Boolean(body.suspend);
      const updatedUser = mutatePlatformDb(db => {
        const u = db.users.find(x => x.id === targetUserId);
        if (!u || u.role === 'ADMIN') return null;
        u.isSuspended = suspend;
        if (suspend) {
          u.tokenVersion += 1;
          db.sessions.forEach(s => {
            if (s.userId === targetUserId) s.revokedAt = nowIso;
          });
        }
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: suspend ? 'SUSPEND_USER_ACCOUNT' : 'REACTIVATE_USER_ACCOUNT',
          module: 'CUSTOMERS',
          details: `${suspend ? 'Suspended' : 'Reactivated'} ${u.fullName} (${u.email}).`,
          createdAt: nowIso,
        });
        return u;
      });
      if (!updatedUser) {
        return NextResponse.json({ success: false, error: 'Customer not found or protected.' }, { status: 404 });
      }
      return NextResponse.json({ success: true, user: sanitizeUser(updatedUser) });
    }

    if (action === 'reviewWithdrawal') {
      const requestId = String(body.requestId || '');
      const decision = body.decision as 'COMPLETED' | 'REJECTED';
      const result = mutatePlatformDb(db => {
        const wd = db.withdrawalRequests.find(w => w.id === requestId);
        if (!wd) return null;
        if (wd.status !== 'PENDING') return wd;
        wd.status = decision;
        wd.processedAt = nowIso;
        wd.adminNote = body.note ? String(body.note) : undefined;

        const drv = db.drivers.find(d => d.userId === wd.driverId);
        if (decision === 'COMPLETED') {
          db.payouts.unshift({
            id: `pay_${Date.now()}`,
            driverId: wd.driverId,
            driverName: wd.driverName,
            amount: wd.amount,
            bankAccount: `${wd.bankIfsc.slice(0, 4)} ****${wd.bankAccountNo.slice(-4)}`,
            status: 'COMPLETED',
            referenceId: wd.referenceId,
            createdAt: nowIso,
          });
        } else if (decision === 'REJECTED' && drv) {
          drv.withdrawnAmount = Math.max(0, (drv.withdrawnAmount || 0) - wd.amount);
        }
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: `DRIVER_WITHDRAWAL_${decision}`,
          module: 'FINANCE',
          details: `${decision} withdrawal ₹${wd.amount} for ${wd.driverName}.`,
          createdAt: nowIso,
        });
        return wd;
      });
      if (!result) return NextResponse.json({ success: false, error: 'Withdrawal request not found.' }, { status: 404 });
      return NextResponse.json({ success: true, withdrawal: result });
    }

    if (action === 'upsertServiceArea') {
      const city = String(body.city || '').trim();
      const state = String(body.state || 'Uttar Pradesh').trim();
      if (!city) return NextResponse.json({ success: false, error: 'City required.' }, { status: 400 });
      const area = mutatePlatformDb(db => {
        const existing = db.serviceAreas.find(a => a.city.toLowerCase() === city.toLowerCase());
        if (existing) {
          existing.peakMultiplier = Number(body.peakMultiplier ?? existing.peakMultiplier);
          existing.dispatchRadiusKm = Number(body.dispatchRadiusKm ?? existing.dispatchRadiusKm);
          existing.isActive = typeof body.isActive === 'boolean' ? body.isActive : existing.isActive;
          return existing;
        }
        const rec = {
          id: `area_${Date.now()}`,
          city,
          state,
          centerLat: Number(body.centerLat) || 26.8467,
          centerLng: Number(body.centerLng) || 80.9462,
          radiusKm: Number(body.radiusKm) || 35,
          dispatchRadiusKm: Number(body.dispatchRadiusKm) || 10,
          peakMultiplier: Number(body.peakMultiplier) || 1.0,
          isActive: true,
        };
        db.serviceAreas.push(rec);
        return rec;
      });
      return NextResponse.json({ success: true, serviceArea: area });
    }

    if (action === 'updateSubscriptionPlan') {
      const code = body.code;
      const plan = mutatePlatformDb(db => {
        const target = db.subscriptionPlans.find(p => p.code === code);
        if (!target) return null;
        if (typeof body.priceMonthly === 'number') target.priceMonthly = Math.max(0, body.priceMonthly);
        if (typeof body.deliveryDiscountPct === 'number') target.deliveryDiscountPct = body.deliveryDiscountPct;
        if (typeof body.maxListings === 'number') target.maxListings = body.maxListings;
        if (typeof body.dispatchPriority === 'boolean') target.dispatchPriority = body.dispatchPriority;
        return target;
      });
      if (!plan) return NextResponse.json({ success: false, error: 'Plan not found.' }, { status: 404 });
      return NextResponse.json({ success: true, plan });
    }

    if (action === 'updateSettings') {
      const settings = mutatePlatformDb(db => {
        Object.assign(db.settings, body.settings || {});
        db.settings.pricingVersion = (db.settings.pricingVersion || 1) + 1;
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: 'UPDATE_PLATFORM_SETTINGS',
          module: 'SETTINGS',
          details: `Updated pricing v${db.settings.pricingVersion}, GST, commission, cancellation & dispatch settings.`,
          createdAt: nowIso,
        });
        return db.settings;
      });
      return NextResponse.json({ success: true, settings });
    }

    return NextResponse.json({ success: false, error: 'Unsupported admin action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
  })();

  if (response.ok) {
    await flushPlatformDbToCloud();
  }
  return response;
}
