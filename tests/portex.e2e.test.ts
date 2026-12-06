import test from 'node:test';
import assert from 'node:assert/strict';
import { computeVehicleBreakdown } from '@/lib/server/pricingEngine';
import { mutatePlatformDb, readPlatformDb } from '@/lib/server/platformStore';
import {
  createSessionForUser,
  issueOtpCode,
  revokeUserSessions,
  verifyOtpCode,
} from '@/lib/server/authService';
import { generateNumericOtp, sha256, verifyPassword, verifySessionToken } from '@/lib/server/cryptoUtils';
import { dispatchDeliveryToDrivers, respondToDeliveryOffer } from '@/lib/server/dispatchEngine';
import {
  captureAndReconcilePayment,
  createPaymentOrder,
  processRefund,
  releaseOrderEscrowSettlement,
} from '@/lib/server/paymentService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { calculateDynamicFareQuote } from '@/lib/server/pricingEngine';
import { checkRateLimit } from '@/lib/server/rateLimit';

test('Dynamic Pricing Engine computes transparent multi-stop, weight, promo & GST breakdown', () => {
  const db = readPlatformDb();
  const tataAce = db.vehicleCategories.find(v => v.type === 'TATA_ACE_MINI_TRUCK')!;
  assert.ok(tataAce, 'Tata Ace config exists');

  const fare = computeVehicleBreakdown({
    vehicle: tataAce,
    distanceKm: 10,
    durationMins: 28,
    weightKg: 350, // exceeds 250kg free limit -> 100kg * 1.5 = 150
    waypointCount: 2, // 2 intermediate stops * 35 = 70
    needLoadingHelper: true,
    waitingMinutes: 15, // 5 billable mins * 3 = 15
    peakMultiplier: 1.0,
    gstRatePercent: 18,
    commissionPercent: 12.5,
    multiStopFeePerStop: 35,
    waitingFreeMinutes: 10,
    membershipDiscountPct: 0,
    promo: { discountType: 'FLAT', discountValue: 50, minOrderAmount: 200 },
  });

  assert.equal(fare.baseFare, tataAce.baseFare);
  assert.equal(fare.distanceFare, 180);
  assert.equal(fare.weightSurcharge, 150);
  assert.equal(fare.loadingCharge, tataAce.loadingCharge);
  assert.equal(fare.multiStopCharge, 70);
  assert.equal(fare.waitingCharge, 15);
  assert.equal(fare.promoDiscount, 50);
  assert.ok(fare.totalAmount > fare.subtotal);
  assert.equal(Math.round((fare.driverEarning + fare.platformCommission) * 100) / 100, fare.subtotal);
});

test('Auth security: scrypt password verification, OTP lockout after 5 bad tries, and Logout All Sessions revocation', () => {
  const db = readPlatformDb();
  const buyer = db.users.find(u => u.role === 'BUYER')!;
  assert.equal(verifyPassword('password123', buyer.passwordHash), true);
  assert.equal(verifyPassword('wrongpass', buyer.passwordHash), false);

  // OTP issue + lockout after 5 wrong attempts
  const issued = issueOtpCode('+91 9998887776', 'LOGIN', 4);
  for (let i = 0; i < 5; i++) {
    const fail = verifyOtpCode('+91 9998887776', 'LOGIN', '0000');
    assert.equal(fail.valid, false);
  }
  // Even submitting correct OTP after 5 failed attempts must stay locked
  const locked = verifyOtpCode('+91 9998887776', 'LOGIN', issued.code);
  assert.equal(locked.valid, false);

  // Logout all sessions bumps tokenVersion invalidating existing token
  const { signedToken } = createSessionForUser(buyer);
  const decodedBefore = verifySessionToken(signedToken)!;
  assert.equal(decodedBefore.uid, buyer.id);

  revokeUserSessions(buyer.id, true);
  const updatedBuyer = readPlatformDb().users.find(u => u.id === buyer.id)!;
  assert.equal(updatedBuyer.tokenVersion, decodedBefore.tv + 1);
});

test('Atomic Driver Dispatch prevents concurrent dual-driver booking claim & respects KYC approval', async () => {
  const db = readPlatformDb();
  const nowIso = new Date().toISOString();
  const delId = `del_test_race_${Date.now()}`;
  const pickupOtp = generateNumericOtp(4);
  const deliveryOtp = generateNumericOtp(4);

  // Create a 2-Wheeler booking + second approved 2W driver so both drivers compete atomically
  mutatePlatformDb(mutDb => {
    const bikeDriver2Exists = mutDb.drivers.some(d => d.userId === 'usr_drv_bike_2');
    if (!bikeDriver2Exists) {
      mutDb.drivers.push({
        id: 'drv_bike_2',
        userId: 'usr_drv_bike_2',
        fullName: 'Arjun Test Pilot',
        phone: '+91 90000 11111',
        email: 'arjun@portex.test',
        avatarUrl: '',
        isOnline: true,
        isOnDuty: true,
        currentLat: 26.848,
        currentLng: 80.95,
        currentHeading: 0,
        currentSpeedKmph: 20,
        rating: 4.9,
        totalTrips: 12,
        kycStatus: 'APPROVED',
        vehicleType: 'TWO_WHEELER',
        vehicleModel: 'Honda Shine Cargo',
        vehicleRegNumber: 'UP32 TST 002',
        maxPayloadKg: 20,
        aadhaarMasked: 'XXXX-XXXX-0002',
        panNumber: 'AAAAA0002A',
        drivingLicense: 'DL002',
        rcNumber: 'RC002',
        insuranceNumber: 'INS002',
        fitnessCertNo: 'FIT002',
        pollutionCertNo: 'PUC002',
        bankAccountNo: '0002',
        bankIfsc: 'SBIN0000001',
        emergencyContact: '+91 90000 00002',
        preferredArea: 'Lucknow',
        totalEarnings: 0,
        incentivesEarned: 0,
        commissionPaid: 0,
        updatedAt: nowIso,
      });
    }

    mutDb.deliveries.unshift({
      id: delId,
      trackingNumber: `PRTX-TEST-${Date.now().toString().slice(-4)}`,
      customerId: 'usr_buyer_99',
      customerName: 'Krishna Verma',
      customerPhone: '+91 98765 43210',
      vehicleType: 'TWO_WHEELER',
      vehicleName: '2-Wheeler Express Bike',
      status: 'SEARCHING_FOR_DRIVER',
      pickup: {
        address: 'Hazratganj, Lucknow',
        city: 'Lucknow',
        contactName: 'Krishna Verma',
        contactPhone: '+91 98765 43210',
        lat: 26.8467,
        lng: 80.9462,
      },
      drop: {
        address: 'Aliganj, Lucknow',
        city: 'Lucknow',
        contactName: 'Receiver',
        contactPhone: '+91 98765 43210',
        lat: 26.8854,
        lng: 80.9452,
      },
      stops: [],
      packageType: 'Test Electronics Box',
      packageCategory: 'Electronics',
      packageWeightKg: 5,
      dimensions: '30x20x20',
      parcelPhotos: [],
      needLoadingHelper: false,
      distanceKm: 5.5,
      durationMins: 15,
      routeSource: 'OLA_MAPS',
      pricing: {
        baseFare: 45,
        distanceFare: 49.5,
        weightSurcharge: 0,
        loadingCharge: 0,
        waitingCharge: 0,
        multiStopCharge: 0,
        tollCharge: 0,
        peakSurcharge: 0,
        membershipDiscount: 0,
        promoDiscount: 0,
        subtotal: 94.5,
        gstPercent: 18,
        gstAmount: 17.01,
        totalAmount: 111.51,
        driverEarning: 82.69,
        platformCommission: 11.81,
        estimatedEtaMins: 15,
        driverArrivalMins: 4,
      },
      paymentMethod: 'RAZORPAY_UPI',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 12,
      dispatchAttempts: 1,
      otps: {
        pickup: {
          otpType: 'PICKUP',
          otpHash: sha256(pickupOtp),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
          customerPreviewCode: pickupOtp,
        },
        delivery: {
          otpType: 'DELIVERY',
          otpHash: sha256(deliveryOtp),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
          customerPreviewCode: deliveryOtp,
        },
      },
      timeline: [],
      locationHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  });

  // Unapproved driver must be rejected by KYC check
  const pendingAttempt = respondToDeliveryOffer({
    deliveryId: delId,
    driverUserId: 'usr_drv_pending',
    decision: 'ACCEPT',
  });
  assert.equal(pendingAttempt.success, false);
  if (!pendingAttempt.success) assert.equal(pendingAttempt.status, 403);

  // Dispatch and simulate simultaneous acceptance race between two eligible 2-Wheeler drivers
  const dispatchRes = dispatchDeliveryToDrivers(delId);
  assert.ok(dispatchRes.offeredCount >= 1);

  const [r1, r2] = await Promise.all([
    Promise.resolve(
      respondToDeliveryOffer({ deliveryId: delId, driverUserId: 'usr_drv_bike', decision: 'ACCEPT' })
    ),
    Promise.resolve(
      respondToDeliveryOffer({ deliveryId: delId, driverUserId: 'usr_drv_bike_2', decision: 'ACCEPT' })
    ),
  ]);

  const winners = [r1, r2].filter(r => r.success);
  const conflicts = [r1, r2].filter(r => !r.success);
  assert.equal(winners.length, 1, 'Exactly one driver wins atomic dispatch');
  assert.equal(conflicts.length, 1, 'Competing driver gets conflict rejection');

  // Verify OTP sanitization never exposes plaintext OTP to the assigned driver
  const deliveryRow = readPlatformDb().deliveries.find(d => d.id === delId)!;
  const driverUser = db.users.find(u => u.id === 'usr_drv_bike')!;
  const buyerUser = db.users.find(u => u.id === 'usr_buyer_99')!;
  const driverView = sanitizeDeliveryForViewer(deliveryRow, driverUser);
  const buyerView = sanitizeDeliveryForViewer(deliveryRow, buyerUser);

  assert.equal(driverView.pickupOtp, undefined, 'Driver must NOT see pickup OTP plaintext');
  assert.equal(driverView.deliveryOtp, undefined, 'Driver must NOT see delivery OTP plaintext');
  assert.equal(buyerView.pickupOtp, pickupOtp, 'Customer DOES see pickup OTP');
  assert.equal(buyerView.deliveryOtp, deliveryOtp, 'Customer DOES see delivery OTP');
});

test('Payments idempotency, webhook deduplication, escrow release & refunds', async () => {
  const orderId = `ord_test_${Date.now()}`;
  const nowIso = new Date().toISOString();

  mutatePlatformDb(db => {
    db.orders.unshift({
      id: orderId,
      orderNumber: `MKT-TST-${Date.now().toString().slice(-4)}`,
      buyerId: 'usr_buyer_99',
      buyerName: 'Krishna Verma',
      sellerId: 'usr_seller_02',
      sellerName: 'Priya Patel',
      listingId: 'lst-101',
      listingTitle: 'Test Item',
      listingImage: '',
      productPrice: 1000,
      deliveryFee: 100,
      platformFee: 20,
      taxAmount: 18,
      totalAmount: 1120,
      paymentMethod: 'RAZORPAY_UPI',
      paymentStatus: 'PENDING',
      escrowStatus: 'NONE',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  });

  // Duplicate order creation with same idempotencyKey returns identical payment record
  const p1 = await createPaymentOrder({
    userId: 'usr_buyer_99',
    entityType: 'ORDER',
    entityId: orderId,
    amountInr: 1120,
    method: 'UPI',
    idempotencyKey: `idem_${orderId}`,
  });
  const p2 = await createPaymentOrder({
    userId: 'usr_buyer_99',
    entityType: 'ORDER',
    entityId: orderId,
    amountInr: 1120,
    method: 'UPI',
    idempotencyKey: `idem_${orderId}`,
  });
  assert.equal(p1.payment.id, p2.payment.id);

  // Webhook capture + idempotent replay
  const cap1 = captureAndReconcilePayment({
    providerOrderId: p1.payment.providerOrderId,
    webhookEventId: `wh_evt_${orderId}`,
    isSandboxConfirm: true,
  });
  assert.equal(cap1.success, true);

  const capReplay = captureAndReconcilePayment({
    providerOrderId: p1.payment.providerOrderId,
    webhookEventId: `wh_evt_${orderId}`,
    isSandboxConfirm: true,
  });
  assert.equal(capReplay.success, true);
  if (capReplay.success) assert.equal(capReplay.idempotentReplay, true);

  // Buyer confirmation releases settlement
  const settled = releaseOrderEscrowSettlement(orderId);
  assert.equal(settled.success, true);
  const updatedOrder = readPlatformDb().orders.find(o => o.id === orderId)!;
  assert.equal(updatedOrder.escrowStatus, 'SETTLED');

  // Refund flow verification
  const refundOrder = await createPaymentOrder({
    userId: 'usr_buyer_99',
    entityType: 'DELIVERY',
    entityId: 'del-open-102',
    amountInr: 150,
    method: 'UPI',
  });
  captureAndReconcilePayment({
    providerOrderId: refundOrder.payment.providerOrderId,
    isSandboxConfirm: true,
  });
  const rf = processRefund({ paymentId: refundOrder.payment.id, reason: 'Test cancellation refund' });
  assert.equal(rf.success, true);
});

test('Rate limiter, coupon expiry/usage cap, enterprise seeds & city service filtering work cleanly', async () => {
  const rlKey = `test_rl_${Date.now()}`;
  const r1 = checkRateLimit(rlKey, 2, 10_000);
  const r2 = checkRateLimit(rlKey, 2, 10_000);
  const r3 = checkRateLimit(rlKey, 2, 10_000);
  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false);

  mutatePlatformDb(db => {
    db.coupons.unshift({
      id: 'cpn_expired_test',
      code: 'EXPIRED99',
      description: 'Expired test promo',
      discountType: 'FLAT',
      discountValue: 100,
      minOrderAmount: 100,
      usageLimit: 10,
      usedCount: 0,
      expiresAt: new Date(Date.now() - 86400 * 1000).toISOString(),
      isActive: true,
    });
  });

  const expiredQuote = await calculateDynamicFareQuote({
    pickup: { lat: 26.8467, lng: 80.9462, city: 'Lucknow' },
    drop: { lat: 26.8854, lng: 80.9452, city: 'Lucknow' },
    vehicleType: 'TATA_ACE_MINI_TRUCK',
    weightKg: 50,
    promoCode: 'EXPIRED99',
  });
  assert.equal(expiredQuote.appliedPromoCode, undefined);
  assert.ok(expiredQuote.promoError?.includes('expired'));
  assert.ok(expiredQuote.pricingVersion >= 1);

  const db = readPlatformDb();
  assert.ok(db.businessAccounts.length >= 1, 'Demo business account seeded');
  assert.ok(db.recurringBookings.length >= 1, 'Demo recurring schedule seeded');
  assert.ok(
    db.enterpriseApiKeys.some(k => k.keyHash === sha256('prtx_ent_demo_key_2026') && k.isActive),
    'Seeded enterprise API key hash verifies properly'
  );
  const lucknow = db.serviceAreas.find(a => a.city === 'Lucknow');
  assert.ok((lucknow?.enabledServices?.length || 0) >= 9, 'All 9 logistics services enabled for Lucknow');
});
