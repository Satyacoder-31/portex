import { NextResponse } from 'next/server';
import { requireUser, sanitizeUser } from '@/lib/server/authService';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { isRazorpayConfigured } from '@/lib/server/paymentService';
import { isPostgresConfigured } from '@/lib/server/prismaClient';
import { getOlaCredentials } from '@/lib/server/olaMapsClient';
import { mutatePlatformDb, readPlatformDb } from '@/lib/server/platformStore';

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
  const db = readPlatformDb();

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
  const pendingDriverKyc = db.drivers.filter(d => d.kycStatus === 'PENDING_REVIEW').length;
  const pendingSellerKyc = db.sellers.filter(s => s.kycStatus === 'PENDING_REVIEW').length;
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
    sellers: db.sellers,
    deliveries: db.deliveries,
    kycDocuments: db.kycDocuments,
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
        if (decision === 'APPROVED') {
          target.approvedAt = nowIso;
          target.isOnline = true;
          target.isOnDuty = true;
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
          if (doc.userId === target.userId) {
            doc.status = decision;
            doc.reviewedAt = nowIso;
            doc.reviewNotes = body.notes ? String(body.notes) : undefined;
          }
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
            ? 'Your documents & vehicle passed verification. You can go On-Duty now!'
            : `Your KYC status changed to ${decision}. Check review notes in Driver portal.`,
        type: 'KYC',
        actionUrl: '/driver',
        channels: ['IN_APP', 'SMS', 'EMAIL'],
      });

      return NextResponse.json({ success: true, driver: drv });
    }

    if (action === 'reviewSellerKyc') {
      const sellerUserId = String(body.userId || '');
      const decision = body.decision as 'APPROVED' | 'REJECTED' | 'SUSPENDED';

      const sel = mutatePlatformDb(db => {
        const target = db.sellers.find(s => s.userId === sellerUserId || s.id === sellerUserId);
        if (!target) return null;
        target.kycStatus = decision;
        target.badgeType = decision === 'APPROVED' ? 'VERIFIED_STORE' : decision;
        const usr = db.users.find(u => u.id === target.userId);
        if (usr) usr.isVerified = decision === 'APPROVED';
        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: `SELLER_KYC_${decision}`,
          module: 'MARKETPLACE',
          details: `Seller ${target.storeName} marked ${decision}.`,
          createdAt: nowIso,
        });
        return target;
      });

      if (!sel) return NextResponse.json({ success: false, error: 'Seller not found.' }, { status: 404 });
      return NextResponse.json({ success: true, seller: sel });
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
}
