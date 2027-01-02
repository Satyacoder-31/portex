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
import {
  createUnifiedDeliveryBooking,
  verifyDeliveryHandoverOtp,
} from '@/lib/server/deliveryService';
import {
  dispatchDeliveryToDrivers,
  findEligibleDriversForDelivery,
  findEligibleVehicleForDriver,
  respondToDeliveryOffer,
} from '@/lib/server/dispatchEngine';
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
      fulfillmentMode: 'PORTER_DELIVERY',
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

test('Scenario 1 & 2: Weight + Dimensions recommendation, strict driver vehicle filtering, OTP sequencing & Earnings ledger', async () => {
  const db = readPlatformDb();
  const buyer = db.users.find(u => u.id === 'usr_buyer_99')!;

  // Scenario 1: 5kg compact parcel -> Recommends TWO_WHEELER
  const smallQuote = await calculateDynamicFareQuote({
    pickup: { lat: 26.8467, lng: 80.9462, city: 'Lucknow' },
    drop: { lat: 26.8854, lng: 80.9452, city: 'Lucknow' },
    weightKg: 5,
    dimensions: { lengthCm: 25, widthCm: 20, heightCm: 15 },
    userId: buyer.id,
  });
  assert.equal(smallQuote.recommendedVehicleType, 'TWO_WHEELER');

  const smallBookingRes = await createUnifiedDeliveryBooking({
    customer: buyer,
    pickup: { address: 'Hazratganj, Lucknow', lat: 26.8467, lng: 80.9462 },
    drop: { address: 'Aliganj, Lucknow', lat: 26.8854, lng: 80.9452 },
    weightKg: 5,
    dimensions: { lengthCm: 25, widthCm: 20, heightCm: 15 },
    paymentMethod: 'CASH_ON_DELIVERY',
  });
  assert.equal(smallBookingRes.ok, true);
  const smallDel = smallBookingRes.delivery!;
  assert.equal(smallDel.vehicleType, 'TWO_WHEELER');

  // Strict matching: ONLY approved available bike drivers match; Tata Ace-only drivers MUST NOT receive bike request
  const bikeMatches = findEligibleDriversForDelivery(smallDel, 25);
  assert.ok(bikeMatches.some(m => m.vehicle.vehicleType === 'TWO_WHEELER'));
  assert.ok(!bikeMatches.some(m => m.driver.userId === 'usr_drv_imran'), 'Tata Ace-only driver must NOT receive bike order');
  const assignedBikeUserId = bikeMatches[0].driver.userId;

  // Delivery OTP BEFORE Pickup OTP must be rejected strictly
  const earlyDrop = verifyDeliveryHandoverOtp({
    deliveryId: smallDel.id,
    actor: { ...db.users.find(u => u.id === 'usr_drv_bike')!, id: assignedBikeUserId },
    otpType: 'DELIVERY',
    otp: smallDel.otps.delivery.customerPreviewCode!,
  });
  assert.equal(earlyDrop.ok, false);

  // Driver accepts -> Pickup OTP -> Delivery OTP -> Immutable DriverEarningRecord credited
  const acceptBike = respondToDeliveryOffer({
    deliveryId: smallDel.id,
    driverUserId: assignedBikeUserId,
    decision: 'ACCEPT',
  });
  assert.equal(acceptBike.success, true);

  const drvUser =
    readPlatformDb().users.find(u => u.id === assignedBikeUserId) ||
    { ...readPlatformDb().users.find(u => u.id === 'usr_drv_bike')!, id: assignedBikeUserId };
  const earnBefore = readPlatformDb().drivers.find(d => d.userId === assignedBikeUserId)!.totalEarnings;

  const pickRes = verifyDeliveryHandoverOtp({
    deliveryId: smallDel.id,
    actor: drvUser,
    otpType: 'PICKUP',
    otp: smallDel.otps.pickup.customerPreviewCode!,
  });
  assert.equal(pickRes.ok, true);
  assert.equal(pickRes.delivery?.status, 'ITEM_PICKED_UP');

  const dropRes = verifyDeliveryHandoverOtp({
    deliveryId: smallDel.id,
    actor: drvUser,
    otpType: 'DELIVERY',
    otp: smallDel.otps.delivery.customerPreviewCode!,
    receiverName: 'Krishna Verma',
  });
  assert.equal(dropRes.ok, true);
  assert.equal(dropRes.delivery?.status, 'DELIVERED');

  const earnAfter = readPlatformDb().drivers.find(d => d.userId === assignedBikeUserId)!.totalEarnings;
  assert.equal(Math.round((earnAfter - earnBefore) * 100) / 100, smallDel.pricing.driverEarning);
  assert.ok(readPlatformDb().driverEarnings.some(e => e.deliveryId === smallDel.id && e.status === 'AVAILABLE'));

  // Scenario 2: Lightweight 15kg BUT large 180x80x80cm sofa -> Must NOT recommend bike/3W, must reject bike drivers!
  const oversizeQuote = await calculateDynamicFareQuote({
    pickup: { lat: 26.8467, lng: 80.9462, city: 'Lucknow' },
    drop: { lat: 26.8854, lng: 80.9452, city: 'Lucknow' },
    weightKg: 15,
    dimensions: { lengthCm: 180, widthCm: 80, heightCm: 80 },
  });
  const bikeQ = oversizeQuote.quotes.find(q => q.vehicle.type === 'TWO_WHEELER')!;
  assert.equal(bikeQ.isCompatibleDimensions, false, 'Weight + dimensions logic rejects oversized parcel for 2-wheeler');
  assert.equal(oversizeQuote.recommendedVehicleType, 'TATA_ACE_MINI_TRUCK');

  // Attempting to force TWO_WHEELER on oversized cargo must be rejected
  const rejectedOversize = await createUnifiedDeliveryBooking({
    customer: buyer,
    pickup: { address: 'Hazratganj', lat: 26.8467, lng: 80.9462 },
    drop: { address: 'Aliganj', lat: 26.8854, lng: 80.9452 },
    vehicleType: 'TWO_WHEELER',
    weightKg: 15,
    dimensions: { lengthCm: 180, widthCm: 80, heightCm: 80 },
    paymentMethod: 'CASH_ON_DELIVERY',
  });
  assert.equal(rejectedOversize.ok, false);
  assert.equal(rejectedOversize.status, 400);
});

test('Scenario 5: Admin multi-vehicle partial approval (Bike approved, Tata Ace rejected)', () => {
  const nowIso = new Date().toISOString();
  const drvUserId = `usr_drv_multi_${Date.now()}`;

  mutatePlatformDb(db => {
    db.users.push({
      id: drvUserId,
      email: `multi_${Date.now()}@portex.test`,
      phone: `+91 91111 ${Math.floor(10000 + Math.random() * 89999)}`,
      fullName: 'Multi Vehicle Pilot',
      passwordHash: sha256('pass'),
      avatarUrl: '',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 0,
      loyaltyPoints: 0,
      referralCode: 'MLT01',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    });
    db.drivers.push({
      id: `drv_multi_${Date.now()}`,
      userId: drvUserId,
      fullName: 'Multi Vehicle Pilot',
      phone: '+91 91111 00001',
      email: 'multi@portex.test',
      avatarUrl: '',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.85,
      currentLng: 80.95,
      currentHeading: 0,
      currentSpeedKmph: 0,
      rating: 4.9,
      totalTrips: 5,
      kycStatus: 'APPROVED',
      vehicleType: 'TWO_WHEELER',
      vehicleModel: 'Hero Electric Optima',
      vehicleRegNumber: 'UP32 MV 1001',
      maxPayloadKg: 20,
      activeVehicleId: 'veh_multi_bike',
      vehicles: [
        {
          id: 'veh_multi_bike',
          driverId: drvUserId,
          vehicleType: 'TWO_WHEELER',
          vehicleModel: 'Hero Electric Optima',
          regNumber: 'UP32 MV 1001',
          maxPayloadKg: 20,
          maxLengthCm: 45,
          maxWidthCm: 40,
          maxHeightCm: 40,
          dimensionsLabel: '45 x 40 x 40 cm',
          vehiclePhotos: [],
          rcNumber: 'RC-BIKE-1',
          insuranceNumber: 'INS-1',
          fitnessCertNo: 'FIT-1',
          pollutionCertNo: 'PUC-1',
          kycStatus: 'APPROVED',
          isActive: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: 'veh_multi_ace',
          driverId: drvUserId,
          vehicleType: 'TATA_ACE_MINI_TRUCK',
          vehicleModel: 'Tata Ace Rejected Docs',
          regNumber: 'UP32 MV 2002',
          maxPayloadKg: 750,
          maxLengthCm: 220,
          maxWidthCm: 146,
          maxHeightCm: 137,
          dimensionsLabel: '220 x 146 x 137 cm',
          vehiclePhotos: [],
          rcNumber: 'RC-ACE-2',
          insuranceNumber: 'EXPIRED',
          fitnessCertNo: 'FIT-2',
          pollutionCertNo: 'PUC-2',
          kycStatus: 'REJECTED',
          reviewNotes: 'Insurance document expired',
          isActive: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      aadhaarMasked: 'XXXX-XXXX-1111',
      panNumber: 'AAAAA1111A',
      drivingLicense: 'DL-MULTI',
      rcNumber: 'RC-BIKE-1',
      insuranceNumber: 'INS-1',
      fitnessCertNo: 'FIT-1',
      pollutionCertNo: 'PUC-1',
      bankAccountNo: '1111',
      bankIfsc: 'SBIN0001111',
      emergencyContact: '+91 90000 00000',
      preferredArea: 'Lucknow',
      totalEarnings: 0,
      incentivesEarned: 0,
      commissionPaid: 0,
      updatedAt: nowIso,
    });
  });

  const multiDriver = readPlatformDb().drivers.find(d => d.userId === drvUserId)!;
  const baseDel = readPlatformDb().deliveries[0];

  const matchedBike = findEligibleVehicleForDriver(multiDriver, {
    ...baseDel,
    vehicleType: 'TWO_WHEELER',
    packageWeightKg: 8,
    lengthCm: 30,
    widthCm: 25,
    heightCm: 20,
  });
  assert.ok(matchedBike && matchedBike.id === 'veh_multi_bike', 'Driver IS eligible for approved Bike');

  const matchedAce = findEligibleVehicleForDriver(multiDriver, {
    ...baseDel,
    vehicleType: 'TATA_ACE_MINI_TRUCK',
    packageWeightKg: 400,
    lengthCm: 150,
    widthCm: 100,
    heightCm: 100,
  });
  assert.equal(matchedAce, null, 'Driver must NOT receive Tata Ace requests when Tata Ace is REJECTED');
});

test('Scenario 3 & 4: Marketplace Self-Pickup (zero drivers), Porter Home Delivery via Unified Service & Seller KYC Gate', async () => {
  const { POST: listingsPost } = await import('@/app/api/listings/route');
  const { POST: ordersPost, PATCH: ordersPatch } = await import('@/app/api/orders/route');
  const db = readPlatformDb();
  const buyer = db.users.find(u => u.id === 'usr_buyer_99')!;
  const approvedSeller = db.users.find(u => u.id === 'usr_seller_02')!;
  const { signedToken: buyerToken } = createSessionForUser(buyer);
  const { signedToken: sellerToken } = createSessionForUser(approvedSeller);

  // Unapproved buyer without seller KYC cannot publish public marketplace listing (403)
  const unapprovedRes = await listingsPost(
    new Request('http://localhost/api/listings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${buyerToken}`,
      },
      body: JSON.stringify({ title: 'Unauthorized Item', price: 5000 }),
    })
  );
  assert.equal(unapprovedRes.status, 403);

  // Approved seller can publish two listings (one for Self-Pickup, one for Porter Home Delivery)
  const makeListing = async (title: string, weightKg: number, dimensions: string) => {
    const r = await listingsPost(
      new Request('http://localhost/api/listings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `portex_session=${sellerToken}`,
        },
        body: JSON.stringify({
          title,
          price: 12000,
          category: 'Electronics',
          weightKg,
          dimensions,
          location: {
            address: 'Gomti Nagar, Lucknow',
            city: 'Lucknow',
            state: 'UP',
            pincode: '226010',
            lat: 26.8467,
            lng: 80.9462,
          },
        }),
      })
    );
    assert.equal(r.status, 201);
    const body = await r.json();
    mutatePlatformDb(m => {
      const l = m.listings.find(x => x.id === body.listing.id);
      if (l) {
        l.status = 'ACTIVE';
        l.verificationStatus = 'APPROVED';
      }
    });
    return body.listing;
  };

  const selfPickupItem = await makeListing('Desk Lamp Self Pickup', 2, '25 x 20 x 20 cm');
  const porterDeliveryItem = await makeListing('Office Chair Porter Delivery', 18, '65 x 60 x 110 cm');

  // Scenario 3: Option A SELF_PICKUP -> Zero driver assignment, Mutual Handover settles Escrow
  const spRes = await ordersPost(
    new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${buyerToken}`,
      },
      body: JSON.stringify({
        listingId: selfPickupItem.id,
        fulfillmentMode: 'SELF_PICKUP',
        paymentMethod: 'RAZORPAY_UPI',
        confirmSandboxImmediate: true,
      }),
    })
  );
  assert.equal(spRes.status, 201);
  const spData = await spRes.json();
  assert.equal(spData.fulfillmentMode, 'SELF_PICKUP');
  assert.equal(spData.order.deliveryId, undefined, 'Self-pickup MUST NOT assign any Porter driver');
  const handoverCode = spData.order.handoverCodePreview;
  assert.ok(handoverCode);

  const confirmAvail = await ordersPatch(
    new Request('http://localhost/api/orders', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${sellerToken}`,
      },
      body: JSON.stringify({ orderId: spData.order.id, action: 'confirmAvailability' }),
    })
  );
  assert.equal(confirmAvail.status, 200);

  const completeSp = await ordersPatch(
    new Request('http://localhost/api/orders', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${sellerToken}`,
      },
      body: JSON.stringify({
        orderId: spData.order.id,
        action: 'completeSelfPickup',
        handoverCode,
      }),
    })
  );
  assert.equal(completeSp.status, 200);
  const completeSpJson = await completeSp.json();
  assert.equal(completeSpJson.order.selfPickupStatus, 'COMPLETED');
  assert.equal(completeSpJson.order.escrowStatus, 'SETTLED');

  // Scenario 4: Option B PORTER_DELIVERY -> Uses unified delivery engine + OTPs + driver earnings
  const pdRes = await ordersPost(
    new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${buyerToken}`,
      },
      body: JSON.stringify({
        listingId: porterDeliveryItem.id,
        fulfillmentMode: 'PORTER_DELIVERY',
        dropAddress: 'Aliganj Sector I, Lucknow',
        dropLat: 26.8854,
        dropLng: 80.9452,
        paymentMethod: 'RAZORPAY_UPI',
        confirmSandboxImmediate: true,
      }),
    })
  );
  assert.equal(pdRes.status, 201);
  const pdData = await pdRes.json();
  assert.equal(pdData.fulfillmentMode, 'PORTER_DELIVERY');
  assert.ok(pdData.delivery?.id, 'Marketplace Porter Delivery links to unified Delivery ID');
  assert.equal(pdData.order.deliveryId, pdData.delivery.id);
});

test('Approved seller listings go live immediately for buyers and do not duplicate on idempotent POST', async () => {
  const { GET: listingsGet, POST: listingsPost } = await import('@/app/api/listings/route');
  const db = readPlatformDb();
  const approvedSeller = db.users.find(u => u.id === 'usr_seller_02')!;
  const { signedToken: sellerToken } = createSessionForUser(approvedSeller);

  const uniqueTitle = `Smart Microwave Oven ${Date.now()}`;
  const postRes = await listingsPost(
    new Request('http://localhost/api/listings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${sellerToken}`,
      },
      body: JSON.stringify({
        title: uniqueTitle,
        description: 'Convection microwave in excellent condition',
        price: 7500,
        category: 'appliances',
        weightKg: 12,
        dimensions: '50 x 40 x 30 cm',
      }),
    })
  );
  assert.equal(postRes.status, 201);
  const postBody = await postRes.json();
  assert.equal(postBody.listing.status, 'ACTIVE');
  assert.equal(postBody.listing.verificationStatus, 'APPROVED');

  // Re-submitting with the same listing ID updates in place instead of creating a duplicate
  const dupRes = await listingsPost(
    new Request('http://localhost/api/listings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${sellerToken}`,
      },
      body: JSON.stringify({
        id: postBody.listing.id,
        title: uniqueTitle,
        description: 'Convection microwave in excellent condition',
        price: 7500,
        category: 'appliances',
        weightKg: 12,
        dimensions: '50 x 40 x 30 cm',
      }),
    })
  );
  assert.equal(dupRes.status, 200);

  // Unauthenticated buyer GET /api/listings returns the seller's listing exactly once
  const buyerGetRes = await listingsGet(new Request('http://localhost/api/listings'));
  assert.equal(buyerGetRes.status, 200);
  const buyerBody = await buyerGetRes.json();
  const matches = buyerBody.listings.filter((l: any) => l.id === postBody.listing.id);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].category, 'appliances');
});

test('Promo validation accurately reports ineligible vehicles/min fare and applies valid promo discounts', async () => {
  const quoteTwoWheelerElite = await calculateDynamicFareQuote({
    pickup: { lat: 26.8505, lng: 81.0065, city: 'Lucknow' },
    drop: { lat: 26.8854, lng: 80.9452, city: 'Lucknow' },
    vehicleType: 'TWO_WHEELER',
    weightKg: 12,
    promoCode: 'ELITE20',
  });
  assert.equal(quoteTwoWheelerElite.selectedQuote.vehicle.type, 'TWO_WHEELER');
  assert.equal(quoteTwoWheelerElite.selectedQuote.pricing.promoDiscount, 0);
  assert.equal(quoteTwoWheelerElite.appliedPromoCode, undefined);
  assert.ok(quoteTwoWheelerElite.promoError?.includes('applies only to'));

  const quoteTwoWheelerPortex50 = await calculateDynamicFareQuote({
    pickup: { lat: 26.8505, lng: 81.0065, city: 'Lucknow' },
    drop: { lat: 26.852, lng: 81.008, city: 'Lucknow' },
    vehicleType: 'TWO_WHEELER',
    weightKg: 2,
    promoCode: 'PORTEX50',
  });
  assert.equal(quoteTwoWheelerPortex50.selectedQuote.pricing.promoDiscount, 0);
  assert.equal(quoteTwoWheelerPortex50.appliedPromoCode, undefined);
  assert.ok(quoteTwoWheelerPortex50.promoError?.includes('minimum fare'));

  const quoteTataAceElite = await calculateDynamicFareQuote({
    pickup: { lat: 26.8505, lng: 81.0065, city: 'Lucknow' },
    drop: { lat: 26.91, lng: 80.92, city: 'Lucknow' },
    vehicleType: 'TATA_ACE_MINI_TRUCK',
    weightKg: 120,
    needLoadingHelper: true,
    promoCode: 'ELITE20',
  });
  assert.equal(quoteTataAceElite.selectedQuote.vehicle.type, 'TATA_ACE_MINI_TRUCK');
  assert.equal(quoteTataAceElite.appliedPromoCode, 'ELITE20');
  assert.equal(quoteTataAceElite.promoError, undefined);
  assert.ok(quoteTataAceElite.selectedQuote.pricing.promoDiscount > 0);
});

test('Listing creation stores multiple photos on one listing, blocks accidental duplicates, and preserves separate listings', async () => {
  const { GET: listingsGet, POST: listingsPost } = await import('@/app/api/listings/route');
  const { GET: sellerGet } = await import('@/app/api/seller/route');
  const { normalizePlatformDatabase, readPlatformDb } = await import('@/lib/server/platformStore');

  const db = readPlatformDb();
  const approvedSeller = db.users.find(u => u.id === 'usr_seller_02')!;
  const { signedToken: sellerToken } = createSessionForUser(approvedSeller);

  const baseCount = (await (await listingsGet(new Request('http://localhost/api/listings'))).json()).listings.length;
  const baseSellerCount = (
    await (
      await sellerGet(
        new Request('http://localhost/api/seller', {
          headers: { cookie: `portex_session=${sellerToken}` },
        })
      )
    ).json()
  ).listings.length;

  // 1. Create one product with multiple images -> creates exactly 1 listing with all images
  const multiImgTitle = `Aston Martin Vantage ${Date.now()}`;
  const multiImages = [
    'https://images.unsplash.com/photo-1580273916550-e323be2ae537?w=800',
    'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800',
    'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?w=800',
  ];
  const res1 = await listingsPost(
    new Request('http://localhost/api/listings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${sellerToken}`,
      },
      body: JSON.stringify({
        title: multiImgTitle,
        description: 'V8 Twin Turbo Coupe in pristine collector condition',
        price: 18500000,
        category: 'vehicles',
        images: multiImages,
        weightKg: 1500,
        dimensions: '446 x 194 x 127 cm',
      }),
    })
  );
  assert.equal(res1.status, 201);
  const body1 = await res1.json();
  assert.equal(body1.listing.images.length, 3);
  assert.deepEqual(body1.listing.images, multiImages);

  // 2. Accidental immediate back-to-back duplicate submission (without ID) returns the existing listing
  const resAccidentalDup = await listingsPost(
    new Request('http://localhost/api/listings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${sellerToken}`,
      },
      body: JSON.stringify({
        title: multiImgTitle,
        description: 'V8 Twin Turbo Coupe in pristine collector condition',
        price: 18500000,
        category: 'vehicles',
        images: multiImages,
        weightKg: 1500,
        dimensions: '446 x 194 x 127 cm',
      }),
    })
  );
  assert.equal(resAccidentalDup.status, 200);
  const bodyDup = await resAccidentalDup.json();
  assert.equal(bodyDup.deduplicated, true);
  assert.equal(bodyDup.listing.id, body1.listing.id);

  // Refresh / GET /api/listings & GET /api/seller still show only 1 card for that product
  const afterRefresh = await (await listingsGet(new Request('http://localhost/api/listings'))).json();
  const createdMatches = afterRefresh.listings.filter((l: any) => l.title === multiImgTitle);
  assert.equal(createdMatches.length, 1);

  const sellerAfterRefresh = await (
    await sellerGet(
      new Request('http://localhost/api/seller', {
        headers: { cookie: `portex_session=${sellerToken}` },
      })
    )
  ).json();
  assert.equal(sellerAfterRefresh.listings.filter((l: any) => l.title === multiImgTitle).length, 1);
  assert.equal(sellerAfterRefresh.listings.length, baseSellerCount + 1);

  // 3. Creating another separate product (even with distinct ID & identical title/price) creates a second listing
  const secondSeparateId = `lst-separate-${Date.now()}`;
  const res2 = await listingsPost(
    new Request('http://localhost/api/listings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${sellerToken}`,
      },
      body: JSON.stringify({
        id: secondSeparateId,
        title: multiImgTitle,
        description: 'Second legitimate coupe unit with distinct chassis',
        price: 18500000,
        category: 'vehicles',
        images: multiImages,
        weightKg: 1500,
        dimensions: '446 x 194 x 127 cm',
      }),
    })
  );
  assert.equal(res2.status, 201);
  const body2 = await res2.json();
  assert.equal(body2.listing.id, secondSeparateId);

  const afterSecond = await (await listingsGet(new Request('http://localhost/api/listings'))).json();
  assert.equal(afterSecond.listings.length, baseCount + 2);
  assert.equal(afterSecond.listings.filter((l: any) => l.title === multiImgTitle).length, 2);

  // 4. normalizePlatformDatabase collapses near-simultaneous identical duplicates (<60s) while keeping >60s separate listings
  const dbSnapshot = structuredClone(readPlatformDb());
  const sampleListing = dbSnapshot.listings[0];
  const baseTs = Date.now();
  dbSnapshot.listings = [
    { ...sampleListing, id: 'lst-legacy-1', title: 'watch', price: 1748, createdAt: new Date(baseTs).toISOString() },
    { ...sampleListing, id: 'lst-legacy-2', title: 'watch', price: 1748, createdAt: new Date(baseTs + 9377).toISOString() },
    { ...sampleListing, id: 'lst-legit-later', title: 'watch', price: 1748, createdAt: new Date(baseTs - 120_000).toISOString() },
  ];
  const normalized = normalizePlatformDatabase(dbSnapshot);
  assert.equal(normalized.listings.length, 2);
  assert.ok(normalized.listings.some(l => l.id === 'lst-legacy-1'));
  assert.ok(!normalized.listings.some(l => l.id === 'lst-legacy-2'));
  assert.ok(normalized.listings.some(l => l.id === 'lst-legit-later'));
});

test('Seller-to-Buyer sync: enforces admin approval, blocks includeAll bypass, redacts private phone, and publishes approved items to TradeSquare', async () => {
  const { GET: listingsGet, POST: listingsPost, PATCH: listingsPatch } = await import('@/app/api/listings/route');
  const { GET: sellerGet } = await import('@/app/api/seller/route');

  const db = readPlatformDb();
  const sellerUser = db.users.find(u => u.id === 'usr_seller_02')!;
  const buyerUser = db.users.find(u => u.id === 'usr_buyer_99')!;
  const adminUser = db.users.find(u => u.role === 'ADMIN')!;
  const { signedToken: sellerToken } = createSessionForUser(sellerUser);
  const { signedToken: buyerToken } = createSessionForUser(buyerUser);
  const { signedToken: adminToken } = createSessionForUser(adminUser);

  // 1. Seller creates a pending-moderation listing (simulating pre-moderation queue)
  const pendingTitle = `Vintage Chronograph ${Date.now()}`;
  const pendingImages = [
    'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800',
    'https://images.unsplash.com/photo-1547996160-81dfa63595aa?w=800',
  ];
  const createRes = await listingsPost(
    new Request('http://localhost/api/listings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${sellerToken}` },
      body: JSON.stringify({
        title: pendingTitle,
        description: 'Automatic mechanical timepiece in original box',
        price: 12500,
        category: 'fashion',
        images: pendingImages,
        weightKg: 1.5,
        dimensions: '20 x 15 x 10 cm',
        location: {
          address: 'Royal Palms, Gomti Nagar Extension',
          city: 'Lucknow',
          state: 'Uttar Pradesh',
          pincode: '226010',
          lat: 26.85,
          lng: 81.0,
        },
      }),
    })
  );
  assert.equal(createRes.status, 201);
  const createdBody = await createRes.json();
  const listingId = createdBody.listing.id;

  // Put listing into PENDING_APPROVAL / PENDING state to verify admin gate end-to-end
  mutatePlatformDb(m => {
    const rec = m.listings.find(x => x.id === listingId);
    if (rec) {
      rec.status = 'PENDING_APPROVAL';
      rec.verificationStatus = 'PENDING';
    }
  });

  // 2. Seller sees it in Seller Hub; Buyer TradeSquare (even with ?includeAll=true) must NOT see PENDING listing
  const sellerHubRes = await sellerGet(
    new Request('http://localhost/api/seller', { headers: { cookie: `portex_session=${sellerToken}` } })
  );
  assert.equal(sellerHubRes.status, 200);
  const sellerHubData = await sellerHubRes.json();
  assert.ok(sellerHubData.listings.some((l: any) => l.id === listingId));

  const buyerBypassTry = await listingsGet(
    new Request('http://localhost/api/listings?includeAll=true', {
      headers: { cookie: `portex_session=${buyerToken}` },
    })
  );
  assert.equal(buyerBypassTry.status, 200);
  const buyerBypassData = await buyerBypassTry.json();
  assert.ok(!buyerBypassData.listings.some((l: any) => l.id === listingId), 'Pending item must stay hidden from Buyers');
  // Existing approved listings preserve privacy by redacting sellerPhone for buyers
  for (const item of buyerBypassData.listings) {
    if (item.sellerId !== buyerUser.id) {
      assert.equal(item.sellerPhone, '');
    }
  }

  // 3. Seller / Buyer cannot self-approve via PATCH (must return 403)
  const selfApproveRes = await listingsPatch(
    new Request('http://localhost/api/listings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${sellerToken}` },
      body: JSON.stringify({ id: listingId, verificationStatus: 'APPROVED' }),
    })
  );
  assert.equal(selfApproveRes.status, 403);

  // 4. Admin approves listing -> immediately visible in Buyer TradeSquare with full details & multiple images
  const adminApproveRes = await listingsPatch(
    new Request('http://localhost/api/listings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${adminToken}` },
      body: JSON.stringify({ id: listingId, verificationStatus: 'APPROVED' }),
    })
  );
  assert.equal(adminApproveRes.status, 200);
  const approvedJson = await adminApproveRes.json();
  assert.equal(approvedJson.listing.verificationStatus, 'APPROVED');
  assert.equal(approvedJson.listing.status, 'ACTIVE');

  // Refresh Buyer TradeSquare multiple times -> visible once with all metadata & images, lst-101 still intact
  const buyerView1 = await (
    await listingsGet(new Request('http://localhost/api/listings', { headers: { cookie: `portex_session=${buyerToken}` } }))
  ).json();
  const buyerView2 = await (
    await listingsGet(new Request('http://localhost/api/listings', { headers: { cookie: `portex_session=${buyerToken}` } }))
  ).json();
  const matches1 = buyerView1.listings.filter((l: any) => l.id === listingId);
  const matches2 = buyerView2.listings.filter((l: any) => l.id === listingId);
  assert.equal(matches1.length, 1);
  assert.equal(matches2.length, 1);
  assert.equal(matches1[0].title, pendingTitle);
  assert.equal(matches1[0].price, 12500);
  assert.deepEqual(matches1[0].images, pendingImages);
  assert.equal(matches1[0].location.city, 'Lucknow');
  assert.equal(matches1[0].sellerPhone, '');
  assert.ok(buyerView1.listings.some((l: any) => l.id === 'lst-101'), 'Existing lst-101 stays intact');

  // 5. Rejecting hides listing from Buyer TradeSquare while keeping Seller visibility
  const rejectRes = await listingsPatch(
    new Request('http://localhost/api/listings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${adminToken}` },
      body: JSON.stringify({ id: listingId, verificationStatus: 'REJECTED', moderationReason: 'Policy check' }),
    })
  );
  assert.equal(rejectRes.status, 200);
  const buyerAfterReject = await (
    await listingsGet(new Request('http://localhost/api/listings', { headers: { cookie: `portex_session=${buyerToken}` } }))
  ).json();
  assert.ok(!buyerAfterReject.listings.some((l: any) => l.id === listingId));
});

test('Unified Buyer & Seller account linking, independent images, mode switching, and permission checks', async () => {
  const { POST: registerPost } = await import('@/app/api/auth/register/route');
  const { POST: loginPost } = await import('@/app/api/auth/login/route');
  const { GET: meGet, PATCH: mePatch, POST: mePost } = await import('@/app/api/auth/me/route');
  const { PATCH: sellerPatch } = await import('@/app/api/seller/route');
  const { POST: adminOverviewPost } = await import('@/app/api/admin/overview/route');
  const { POST: listingsPost, GET: listingsGet } = await import('@/app/api/listings/route');

  const extractSession = (setCookie: string | null) => {
    const m = String(setCookie || '').match(/portex_session=([^;]+)/);
    return m ? m[1] : '';
  };

  // 1. Register as Buyer with independent Buyer photo
  const buyerEmail = `buyer.unified.${Date.now()}@portex.in`;
  const buyerPhoto1 = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300';
  const regBuyerRes = await registerPost(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'BUYER',
        fullName: 'Aarav Buyer',
        email: buyerEmail,
        phone: `+91 98${String(Date.now()).slice(-8)}`,
        password: 'password123',
        city: 'Lucknow',
        buyerPhotoUrl: buyerPhoto1,
      }),
    })
  );
  assert.equal(regBuyerRes.status, 201);
  const regBuyerData = await regBuyerRes.json();
  assert.deepEqual(regBuyerData.enabledRoles, ['BUYER']);
  assert.equal(regBuyerData.buyerProfile.profilePhotoUrl, buyerPhoto1);
  assert.equal(regBuyerData.sellerProfile, null);
  const aaravToken = extractSession(regBuyerRes.headers.get('set-cookie'));
  const aaravUserId = regBuyerData.user.id;

  // Switching to SELLER before linking MUST fail with 403
  const illegalSwitchRes = await mePost(
    new Request('http://localhost/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({ action: 'switchRole', targetRole: 'SELLER' }),
    })
  );
  assert.equal(illegalSwitchRes.status, 403);

  // Save a Buyer delivery address to verify preservation during Become a Seller
  const addrRes = await mePost(
    new Request('http://localhost/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({
        action: 'addAddress',
        tag: 'Home',
        line1: 'Sector 4, Gomti Nagar',
        city: 'Lucknow',
        pincode: '226010',
        isDefault: true,
      }),
    })
  );
  assert.equal(addrRes.status, 200);

  // 2. Existing Buyer -> Become a Seller under SAME userId with independent Seller photo & logo
  const sellerPhoto1 = 'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=300';
  const shopLogo1 = 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=300';
  const activateSellerRes = await mePost(
    new Request('http://localhost/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({
        action: 'activateSeller',
        password: 'password123',
        sellerType: 'BUSINESS',
        storeName: 'Aarav Tech Studio',
        storeDescription: 'Pre-owned workstations & monitors',
        address: 'Hazratganj Market, Lucknow',
        panNumber: 'ABCDE1234F',
        identityDocNumber: '998877665544',
        bankAccountNo: '112233445566',
        bankIfsc: 'HDFC0000123',
        upiId: 'aarav@okhdfcbank',
        profilePhotoUrl: sellerPhoto1,
        shopLogoUrl: shopLogo1,
      }),
    })
  );
  assert.equal(activateSellerRes.status, 200);
  const activateSellerData = await activateSellerRes.json();
  assert.equal(activateSellerData.user.id, aaravUserId);
  assert.equal(activateSellerData.sellerProfile.userId, aaravUserId);
  assert.equal(activateSellerData.sellerProfile.kycStatus, 'PENDING_REVIEW');
  assert.equal(activateSellerData.sellerProfile.profilePhotoUrl, sellerPhoto1);
  assert.equal(activateSellerData.sellerProfile.shopLogoUrl, shopLogo1);
  assert.equal(activateSellerData.buyerProfile.profilePhotoUrl, buyerPhoto1);
  assert.ok(activateSellerData.enabledRoles.includes('BUYER'));
  assert.ok(activateSellerData.enabledRoles.includes('SELLER'));

  // 3. Independent image update: updating Buyer photo must NOT affect Seller photo/logo, and vice versa
  const buyerPhoto2 = 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300';
  const updBuyerRes = await mePatch(
    new Request('http://localhost/api/auth/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({
        buyerProfile: { displayName: 'Aarav Shopper', profilePhotoUrl: buyerPhoto2 },
      }),
    })
  );
  assert.equal(updBuyerRes.status, 200);

  const sellerPhoto2 = 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=300';
  const updSellerRes = await sellerPatch(
    new Request('http://localhost/api/seller', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({
        storeDescription: 'Updated certified store description',
        profilePhotoUrl: sellerPhoto2,
      }),
    })
  );
  assert.equal(updSellerRes.status, 200);

  const meAfterImgs = await (
    await meGet(new Request('http://localhost/api/auth/me', { headers: { cookie: `portex_session=${aaravToken}` } }))
  ).json();
  assert.equal(meAfterImgs.buyerProfile.displayName, 'Aarav Shopper');
  assert.equal(meAfterImgs.buyerProfile.profilePhotoUrl, buyerPhoto2);
  assert.equal(meAfterImgs.sellerProfile.profilePhotoUrl, sellerPhoto2);
  assert.equal(meAfterImgs.sellerProfile.shopLogoUrl, shopLogo1);
  assert.equal(meAfterImgs.addresses.length, 1, 'Saved Buyer delivery address preserved');

  // Admin portal stays protected (403) even for dual Buyer+Seller account
  const adminDenyRes = await adminOverviewPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: aaravUserId, decision: 'APPROVED' }),
    })
  );
  assert.equal(adminDenyRes.status, 403);

  // Admin approves Seller KYC -> user keeps BOTH profiles, now can publish listings even when active UI mode is switched
  const dbNow = readPlatformDb();
  const adminUser = dbNow.users.find(u => u.role === 'ADMIN')!;
  const { signedToken: adminToken } = createSessionForUser(adminUser);
  const approveKycRes = await adminOverviewPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${adminToken}` },
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: aaravUserId, decision: 'APPROVED' }),
    })
  );
  assert.equal(approveKycRes.status, 200);

  // 4. Common Login returns both roles and independent profiles; mode switch keeps session & data
  const loginRes = await loginPost(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'password', identifier: buyerEmail, password: 'password123' }),
    })
  );
  assert.equal(loginRes.status, 200);
  const loginData = await loginRes.json();
  assert.ok(loginData.enabledRoles.includes('BUYER'));
  assert.ok(loginData.enabledRoles.includes('SELLER'));
  assert.equal(loginData.buyerProfile.profilePhotoUrl, buyerPhoto2);
  assert.equal(loginData.sellerProfile.profilePhotoUrl, sellerPhoto2);

  const switchToSellerRes = await mePost(
    new Request('http://localhost/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({ action: 'switchRole', targetRole: 'SELLER' }),
    })
  );
  assert.equal(switchToSellerRes.status, 200);
  const switchToSellerData = await switchToSellerRes.json();
  assert.equal(switchToSellerData.user.role, 'SELLER');

  // Publishing listing uses Seller's store avatar (sellerPhoto2), NOT Buyer's photo (buyerPhoto2)
  const postRes = await listingsPost(
    new Request('http://localhost/api/listings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({
        title: `Studio Display ${Date.now()}`,
        description: '5K Retina reference monitor',
        price: 68000,
        category: 'electronics',
        weightKg: 9,
      }),
    })
  );
  assert.equal(postRes.status, 201);
  const postData = await postRes.json();
  assert.equal(postData.listing.sellerId, aaravUserId);
  assert.equal(postData.listing.sellerAvatar, sellerPhoto2);

  // Switch back to Buyer mode -> listing remains visible & Seller profile untouched
  const switchToBuyerRes = await mePost(
    new Request('http://localhost/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${aaravToken}` },
      body: JSON.stringify({ action: 'switchRole', targetRole: 'BUYER' }),
    })
  );
  assert.equal(switchToBuyerRes.status, 200);
  const buyerTradeGet = await (await listingsGet(new Request('http://localhost/api/listings'))).json();
  assert.ok(buyerTradeGet.listings.some((l: any) => l.id === postData.listing.id));

  // 5. New Seller registration -> Activate Buyer Profile -> preserves Seller profile/KYC
  const sellerOnlyEmail = `seller.only.${Date.now()}@portex.in`;
  const regSellerRes = await registerPost(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'SELLER',
        sellerType: 'INDIVIDUAL',
        fullName: 'Meera Store',
        storeName: 'Meera Crafts',
        email: sellerOnlyEmail,
        phone: `+91 97${String(Date.now()).slice(-8)}`,
        password: 'password123',
        city: 'Lucknow',
        sellerPhotoUrl: sellerPhoto1,
        panNumber: 'MEERA1234P',
        upiId: 'meera@upi',
      }),
    })
  );
  assert.equal(regSellerRes.status, 201);
  const regSellerData = await regSellerRes.json();
  assert.deepEqual(regSellerData.enabledRoles, ['SELLER']);
  assert.equal(regSellerData.buyerProfile, null);
  assert.equal(regSellerData.sellerProfile.profilePhotoUrl, sellerPhoto1);
  const meeraToken = extractSession(regSellerRes.headers.get('set-cookie'));

  const activateBuyerRes = await mePost(
    new Request('http://localhost/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${meeraToken}` },
      body: JSON.stringify({
        action: 'activateBuyer',
        displayName: 'Meera Personal',
        profilePhotoUrl: buyerPhoto1,
        city: 'Lucknow',
        pincode: '226010',
      }),
    })
  );
  assert.equal(activateBuyerRes.status, 200);
  const activateBuyerData = await activateBuyerRes.json();
  assert.equal(activateBuyerData.user.id, regSellerData.user.id);
  assert.ok(activateBuyerData.enabledRoles.includes('SELLER'));
  assert.ok(activateBuyerData.enabledRoles.includes('BUYER'));
  assert.equal(activateBuyerData.buyerProfile.profilePhotoUrl, buyerPhoto1);
  assert.equal(activateBuyerData.sellerProfile.profilePhotoUrl, sellerPhoto1);
  assert.equal(activateBuyerData.sellerProfile.storeName, 'Meera Crafts');
});

test('14. Merged OLX login & unified Buyer+Seller registration work on one account', async () => {
  const { POST: registerPost } = await import('@/app/api/auth/register/route');
  const { POST: loginPost } = await import('@/app/api/auth/login/route');
  // Merged Marketplace demo user logs in with both SELLER & BUYER enabled
  const demoLoginRes = await loginPost(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        method: 'password',
        identifier: 'priya.patel@patelhome.in',
        password: 'password123',
      }),
    })
  );
  assert.equal(demoLoginRes.status, 200);
  const demoLoginData = await demoLoginRes.json();
  assert.equal(demoLoginData.success, true);
  assert.ok(demoLoginData.enabledRoles.includes('SELLER'));
  assert.ok(demoLoginData.enabledRoles.includes('BUYER'));
  assert.ok(demoLoginData.buyerProfile);
  assert.ok(demoLoginData.sellerProfile);

  // Unified Buyer & Seller registration (activateBuyerToo: true) creates independent profiles
  const unifiedEmail = `olx.merged.${Date.now()}@portex.in`;
  const buyerPhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const sellerPhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const unifiedRegRes = await registerPost(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'SELLER',
        activateBuyerToo: true,
        sellerType: 'BUSINESS',
        fullName: 'Vikram Unified',
        storeName: 'Vikram Vintage Hub',
        email: unifiedEmail,
        phone: `+91 96${String(Date.now()).slice(-8)}`,
        password: 'password123',
        city: 'Lucknow',
        buyerPhotoUrl: buyerPhoto,
        sellerPhotoUrl: sellerPhoto,
        upiId: 'vikram@okicici',
        panNumber: 'VIKRM1234K',
      }),
    })
  );
  assert.equal(unifiedRegRes.status, 201);
  const unifiedRegData = await unifiedRegRes.json();
  assert.ok(unifiedRegData.enabledRoles.includes('SELLER'));
  assert.ok(unifiedRegData.enabledRoles.includes('BUYER'));
  assert.equal(unifiedRegData.buyerProfile.profilePhotoUrl, buyerPhoto);
  assert.equal(unifiedRegData.sellerProfile.profilePhotoUrl, sellerPhoto);
  assert.equal(unifiedRegData.sellerProfile.storeName, 'Vikram Vintage Hub');
});

test('15. Independent multi-window Bearer sessions and clean Seller logout without affecting other windows', async () => {
  const { POST: loginPost } = await import('@/app/api/auth/login/route');
  const { POST: logoutPost } = await import('@/app/api/auth/logout/route');
  const { GET: meGet } = await import('@/app/api/auth/me/route');

  const sellerLoginRes = await loginPost(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        method: 'password',
        identifier: 'priya.patel@patelhome.in',
        password: 'password123',
      }),
    })
  );
  assert.equal(sellerLoginRes.status, 200);
  const sellerData = await sellerLoginRes.json();
  assert.ok(sellerData.sessionToken);

  const buyerLoginRes = await loginPost(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        method: 'password',
        identifier: 'krishna.verma@example.com',
        password: 'password123',
      }),
    })
  );
  assert.equal(buyerLoginRes.status, 200);
  const buyerData = await buyerLoginRes.json();
  assert.ok(buyerData.sessionToken);
  assert.notEqual(sellerData.sessionToken, buyerData.sessionToken);

  // Window 1 uses Seller Bearer token even if shared cookie holds Buyer token
  const win1Me = await (
    await meGet(
      new Request('http://localhost/api/auth/me', {
        headers: {
          Authorization: `Bearer ${sellerData.sessionToken}`,
          cookie: `portex_session=${buyerData.sessionToken}`,
        },
      })
    )
  ).json();
  assert.equal(win1Me.authenticated, true);
  assert.equal(win1Me.user.email, 'priya.patel@patelhome.in');

  // Window 2 uses Buyer Bearer token independently
  const win2Me = await (
    await meGet(
      new Request('http://localhost/api/auth/me', {
        headers: {
          Authorization: `Bearer ${buyerData.sessionToken}`,
          cookie: `portex_session=${sellerData.sessionToken}`,
        },
      })
    )
  ).json();
  assert.equal(win2Me.authenticated, true);
  assert.equal(win2Me.user.email, 'krishna.verma@example.com');

  // Logging out Window 1 (Seller) revokes Seller session and expires cookies, while Buyer stays logged in
  const logoutRes = await logoutPost(
    new Request('http://localhost/api/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sellerData.sessionToken}`,
      },
      body: JSON.stringify({ allSessions: false }),
    })
  );
  assert.equal(logoutRes.status, 200);
  const setCookieHeader = logoutRes.headers.get('set-cookie') || '';
  assert.ok(setCookieHeader.includes('portex_session=;'));

  const win1AfterLogout = await (
    await meGet(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${sellerData.sessionToken}` },
      })
    )
  ).json();
  assert.equal(win1AfterLogout.authenticated, false);

  const win2StillAlive = await (
    await meGet(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${buyerData.sessionToken}` },
      })
    )
  ).json();
  assert.equal(win2StillAlive.authenticated, true);
  assert.equal(win2StillAlive.user.email, 'krishna.verma@example.com');
});

test('16. Unified Buyer, Seller & B2B single-account auth, role switching, independent images & duplicate conflict protection', async () => {
  const { POST: registerPost } = await import('@/app/api/auth/register/route');
  const { POST: loginPost } = await import('@/app/api/auth/login/route');
  const { GET: meGet, POST: mePost, PATCH: mePatch } = await import('@/app/api/auth/me/route');
  const { GET: bizGet, POST: bizPost } = await import('@/app/api/business/route');
  const { PATCH: sellerPatch } = await import('@/app/api/seller/route');
  const { POST: adminPost } = await import('@/app/api/admin/overview/route');
  const { readPlatformDb } = await import('@/lib/server/platformStore');

  const ts = Date.now();
  const imgBuyer = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const imgSeller = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const imgBiz = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWPjfDwAEfQHzp5iWAAAAAElFTkSuQmCC';

  // 1. Buyer-only login & strict B2B permission enforcement
  const krishnaRes = await (
    await loginPost(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'password', identifier: 'krishna.verma@example.com', password: 'password123' }),
      })
    )
  ).json();
  assert.equal(krishnaRes.success, true);
  assert.deepEqual(krishnaRes.enabledRoles, ['BUYER']);
  const buyerOnlyBizGet = await (
    await bizGet(new Request('http://localhost/api/business', { headers: { Authorization: `Bearer ${krishnaRes.sessionToken}` } }))
  ).json();
  assert.equal(buyerOnlyBizGet.needsActivation, true);
  assert.equal(buyerOnlyBizGet.account, null);

  // 2. Seller-only registration + login
  const sellerOnlyEmail = `seller.only.${ts}@portex.in`;
  const selRegRes = await registerPost(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'SELLER',
        fullName: 'Asha Crafts',
        email: sellerOnlyEmail,
        phone: `+91 91${String(ts).slice(-8)}`,
        password: 'password123',
        city: 'Lucknow',
        storeName: 'Asha Artisans',
        panNumber: 'ASHAC1234D',
        sellerPhotoUrl: imgSeller,
      }),
    })
  );
  assert.equal(selRegRes.status, 201);
  const selReg = await selRegRes.json();
  assert.deepEqual(selReg.enabledRoles, ['SELLER']);
  assert.equal(selReg.buyerProfile, null);
  assert.equal(selReg.businessProfile, null);

  // 3. B2B-only registration + login (no Buyer/Seller until linked)
  const b2bEmail = `b2b.only.${ts}@portex.in`;
  const b2bRegRes = await registerPost(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'ENTERPRISE',
        fullName: 'Rohan Procurement',
        email: b2bEmail,
        phone: `+91 92${String(ts).slice(-8)}`,
        password: 'password123',
        city: 'Lucknow',
        companyName: 'Rohan Steel & Cargo',
        gstin: '09ROHAN1234A1Z5',
        billingAddress: 'Plot 8, Transport Nagar, Lucknow',
        businessLogoUrl: imgBiz,
        bulkPurchasingEnabled: true,
        bulkSellingEnabled: true,
      }),
    })
  );
  assert.equal(b2bRegRes.status, 201);
  const b2bReg = await b2bRegRes.json();
  assert.deepEqual(b2bReg.enabledRoles, ['ENTERPRISE']);
  assert.equal(b2bReg.buyerProfile, null);
  assert.equal(b2bReg.sellerProfile, null);
  assert.equal(b2bReg.businessProfile.companyName, 'Rohan Steel & Cargo');
  assert.equal(b2bReg.businessProfile.businessLogoUrl, imgBiz);
  assert.equal(b2bReg.businessProfile.verificationStatus, 'PENDING_REVIEW');

  // 4. Duplicate registration safely blocks duplicate accounts with 409 accountExists
  const dupRes = await registerPost(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'BUYER',
        fullName: 'Rohan Procurement Duplicate',
        email: b2bEmail,
        phone: `+91 93${String(ts).slice(-8)}`,
        password: 'password123',
      }),
    })
  );
  assert.equal(dupRes.status, 409);
  const dupData = await dupRes.json();
  assert.equal(dupData.accountExists, true);

  // 5. Seller + B2B account linking (Asha links Business B2B)
  const linkBizRes = await mePost(
    new Request('http://localhost/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${selReg.sessionToken}` },
      body: JSON.stringify({
        action: 'activateBusiness',
        companyName: 'Asha Wholesale Imports',
        gstin: '09ASHAB1234Z1A9',
        billingAddress: 'Plot 12, Gomti Nagar, Lucknow',
        businessLogoUrl: imgBiz,
      }),
    })
  );
  assert.equal(linkBizRes.status, 200);
  const linkBizData = await linkBizRes.json();
  assert.ok(linkBizData.enabledRoles.includes('SELLER'));
  assert.ok(linkBizData.enabledRoles.includes('ENTERPRISE'));
  const uidShared = linkBizData.user.id;

  // 6. Account with ALL THREE roles: add Buyer profile to the exact same User ID (Buyer + Seller + B2B)
  const linkBuyerRes = await mePost(
    new Request('http://localhost/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${linkBizData.sessionToken}` },
      body: JSON.stringify({
        action: 'activateBuyer',
        displayName: 'Asha Personal Buyer',
        profilePhotoUrl: imgBuyer,
        city: 'Lucknow',
      }),
    })
  );
  assert.equal(linkBuyerRes.status, 200);
  const all3 = await linkBuyerRes.json();
  assert.equal(all3.user.id, uidShared);
  assert.ok(all3.enabledRoles.includes('BUYER'));
  assert.ok(all3.enabledRoles.includes('SELLER'));
  assert.ok(all3.enabledRoles.includes('ENTERPRISE'));

  // 7. Switching seamlessly between BUYER -> SELLER -> ENTERPRISE without logging out + remembering last mode
  for (const mode of ['BUYER', 'SELLER', 'ENTERPRISE'] as const) {
    const swRes = await mePost(
      new Request('http://localhost/api/auth/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${all3.sessionToken}` },
        body: JSON.stringify({ action: 'switchRole', targetRole: mode }),
      })
    );
    assert.equal(swRes.status, 200);
    const swData = await swRes.json();
    assert.equal(swData.user.role, mode);
    assert.equal(swData.user.id, uidShared);
  }
  const reloginSame = await (
    await loginPost(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'password', identifier: sellerOnlyEmail, password: 'password123' }),
      })
    )
  ).json();
  assert.equal(reloginSame.user.role, 'ENTERPRISE');
  assert.equal(reloginSame.user.id, uidShared);

  // 8. Independent images & info: updating Buyer, Seller, and B2B never overwrites the others
  await mePatch(
    new Request('http://localhost/api/auth/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reloginSame.sessionToken}` },
      body: JSON.stringify({ buyerProfile: { displayName: 'Asha Buyer Updated', profilePhotoUrl: imgBuyer } }),
    })
  );
  await sellerPatch(
    new Request('http://localhost/api/seller', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reloginSame.sessionToken}` },
      body: JSON.stringify({ storeName: 'Asha Store Updated', profilePhotoUrl: imgSeller }),
    })
  );
  await bizPost(
    new Request('http://localhost/api/business', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reloginSame.sessionToken}` },
      body: JSON.stringify({
        action: 'saveProfile',
        companyName: 'Asha Wholesale Updated',
        businessLogoUrl: imgBiz,
      }),
    })
  );
  await bizPost(
    new Request('http://localhost/api/business', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reloginSame.sessionToken}` },
      body: JSON.stringify({
        action: 'createEnquiry',
        subject: 'Bulk Handicrafts Lot',
        productOrCargo: '100 Brass Lamps',
        quantity: '100 Units',
      }),
    })
  );

  const meFinal = await (
    await meGet(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${reloginSame.sessionToken}` },
      })
    )
  ).json();
  assert.equal(meFinal.buyerProfile.displayName, 'Asha Buyer Updated');
  assert.equal(meFinal.buyerProfile.profilePhotoUrl, imgBuyer);
  assert.equal(meFinal.sellerProfile.storeName, 'Asha Store Updated');
  assert.equal(meFinal.sellerProfile.profilePhotoUrl, imgSeller);
  assert.equal(meFinal.businessProfile.companyName, 'Asha Wholesale Updated');
  assert.equal(meFinal.businessProfile.businessLogoUrl, imgBiz);
  assert.equal(meFinal.businessProfile.enquiries.length, 1);

  // 9. Admin Business Verification preserves KYC gate and updates cleanly
  const adminLogin = await (
    await loginPost(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'password',
          identifier: 'admin@portexlogistics.in',
          password: 'admin123',
          twoFactorCode: '918273',
        }),
      })
    )
  ).json();
  const verifyBizRes = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.sessionToken}` },
      body: JSON.stringify({ action: 'reviewBusinessVerification', userId: uidShared, decision: 'APPROVED' }),
    })
  );
  assert.equal(verifyBizRes.status, 200);
  const verifyBizData = await verifyBizRes.json();
  assert.equal(verifyBizData.businessAccount.verificationStatus, 'APPROVED');

  // 10. Existing seeded business & listing records remain intact
  const dbCheck = readPlatformDb();
  assert.ok(dbCheck.businessAccounts.some(b => b.id === 'biz_sharma_01'));
  assert.ok(dbCheck.listings.length >= 4);
});

test('Driver Dispatch E2E: login, duty toggle, strict vehicle filter, atomic accept, admin sync, persistent reject & offline block', async () => {
  const { POST: loginPost } = await import('@/app/api/auth/login/route');
  const { GET: dispatchGet, POST: dispatchPost } = await import('@/app/api/dispatch/route');
  const { GET: adminOverviewGet } = await import('@/app/api/admin/overview/route');
  const { isVehicleMatched } = await import('@/lib/data/mockData');

  // Strict vehicle matching helper must never conflate heavy/medium trucks with Tata Ace mini truck
  assert.equal(isVehicleMatched('EICHER_14FT', 'TATA_ACE_MINI_TRUCK'), false);
  assert.equal(isVehicleMatched('TWO_WHEELER', 'TATA_ACE_MINI_TRUCK'), false);
  assert.equal(isVehicleMatched('TATA_ACE_MINI_TRUCK', 'TATA_ACE_MINI_TRUCK'), true);

  // 1. Driver logs in
  const drvLoginRes = await loginPost(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'password', identifier: 'imran.driver@portexlogistics.in', password: 'password123' }),
    })
  );
  assert.equal(drvLoginRes.status, 200);
  const drvLogin = await drvLoginRes.json();
  const drvHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${drvLogin.sessionToken}` };

  // Seed two Tata Ace requests + one Eicher 14ft request + second eligible Tata Ace driver
  const ts = Date.now();
  const aceAcceptId = `del_e2e_ace_accept_${ts}`;
  const aceRejectId = `del_e2e_ace_reject_${ts}`;
  const eicherOtherId = `del_e2e_eicher_other_${ts}`;
  const secondAceDriverUserId = `usr_drv_ace2_${ts}`;
  let secondAceToken = '';

  mutatePlatformDb(db => {
    const baseDelivery = db.deliveries[0];
    const nowIso = new Date().toISOString();

    // Ensure Imran has no leftover active delivery from earlier subtests before claiming a new ride
    db.deliveries.forEach(d => {
      if (
        d.driverId === 'usr_drv_imran' &&
        !['DELIVERED', 'CANCELLED', 'DRAFT', 'AWAITING_PAYMENT'].includes(d.status)
      ) {
        d.status = 'DELIVERED';
      }
    });

    db.deliveries.unshift(
      {
        ...structuredClone(baseDelivery),
        id: aceAcceptId,
        trackingNumber: `PRTX-ACE1-${ts.toString().slice(-4)}`,
        vehicleType: 'TATA_ACE_MINI_TRUCK',
        vehicleName: 'Tata Ace Gold CNG',
        status: 'SEARCHING_FOR_DRIVER',
        driverId: undefined,
        driverName: undefined,
        driverPhone: undefined,
        driverVehicleId: undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        ...structuredClone(baseDelivery),
        id: aceRejectId,
        trackingNumber: `PRTX-ACE2-${ts.toString().slice(-4)}`,
        vehicleType: 'TATA_ACE_MINI_TRUCK',
        vehicleName: 'Tata Ace Gold CNG',
        status: 'SEARCHING_FOR_DRIVER',
        driverId: undefined,
        driverName: undefined,
        driverPhone: undefined,
        driverVehicleId: undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        ...structuredClone(baseDelivery),
        id: eicherOtherId,
        trackingNumber: `PRTX-EIC1-${ts.toString().slice(-4)}`,
        vehicleType: 'EICHER_14FT',
        vehicleName: 'Eicher 14ft Truck',
        status: 'SEARCHING_FOR_DRIVER',
        driverId: undefined,
        driverName: undefined,
        driverPhone: undefined,
        driverVehicleId: undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      }
    );

    const existingSampleUser = db.users.find(u => u.id === 'usr_drv_imran')!;
    db.users.push({
      ...structuredClone(existingSampleUser),
      id: secondAceDriverUserId,
      fullName: 'Rajesh Tata Ace Pilot',
      email: `rajesh.ace.${ts}@portex.test`,
      phone: `+91 98111 ${ts.toString().slice(-5)}`,
    });
    const imranDrv = db.drivers.find(d => d.userId === 'usr_drv_imran')!;
    db.drivers.push({
      ...structuredClone(imranDrv),
      id: `drv_ace2_${ts}`,
      userId: secondAceDriverUserId,
      fullName: 'Rajesh Tata Ace Pilot',
      isOnline: true,
      isOnDuty: true,
      kycStatus: 'APPROVED',
      vehicleType: 'TATA_ACE_MINI_TRUCK',
      vehicles: imranDrv.vehicles?.map(v => ({
        ...structuredClone(v),
        id: `veh_ace2_${ts}`,
        vehicleType: 'TATA_ACE_MINI_TRUCK',
        kycStatus: 'APPROVED',
      })),
    });
  });

  const secondUser = readPlatformDb().users.find(u => u.id === secondAceDriverUserId)!;
  secondAceToken = createSessionForUser(secondUser).signedToken;

  // 2. Driver switches Online
  const onlineRes = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: drvHeaders,
      body: JSON.stringify({ action: 'toggleDuty', isOnline: true, isOnDuty: true }),
    })
  );
  assert.equal(onlineRes.status, 200);
  const onlineData = await onlineRes.json();
  assert.equal(onlineData.driver.isOnline, true);
  assert.equal(onlineData.driver.isOnDuty, true);

  // 3 & 4. Radar fetches eligible requests & My Vehicle Only vs All Fleet separates strictly
  const radar1 = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: drvHeaders }))).json();
  assert.equal(radar1.success, true);
  const myIds1 = radar1.openRadarJobs.map((j: any) => j.id);
  const allIds1 = radar1.allFleetRadarJobs.map((j: any) => j.id);
  assert.ok(myIds1.includes(aceAcceptId));
  assert.ok(myIds1.includes(aceRejectId));
  assert.equal(myIds1.includes(eicherOtherId), false, 'Eicher 14ft must NOT appear in Tata Ace My Vehicle Only filter');
  assert.ok(allIds1.includes(eicherOtherId), 'Eicher 14ft should appear in All Fleet filter');

  // 5. Driver accepts aceAcceptId
  const acceptRes = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: drvHeaders,
      body: JSON.stringify({ action: 'respond', deliveryId: aceAcceptId, decision: 'ACCEPT' }),
    })
  );
  assert.equal(acceptRes.status, 200);
  const acceptBody = await acceptRes.json();
  assert.equal(acceptBody.delivery.driverId, 'usr_drv_imran');
  assert.equal(acceptBody.delivery.status, 'DRIVER_ASSIGNED');

  // 6. Admin Console reflects driver assignment immediately
  const adminLogin = await (
    await loginPost(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'password',
          identifier: 'admin@portexlogistics.in',
          password: 'admin123',
          twoFactorCode: '918273',
        }),
      })
    )
  ).json();
  const adminOverview = await (
    await adminOverviewGet(
      new Request('http://localhost/api/admin/overview', {
        headers: { Authorization: `Bearer ${adminLogin.sessionToken}` },
      })
    )
  ).json();
  const adminAssigned = adminOverview.deliveries.find((d: any) => d.id === aceAcceptId);
  assert.ok(adminAssigned);
  assert.equal(adminAssigned.driverId, 'usr_drv_imran');
  assert.equal(adminAssigned.status, 'DRIVER_ASSIGNED');

  // 7. Driver rejects aceRejectId (broadcast job with no pre-created offer row)
  const rejectRes = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: drvHeaders,
      body: JSON.stringify({ action: 'respond', deliveryId: aceRejectId, decision: 'REJECT' }),
    })
  );
  assert.equal(rejectRes.status, 200);

  // Neither accepted nor rejected job reappears for Imran on radar refresh
  const radarAfterReject = await (
    await dispatchGet(new Request('http://localhost/api/dispatch', { headers: drvHeaders }))
  ).json();
  const myIdsAfter = radarAfterReject.openRadarJobs.map((j: any) => j.id);
  assert.equal(myIdsAfter.includes(aceAcceptId), false);
  assert.equal(myIdsAfter.includes(aceRejectId), false, 'Rejected booking must stay hidden from rejecting driver');

  // 8. Second eligible driver still receives aceRejectId!
  const radarSecondDriver = await (
    await dispatchGet(
      new Request('http://localhost/api/dispatch', {
        headers: { Authorization: `Bearer ${secondAceToken}` },
      })
    )
  ).json();
  assert.ok(
    radarSecondDriver.openRadarJobs.some((j: any) => j.id === aceRejectId),
    'Rejected booking stays available for other eligible online drivers'
  );

  // 9 & 10. Driver switches Offline -> receives ZERO offers & cannot accept while offline
  const offlineRes = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: drvHeaders,
      body: JSON.stringify({ action: 'toggleDuty', isOnline: false, isOnDuty: false }),
    })
  );
  assert.equal(offlineRes.status, 200);
  const offlineData = await offlineRes.json();
  assert.equal(offlineData.driver.isOnline, false);
  assert.equal(offlineData.driver.isOnDuty, false);

  const offlineRadar = await (
    await dispatchGet(new Request('http://localhost/api/dispatch', { headers: drvHeaders }))
  ).json();
  assert.equal(offlineRadar.openRadarJobs.length, 0);
  assert.equal(offlineRadar.allFleetRadarJobs.length, 0);
  assert.equal(offlineRadar.pendingOffers.length, 0);
});

test('Smart Negotiation System: 5 free + ₹50 one-time unlock, anti-spam, 24h expiry + extend, price lock, COD checkout', async () => {
  const { GET: chatGet, POST: chatPost } = await import('@/app/api/chat/route');
  const { POST: ordersPost } = await import('@/app/api/orders/route');

  const nowIso = new Date().toISOString();
  const ts = Date.now();
  const listingId = `lst_neg_${ts}`;

  const db0 = readPlatformDb();
  const buyer = db0.users.find(u => u.id === 'usr_buyer_99')!;
  const seller = db0.users.find(u => u.id === 'usr_seller_02')!;
  const { signedToken: buyerToken } = createSessionForUser(buyer);
  const { signedToken: sellerToken } = createSessionForUser(seller);

  const buyerHeaders = { 'Content-Type': 'application/json', cookie: `portex_session=${buyerToken}` };
  const sellerHeaders = { 'Content-Type': 'application/json', cookie: `portex_session=${sellerToken}` };

  mutatePlatformDb(db => {
    const b = db.users.find(u => u.id === buyer.id)!;
    b.walletBalance = 200;
    db.listings.unshift({
      id: listingId,
      sellerId: seller.id,
      sellerName: seller.fullName,
      sellerAvatar: seller.avatarUrl,
      sellerPhone: seller.phone,
      sellerIsVerified: true,
      sellerRating: 4.9,
      title: `Negotiation Test Camera ${ts}`,
      description: 'Clean mirrorless camera for negotiation E2E test',
      category: 'electronics',
      condition: 'LIKE_NEW',
      price: 10000,
      originalPrice: 14000,
      images: ['https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=600&q=80'],
      weightKg: 2,
      dimensions: '20 x 15 x 12 cm',
      recommendedVehicle: 'TWO_WHEELER',
      location: {
        address: 'Hazratganj, Lucknow',
        city: 'Lucknow',
        state: 'UP',
        pincode: '226001',
        lat: 26.8467,
        lng: 80.9462,
      },
      status: 'ACTIVE',
      verificationStatus: 'APPROVED',
      eligibleForDelivery: true,
      isFeatured: false,
      likes: 0,
      views: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  });

  // 1. Open conversation
  const openRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({
        action: 'createOrGet',
        contactId: seller.id,
        contactName: seller.fullName,
        contactRole: 'SELLER',
        listingId,
        listingTitle: `Negotiation Test Camera ${ts}`,
        listingPrice: 10000,
      }),
    })
  );
  assert.equal(openRes.status, 201);
  const openData = await openRes.json();
  const convId = openData.conversation.id as string;
  assert.equal(openData.negotiation.left, 5);
  assert.equal(openData.negotiation.unlockFee, 50);
  assert.ok(openData.conversation.partnerStatus);
  assert.equal(openData.conversation.listingSummary.id, listingId);

  // 2. First message + duplicate anti-spam check
  const m1 = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Is it available?', messageCategory: 'QUESTION' }),
    })
  );
  assert.equal(m1.status, 201);

  const dupMsg = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Is it available?', messageCategory: 'QUESTION' }),
    })
  );
  assert.equal(dupMsg.status, 409);
  assert.equal((await dupMsg.json()).code, 'DUPLICATE_MESSAGE');

  // 3. Invalid offer (>150% of ask) & valid offer & duplicate pending offer
  const overOffer = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Offer ₹20,000', offerAmount: 20000 }),
    })
  );
  assert.equal(overOffer.status, 400);

  const o1Res = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Offer ₹8,000', offerAmount: 8000 }),
    })
  );
  assert.equal(o1Res.status, 201);
  const o1MsgId = (await o1Res.json()).message.id as string;

  const dupOffer = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Offer ₹8,000 again', offerAmount: 8000 }),
    })
  );
  assert.equal(dupOffer.status, 409);
  assert.equal((await dupOffer.json()).code, 'DUPLICATE_OFFER');

  // 4. Send 3 more unique free messages (total 5 sent -> hits free allowance)
  for (const q of ['Product condition?', 'Warranty available?', 'Original bill available?']) {
    const r = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: buyerHeaders,
        body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: q, messageCategory: 'QUESTION' }),
      })
    );
    assert.equal(r.status, 201);
  }

  // Backdate message timestamps slightly so we test paywall without tripping 15s burst rate limit
  mutatePlatformDb(db => {
    const oldIso = new Date(Date.now() - 30_000).toISOString();
    (db.messages[convId] || []).forEach(m => {
      m.createdAt = oldIso;
    });
  });

  // 5. 6th message requires one-time ₹50 unlock (402 UNLOCK_REQUIRED)
  const blocked = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Accessories included?', messageCategory: 'QUESTION' }),
    })
  );
  assert.equal(blocked.status, 402);
  assert.equal((await blocked.json()).code, 'UNLOCK_REQUIRED');

  // 6. Unlock once -> deducts ₹50 once (200 -> 150)
  const unlockRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'unlockNegotiation', conversationId: convId }),
    })
  );
  assert.equal(unlockRes.status, 200);
  const unlockData = await unlockRes.json();
  assert.equal(unlockData.walletBalance, 150);
  assert.equal(unlockData.negotiation.unlocked, true);

  // Calling unlock again is idempotent (still 150)
  const unlockAgain = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'unlockNegotiation', conversationId: convId }),
    })
  );
  assert.equal((await unlockAgain.json()).walletBalance, 150);

  // Subsequent messages succeed with NO further charge
  const postUnlock = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Accessories included?', messageCategory: 'QUESTION' }),
    })
  );
  assert.equal(postUnlock.status, 201);
  assert.equal((await postUnlock.json()).walletBalance, 150);

  // 7. Auto-expire stale offer after 24h & seller extendOffer (+24h)
  mutatePlatformDb(db => {
    const target = (db.messages[convId] || []).find(m => m.id === o1MsgId)!;
    target.offerExpiresAt = new Date(Date.now() - 3600_000).toISOString();
  });

  const afterExpire = await (await chatGet(new Request('http://localhost/api/chat', { headers: buyerHeaders }))).json();
  const expiredConv = afterExpire.conversations.find((c: any) => c.id === convId);
  const expiredOffer = expiredConv.offerHistory.find((o: any) => o.id === o1MsgId);
  assert.equal(expiredOffer.offerStatus, 'EXPIRED');

  // Seller extends expired offer by +24h
  const extendRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'extendOffer', conversationId: convId, messageId: o1MsgId }),
    })
  );
  assert.equal(extendRes.status, 200);
  const extendData = await extendRes.json();
  assert.equal(extendData.offerHistory.find((o: any) => o.id === o1MsgId).offerStatus, 'PENDING');

  // 8. Submit second offer so we verify accepting locks price & declines other pending offers
  const o2Res = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Offer ₹8,500', offerAmount: 8500 }),
    })
  );
  assert.equal(o2Res.status, 201);
  const o2MsgId = (await o2Res.json()).message.id as string;

  const acceptRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'respondOffer', conversationId: convId, messageId: o2MsgId, status: 'ACCEPTED' }),
    })
  );
  assert.equal(acceptRes.status, 200);
  const acceptData = await acceptRes.json();
  assert.equal(acceptData.agreedPrice, 8500);
  assert.equal(acceptData.offerHistory.find((o: any) => o.id === o1MsgId).offerStatus, 'DECLINED');

  // New offers blocked after price is locked
  const lockedOffer = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Offer ₹7,500', offerAmount: 7500 }),
    })
  );
  assert.equal(lockedOffer.status, 409);
  assert.equal((await lockedOffer.json()).code, 'PRICE_LOCKED');

  // 9. COD checkout honors accepted negotiated price (₹8,500, NOT ₹10,000)
  const ordRes = await ordersPost(
    new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({
        listingId,
        fulfillmentMode: 'SELF_PICKUP',
        paymentMethod: 'CASH_ON_DELIVERY',
        offerPrice: 9999, // Even if tampered, server honors accepted offer ₹8,500
      }),
    })
  );
  assert.equal(ordRes.status, 201);
  const ordData = await ordRes.json();
  assert.equal(ordData.order.productPrice, 8500);
  assert.equal(ordData.order.paymentMethod, 'CASH_ON_DELIVERY');

  // 10. Rate limiting: burst of 6 messages inside 15s window triggers 429 RATE_LIMITED
  mutatePlatformDb(db => {
    const oldIso = new Date(Date.now() - 30_000).toISOString();
    (db.messages[convId] || []).forEach(m => {
      m.createdAt = oldIso;
    });
  });
  for (let i = 1; i <= 6; i++) {
    const burst = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: sellerHeaders,
        body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: `Seller update #${i}` }),
      })
    );
    if (i <= 5) assert.ok(burst.status === 201 || burst.status === 402);
  }
  // Ensure seller is unlocked for clean rate-limit check
  mutatePlatformDb(db => {
    const c = db.conversations.find(x => x.id === convId)!;
    if (!c.unlockedByIds?.includes(seller.id)) {
      c.unlockedByIds = [...(c.unlockedByIds || []), seller.id];
    }
  });
  const rlStart = new Date().toISOString();
  mutatePlatformDb(db => {
    const msgs = db.messages[convId] || [];
    for (let i = 1; i <= 6; i++) {
      msgs.push({
        id: `msg_rl_${ts}_${i}`,
        conversationId: convId,
        senderId: seller.id,
        senderName: seller.fullName,
        content: `Burst ${i}`,
        isRead: false,
        createdAt: rlStart,
      });
    }
  });
  const limited = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Burst 7' }),
    })
  );
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, 'RATE_LIMITED');
});

test('Seller Negotiation Workflow: blocks self-initiation, syncs buyer thread to seller inbox, supports counter/accept/reject, preserves 5 free + ₹50 unlock per side', async () => {
  const { GET: chatGet, POST: chatPost } = await import('@/app/api/chat/route');
  const nowIso = new Date().toISOString();
  const ts = Date.now();
  const listingId = `lst_selneg_${ts}`;

  const db0 = readPlatformDb();
  const buyer = db0.users.find(u => u.id === 'usr_buyer_99')!;
  const seller = db0.users.find(u => u.id === 'usr_seller_02')!;
  const { signedToken: buyerToken } = createSessionForUser(buyer);
  const { signedToken: sellerToken } = createSessionForUser(seller);
  const buyerHeaders = { 'Content-Type': 'application/json', cookie: `portex_session=${buyerToken}` };
  const sellerHeaders = { 'Content-Type': 'application/json', cookie: `portex_session=${sellerToken}` };

  mutatePlatformDb(db => {
    const s = db.users.find(u => u.id === seller.id)!;
    s.walletBalance = 120;
    db.listings.unshift({
      id: listingId,
      sellerId: seller.id,
      sellerName: seller.fullName,
      sellerAvatar: seller.avatarUrl,
      sellerPhone: seller.phone,
      sellerIsVerified: true,
      sellerRating: 4.9,
      title: `Seller Workflow Test Watch ${ts}`,
      description: 'Test listing for seller negotiation workflow',
      category: 'fashion',
      condition: 'LIKE_NEW',
      price: 5000,
      images: ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80'],
      weightKg: 1,
      dimensions: '15 x 15 x 10 cm',
      recommendedVehicle: 'TWO_WHEELER',
      location: {
        address: 'Gomti Nagar, Lucknow',
        city: 'Lucknow',
        state: 'UP',
        pincode: '226010',
        lat: 26.8467,
        lng: 80.9462,
      },
      status: 'ACTIVE',
      verificationStatus: 'APPROVED',
      eligibleForDelivery: true,
      isFeatured: false,
      likes: 0,
      views: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  });

  // 1. Seller MUST NOT initiate negotiation on their own listing
  const selfAttempt = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({
        action: 'createOrGet',
        contactId: seller.id,
        listingId,
        listingTitle: `Seller Workflow Test Watch ${ts}`,
        listingPrice: 5000,
      }),
    })
  );
  assert.equal(selfAttempt.status, 403);
  assert.equal((await selfAttempt.json()).code, 'SELLER_SELF_NEGOTIATION');
  assert.equal(
    readPlatformDb().conversations.some(c => c.listingId === listingId),
    false,
    'No conversation should be created when seller tries to self-initiate'
  );

  // 2. Buyer initiates negotiation -> appears immediately in seller inbox (canonical sellerId enforced)
  const buyerOpen = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({
        action: 'createOrGet',
        contactId: 'spoofed_other_user',
        listingId,
        listingTitle: `Seller Workflow Test Watch ${ts}`,
        listingPrice: 5000,
      }),
    })
  );
  assert.equal(buyerOpen.status, 201);
  const convId = (await buyerOpen.json()).conversation.id as string;

  const sellerInbox1 = await (await chatGet(new Request('http://localhost/api/chat', { headers: sellerHeaders }))).json();
  const foundConv = sellerInbox1.conversations.find((c: any) => c.id === convId);
  assert.ok(foundConv, 'Buyer-initiated negotiation must appear in seller inbox immediately');
  assert.equal(foundConv.participant2Id, seller.id, 'Canonical listing sellerId must be enforced');
  assert.equal(sellerInbox1.negotiations[convId].left, 5, 'Seller gets independent 5 free messages');

  // 3. Buyer sends offer -> seller sees it, replies with custom msg, sends counteroffer, rejects buyer offer
  const buyerOfferRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Offer ₹3,800', offerAmount: 3800 }),
    })
  );
  assert.equal(buyerOfferRes.status, 201);
  const buyerOfferId = (await buyerOfferRes.json()).message.id as string;

  const sellerReply = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'Original box and bill are included.' }),
    })
  );
  assert.equal(sellerReply.status, 201);

  const sellerReject = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'respondOffer', conversationId: convId, messageId: buyerOfferId, status: 'DECLINED' }),
    })
  );
  assert.equal(sellerReject.status, 200);

  const sellerCounter = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({
        action: 'sendMessage',
        conversationId: convId,
        content: 'Counteroffer ₹4,400',
        offerAmount: 4400,
        isCounterOffer: true,
      }),
    })
  );
  assert.equal(sellerCounter.status, 201);

  // Sync check: buyer immediately sees seller reply, declined offer, and counteroffer
  const buyerSync = await (await chatGet(new Request('http://localhost/api/chat', { headers: buyerHeaders }))).json();
  const syncedMsgs = buyerSync.messages[convId] as any[];
  assert.ok(syncedMsgs.some(m => m.content === 'Original box and bill are included.'));
  assert.equal(syncedMsgs.find(m => m.id === buyerOfferId).offerStatus, 'DECLINED');
  assert.ok(syncedMsgs.some(m => m.offerAmount === 4400 && m.messageCategory === 'COUNTER'));

  // 4. Seller sends 3 more custom messages (total 5 sent) -> 6th hits ₹50 one-time unlock
  for (const txt of ['Pickup available today.', 'No scratches on dial.', 'Firm around ₹4,400.']) {
    const r = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: sellerHeaders,
        body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: txt }),
      })
    );
    assert.equal(r.status, 201);
  }
  mutatePlatformDb(db => {
    const oldIso = new Date(Date.now() - 30_000).toISOString();
    (db.messages[convId] || []).forEach(m => {
      m.createdAt = oldIso;
    });
  });

  const sellerPaywall = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'One more note.' }),
    })
  );
  assert.equal(sellerPaywall.status, 402);
  assert.equal((await sellerPaywall.json()).code, 'UNLOCK_REQUIRED');

  const sellerUnlock = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'unlockNegotiation', conversationId: convId }),
    })
  );
  assert.equal(sellerUnlock.status, 200);
  assert.equal((await sellerUnlock.json()).walletBalance, 70);

  const sellerAfterUnlock = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content: 'One more note.' }),
    })
  );
  assert.equal(sellerAfterUnlock.status, 201);
  assert.equal((await sellerAfterUnlock.json()).walletBalance, 70);
});

test('Product-aware Auto-Reply: distinct grounded answers for all 6 categories, zero hallucinated warranty/bill, no fake auto-reply on seller messages', async () => {
  const { POST: chatPost } = await import('@/app/api/chat/route');
  const nowIso = new Date().toISOString();
  const ts = Date.now();
  const plainListingId = `lst_plain_${ts}`;
  const detailedListingId = `lst_detail_${ts}`;

  const db0 = readPlatformDb();
  const buyer = db0.users.find(u => u.id === 'usr_buyer_99')!;
  const seller = db0.users.find(u => u.id === 'usr_seller_02')!;
  const { signedToken: buyerToken } = createSessionForUser(buyer);
  const { signedToken: sellerToken } = createSessionForUser(seller);
  const buyerHeaders = { 'Content-Type': 'application/json', cookie: `portex_session=${buyerToken}` };
  const sellerHeaders = { 'Content-Type': 'application/json', cookie: `portex_session=${sellerToken}` };

  mutatePlatformDb(db => {
    db.users.find(u => u.id === buyer.id)!.walletBalance = 200;
    db.listings.unshift(
      {
        id: plainListingId,
        sellerId: seller.id,
        sellerName: seller.fullName,
        sellerAvatar: seller.avatarUrl,
        sellerPhone: seller.phone,
        sellerIsVerified: true,
        sellerRating: 4.8,
        title: `Plain Vintage Watch ${ts}`,
        description: 'Classic analog dial watch used gently.',
        category: 'fashion',
        condition: 'GOOD',
        price: 3500,
        images: ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80'],
        weightKg: 0.5,
        dimensions: '10 x 10 x 8 cm',
        recommendedVehicle: 'TWO_WHEELER',
        location: {
          address: 'Hazratganj, Lucknow',
          city: 'Lucknow',
          state: 'UP',
          pincode: '226001',
          lat: 26.8467,
          lng: 80.9462,
        },
        status: 'ACTIVE',
        verificationStatus: 'APPROVED',
        eligibleForDelivery: true,
        isFeatured: false,
        likes: 0,
        views: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: detailedListingId,
        sellerId: seller.id,
        sellerName: seller.fullName,
        sellerAvatar: seller.avatarUrl,
        sellerPhone: seller.phone,
        sellerIsVerified: true,
        sellerRating: 4.9,
        title: `Laptop With Docs ${ts}`,
        description: 'Runs fast with zero lag. 6 months brand warranty remaining. Original GST bill is available.',
        category: 'electronics',
        condition: 'LIKE_NEW',
        price: 45000,
        images: ['https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=600&q=80'],
        weightKg: 2.1,
        dimensions: '35 x 25 x 5 cm',
        recommendedVehicle: 'TWO_WHEELER',
        location: {
          address: 'Aliganj, Lucknow',
          city: 'Lucknow',
          state: 'UP',
          pincode: '226024',
          lat: 26.8854,
          lng: 80.9452,
        },
        status: 'RESERVED',
        verificationStatus: 'APPROVED',
        eligibleForDelivery: false,
        isFeatured: false,
        likes: 0,
        views: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      }
    );
  });

  // Open conversation on plain listing (NO warranty, NO bill)
  const c1Res = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({
        action: 'createOrGet',
        contactId: seller.id,
        listingId: plainListingId,
        listingTitle: `Plain Vintage Watch ${ts}`,
        listingPrice: 3500,
      }),
    })
  );
  const c1 = (await c1Res.json()).conversation.id as string;

  // Unlock buyer early only AFTER testing first 5 free questions
  const ask = async (convId: string, content: string, questionKey?: string) => {
    const r = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: buyerHeaders,
        body: JSON.stringify({ action: 'sendMessage', conversationId: convId, content, questionKey }),
      })
    );
    assert.equal(r.status, 201);
    return (await r.json()).autoReply;
  };

  // 1. Availability (ACTIVE)
  const rAvail = await ask(c1, 'Is it available?', 'AVAILABILITY');
  assert.equal(rAvail.isAutoReply, true);
  assert.match(rAvail.content, /available/i);
  assert.match(rAvail.content, /Lucknow/i);

  // 2. Warranty (missing -> exact honest message, NOT availability!)
  const rWarrantyMissing = await ask(c1, 'Warranty available?');
  assert.equal(rWarrantyMissing.content, 'Warranty information has not been provided by the seller.');

  // 3. Original bill (missing -> never assume invoice exists!)
  const rBillMissing = await ask(c1, 'Original bill available?');
  assert.match(rBillMissing.content, /not been provided/i);
  assert.match(rBillMissing.content, /seller needs to confirm/i);
  assert.doesNotMatch(rBillMissing.content, /shared during handover/i);

  // 4. Product condition (uses actual listing condition: GOOD)
  const rCond = await ask(c1, 'Product condition?', 'CONDITION');
  assert.match(rCond.content, /Good/);
  assert.match(rCond.content, /Classic analog dial watch/);

  // 5. Inspection / pickup (uses actual address & delivery flag)
  const rInspect = await ask(c1, 'Inspection or pickup?', 'INSPECTION');
  assert.match(rInspect.content, /Hazratganj, Lucknow/);
  assert.match(rInspect.content, /2-Wheeler Express/);

  // Distinct responses check
  const uniqueTexts = new Set([
    rAvail.content,
    rWarrantyMissing.content,
    rBillMissing.content,
    rCond.content,
    rInspect.content,
  ]);
  assert.equal(uniqueTexts.size, 5, 'Every question must receive its own distinct contextual auto-reply');

  // Seller message MUST NOT generate a fake auto-reply pretending to be the buyer
  const sellerMsgRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: sellerHeaders,
      body: JSON.stringify({ action: 'sendMessage', conversationId: c1, content: 'I can meet at 6 PM near Hazratganj.' }),
    })
  );
  assert.equal(sellerMsgRes.status, 201);
  assert.equal((await sellerMsgRes.json()).autoReply, undefined, 'Seller replies must never trigger fake buyer auto-replies');

  // Open conversation on detailed listing (RESERVED, has warranty & GST bill, delivery disabled)
  const c2Res = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({
        action: 'createOrGet',
        contactId: seller.id,
        listingId: detailedListingId,
        listingTitle: `Laptop With Docs ${ts}`,
        listingPrice: 45000,
      }),
    })
  );
  const c2 = (await c2Res.json()).conversation.id as string;

  const rReserved = await ask(c2, 'Is it available?', 'AVAILABILITY');
  assert.match(rReserved.content, /reserved/i);

  const rWarrantyFound = await ask(c2, 'Warranty available?');
  assert.match(rWarrantyFound.content, /6 months brand warranty remaining/i);

  const rBillFound = await ask(c2, 'Original bill available?');
  assert.match(rBillFound.content, /Original GST bill is available/i);

  const rPrice = await ask(c2, 'Negotiate price', 'PRICE');
  assert.match(rPrice.content, /45,000/);
  assert.match(rPrice.content, /Make an offer/i);

  const rInspectNoDel = await ask(c2, 'Inspection or pickup?', 'INSPECTION');
  assert.match(rInspectNoDel.content, /Aliganj, Lucknow/);
  assert.match(rInspectNoDel.content, /needs to be confirmed/i);
});

test('Global payment method selection: strictly COD and Online Payment across orders and deliveries APIs', async () => {
  const { POST: ordersPost } = await import('@/app/api/orders/route');
  const { POST: deliveriesPost } = await import('@/app/api/deliveries/route');
  const { PORTEX_PAYMENT_OPTIONS, normalizePaymentMethod } = await import('@/lib/utils/payment');

  assert.equal(PORTEX_PAYMENT_OPTIONS.length, 2);
  assert.deepEqual(
    PORTEX_PAYMENT_OPTIONS.map(o => o.id),
    ['CASH_ON_DELIVERY', 'ONLINE_PAYMENT']
  );
  assert.equal(normalizePaymentMethod('RAZORPAY_UPI'), 'ONLINE_PAYMENT');
  assert.equal(normalizePaymentMethod('NETBANKING'), 'ONLINE_PAYMENT');
  assert.equal(normalizePaymentMethod('WALLET'), 'ONLINE_PAYMENT');
  assert.equal(normalizePaymentMethod('COD'), 'CASH_ON_DELIVERY');
  assert.equal(normalizePaymentMethod('INVALID_METHOD'), null);

  const db = readPlatformDb();
  const buyer = db.users.find(u => u.id === 'usr_buyer_99')!;
  const listing = db.listings.find(l => l.status === 'ACTIVE' && l.sellerId !== buyer.id)!;
  const { signedToken: buyerToken } = createSessionForUser(buyer);
  const headers = { 'Content-Type': 'application/json', cookie: `portex_session=${buyerToken}` };

  // Invalid payment method rejected on both APIs
  const badOrder = await ordersPost(
    new Request('http://localhost/api/orders', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        listingId: listing.id,
        fulfillmentMode: 'SELF_PICKUP',
        paymentMethod: 'CRYPTO_TOKEN',
      }),
    })
  );
  assert.equal(badOrder.status, 400);

  const badDelivery = await deliveriesPost(
    new Request('http://localhost/api/deliveries', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        pickup: { address: 'Hazratganj, Lucknow', lat: 26.8467, lng: 80.9462 },
        drop: { address: 'Aliganj, Lucknow', lat: 26.8854, lng: 80.9452 },
        paymentMethod: 'CRYPTO_TOKEN',
      }),
    })
  );
  assert.equal(badDelivery.status, 400);

  // Delivery with ONLINE_PAYMENT and CASH_ON_DELIVERY both succeed with canonical values
  const onlineDel = await deliveriesPost(
    new Request('http://localhost/api/deliveries', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        pickup: { address: 'Hazratganj, Lucknow', lat: 26.8467, lng: 80.9462 },
        drop: { address: 'Aliganj, Lucknow', lat: 26.8854, lng: 80.9452 },
        paymentMethod: 'ONLINE_PAYMENT',
        weightKg: 5,
      }),
    })
  );
  assert.equal(onlineDel.status, 201);
  assert.equal((await onlineDel.json()).booking.paymentMethod, 'ONLINE_PAYMENT');

  const codDel = await deliveriesPost(
    new Request('http://localhost/api/deliveries', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        pickup: { address: 'Hazratganj, Lucknow', lat: 26.8467, lng: 80.9462 },
        drop: { address: 'Aliganj, Lucknow', lat: 26.8854, lng: 80.9452 },
        paymentMethod: 'CASH_ON_DELIVERY',
        weightKg: 5,
      }),
    })
  );
  assert.equal(codDel.status, 201);
  assert.equal((await codDel.json()).booking.paymentMethod, 'CASH_ON_DELIVERY');

  // Legacy alias normalizes cleanly to canonical ONLINE_PAYMENT
  const legacyOrder = await ordersPost(
    new Request('http://localhost/api/orders', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        listingId: listing.id,
        fulfillmentMode: 'SELF_PICKUP',
        paymentMethod: 'RAZORPAY_UPI',
      }),
    })
  );
  assert.equal(legacyOrder.status, 201);
  assert.equal((await legacyOrder.json()).order.paymentMethod, 'ONLINE_PAYMENT');
});

test('Delivery, Driver & Admin E2E: strict isolation, cancel-with-reason, atomic dispatch, OTP completion, immutability & session persistence', async () => {
  const { GET: deliveriesGet, POST: deliveriesPost, PATCH: deliveriesPatch } = await import('@/app/api/deliveries/route');
  const { GET: deliveryByIdGet } = await import('@/app/api/deliveries/[id]/route');
  const { GET: dispatchGet, POST: dispatchPost } = await import('@/app/api/dispatch/route');
  const { GET: adminOverviewGet } = await import('@/app/api/admin/overview/route');
  const { PATCH: telemetryPatch } = await import('@/app/api/deliveries/[id]/telemetry/route');
  const { POST: otpPost } = await import('@/app/api/deliveries/[id]/otp/route');
  const { PATCH: withdrawPatch } = await import('@/app/api/driver/withdraw/route');
  const { getDeliveryStatusLabel } = await import('@/lib/utils/deliveryStatus');

  const nowIso = new Date().toISOString();
  const suffix = Date.now().toString(36);

  // Set up 2 distinct customers, 1 admin, 2 compatible TWO_WHEELER drivers, and 1 incompatible EICHER_14FT driver
  const ids = {
    custA: `usr_e2e_custa_${suffix}`,
    custB: `usr_e2e_custb_${suffix}`,
    drv1: `usr_e2e_drv1_${suffix}`,
    drv2: `usr_e2e_drv2_${suffix}`,
    drvTruck: `usr_e2e_drvt_${suffix}`,
  };

  mutatePlatformDb(db => {
    const mkUser = (id: string, name: string, role: 'BUYER' | 'DRIVER') => ({
      id,
      email: `${id}@portex.test`,
      phone: `+91 98${Math.floor(10000000 + Math.random() * 89999999)}`,
      fullName: name,
      passwordHash: db.users[0].passwordHash,
      avatarUrl: '',
      role,
      enabledRoles: [role],
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 500,
      loyaltyPoints: 0,
      referralCode: `REF_${id.slice(-6)}`,
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    });
    const mkDriver = (userId: string, name: string, vType: 'TWO_WHEELER' | 'EICHER_14FT', payloadKg: number, reg: string) => ({
      id: `drv_${userId}`,
      userId,
      fullName: name,
      phone: `+91 97${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `${userId}@portex.test`,
      avatarUrl: '',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.847,
      currentLng: 80.947,
      currentHeading: 0,
      currentSpeedKmph: 0,
      rating: 4.9,
      totalTrips: 5,
      kycStatus: 'APPROVED' as const,
      vehicleType: vType,
      vehicleModel: vType === 'TWO_WHEELER' ? 'Hero Cargo EV' : 'Eicher Pro 14ft',
      vehicleRegNumber: reg,
      maxPayloadKg: payloadKg,
      activeVehicleId: `veh_${userId}`,
      vehicles: [
        {
          id: `veh_${userId}`,
          driverId: userId,
          vehicleType: vType,
          vehicleModel: vType === 'TWO_WHEELER' ? 'Hero Cargo EV' : 'Eicher Pro 14ft',
          regNumber: reg,
          maxPayloadKg: payloadKg,
          maxLengthCm: vType === 'TWO_WHEELER' ? 60 : 420,
          maxWidthCm: vType === 'TWO_WHEELER' ? 50 : 200,
          maxHeightCm: vType === 'TWO_WHEELER' ? 50 : 200,
          dimensionsLabel: vType === 'TWO_WHEELER' ? '60x50x50 cm' : '14ft Container',
          vehiclePhotos: [],
          rcNumber: `RC_${reg}`,
          insuranceNumber: 'INS_OK',
          fitnessCertNo: 'FIT_OK',
          pollutionCertNo: 'PUC_OK',
          kycStatus: 'APPROVED' as const,
          isActive: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      aadhaarMasked: 'XXXX-XXXX-1234',
      panNumber: 'ABCDE1234F',
      drivingLicense: 'UP32-TEST-DL',
      rcNumber: `RC_${reg}`,
      insuranceNumber: 'INS_OK',
      fitnessCertNo: 'FIT_OK',
      pollutionCertNo: 'PUC_OK',
      bankAccountNo: '1234567890',
      bankIfsc: 'SBIN0001234',
      emergencyContact: '+91 90000 00001',
      preferredArea: 'Lucknow',
      totalEarnings: 0,
      incentivesEarned: 0,
      commissionPaid: 0,
      updatedAt: nowIso,
    });

    db.users.push(
      mkUser(ids.custA, 'Customer Alpha', 'BUYER'),
      mkUser(ids.custB, 'Customer Beta', 'BUYER'),
      mkUser(ids.drv1, 'Driver One Bike', 'DRIVER'),
      mkUser(ids.drv2, 'Driver Two Bike', 'DRIVER'),
      mkUser(ids.drvTruck, 'Driver Three Truck', 'DRIVER')
    );
    db.drivers.push(
      mkDriver(ids.drv1, 'Driver One Bike', 'TWO_WHEELER', 20, `UP32B1${suffix.slice(-3).toUpperCase()}`),
      mkDriver(ids.drv2, 'Driver Two Bike', 'TWO_WHEELER', 20, `UP32B2${suffix.slice(-3).toUpperCase()}`),
      mkDriver(ids.drvTruck, 'Driver Three Truck', 'EICHER_14FT', 3500, `UP32T1${suffix.slice(-3).toUpperCase()}`)
    );
  });

  const dbNow = readPlatformDb();
  const admin = dbNow.users.find(u => u.role === 'ADMIN')!;
  const custA = dbNow.users.find(u => u.id === ids.custA)!;
  const custB = dbNow.users.find(u => u.id === ids.custB)!;
  const drv1 = dbNow.users.find(u => u.id === ids.drv1)!;
  const drv2 = dbNow.users.find(u => u.id === ids.drv2)!;
  const drvTruck = dbNow.users.find(u => u.id === ids.drvTruck)!;

  const h = (user: typeof admin) => ({
    'Content-Type': 'application/json',
    cookie: `portex_session=${createSessionForUser(user).signedToken}`,
  });

  // 1. Unauthenticated requests MUST be rejected with 401
  const unauthList = await deliveriesGet(new Request('http://localhost/api/deliveries'));
  assert.equal(unauthList.status, 401, 'Unauthenticated GET /api/deliveries must return 401');

  // 2. Customer A creates a TWO_WHEELER COD delivery; Customer B creates a separate delivery
  const createARes = await deliveriesPost(
    new Request('http://localhost/api/deliveries', {
      method: 'POST',
      headers: h(custA),
      body: JSON.stringify({
        pickup: { address: 'Hazratganj, Lucknow', lat: 26.8467, lng: 80.9462 },
        drop: { address: 'Aliganj, Lucknow', lat: 26.8854, lng: 80.9452 },
        vehicleType: 'TWO_WHEELER',
        weightKg: 3,
        packageType: 'Alpha Urgent Parcel',
        paymentMethod: 'CASH_ON_DELIVERY',
      }),
    })
  );
  assert.equal(createARes.status, 201);
  const delA = (await createARes.json()).booking;
  const pickupOtpA = delA.pickupOtp;
  const deliveryOtpA = delA.deliveryOtp;
  assert.ok(pickupOtpA && deliveryOtpA && pickupOtpA !== deliveryOtpA);

  const createBRes = await deliveriesPost(
    new Request('http://localhost/api/deliveries', {
      method: 'POST',
      headers: h(custB),
      body: JSON.stringify({
        pickup: { address: 'Gomti Nagar, Lucknow', lat: 26.8505, lng: 81.0065 },
        drop: { address: 'Indira Nagar, Lucknow', lat: 26.882, lng: 80.992 },
        vehicleType: 'TWO_WHEELER',
        weightKg: 2,
        packageType: 'Beta Private Parcel',
        paymentMethod: 'CASH_ON_DELIVERY',
      }),
    })
  );
  assert.equal(createBRes.status, 201);
  const delB = (await createBRes.json()).booking;

  // Unauthenticated single-record GET must return 401
  const unauthSingle = await deliveryByIdGet(
    new Request(`http://localhost/api/deliveries/${delA.id}`),
    { params: Promise.resolve({ id: delA.id }) }
  );
  assert.equal(unauthSingle.status, 401);

  // 3. Strict customer isolation
  const listA = await (await deliveriesGet(new Request('http://localhost/api/deliveries', { headers: h(custA) }))).json();
  const listB = await (await deliveriesGet(new Request('http://localhost/api/deliveries', { headers: h(custB) }))).json();
  assert.equal(listA.deliveries.some((d: any) => d.id === delA.id), true);
  assert.equal(listA.deliveries.some((d: any) => d.id === delB.id), false, 'Customer A must never see Customer B order');
  assert.equal(listB.deliveries.some((d: any) => d.id === delB.id), true);
  assert.equal(listB.deliveries.some((d: any) => d.id === delA.id), false, 'Customer B must never see Customer A order');

  const crossRead = await deliveryByIdGet(
    new Request(`http://localhost/api/deliveries/${delB.id}`, { headers: h(custA) }),
    { params: Promise.resolve({ id: delB.id }) }
  );
  assert.equal(crossRead.status, 403, 'Customer A reading Customer B delivery must get 403');

  // 4. Admin console sees BOTH new deliveries; compatible bike drivers see delA; incompatible truck driver does NOT
  const adminOv = await (await adminOverviewGet(new Request('http://localhost/api/admin/overview', { headers: h(admin) }))).json();
  assert.equal(adminOv.deliveries.some((d: any) => d.id === delA.id), true);
  assert.equal(adminOv.deliveries.some((d: any) => d.id === delB.id), true);

  const drv1Radar = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(drv1) }))).json();
  assert.equal(drv1Radar.openRadarJobs.some((d: any) => d.id === delA.id), true);
  // Drivers must NEVER see OTP codes in radar responses
  const delAOnRadar = drv1Radar.openRadarJobs.find((d: any) => d.id === delA.id);
  assert.equal(delAOnRadar.pickupOtp, undefined);
  assert.equal(delAOnRadar.deliveryOtp, undefined);

  const truckRadar = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(drvTruck) }))).json();
  assert.equal(truckRadar.openRadarJobs.some((d: any) => d.id === delA.id), false, 'Incompatible truck driver must not receive 2W job');

  // 5. Driver 1 accepts delA -> removed from Driver 2's radar & Driver 2 gets 409 on claim attempt
  const accept1 = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(drv1),
      body: JSON.stringify({ action: 'respond', deliveryId: delA.id, decision: 'ACCEPT' }),
    })
  );
  assert.equal(accept1.status, 200);

  const drv2AfterClaim = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(drv2) }))).json();
  assert.equal(drv2AfterClaim.openRadarJobs.some((d: any) => d.id === delA.id), false, 'Claimed job must vanish from Driver 2 radar');
  assert.equal(drv2AfterClaim.fleetDeliveries.some((d: any) => d.id === delA.id), false, 'Driver 2 fleetDeliveries must not expose Driver 1 private trip');

  const accept2 = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(drv2),
      body: JSON.stringify({ action: 'respond', deliveryId: delA.id, decision: 'ACCEPT' }),
    })
  );
  assert.equal(accept2.status, 409);

  // 6. Driver 1 cancels with empty reason -> 400 on both endpoints
  const cancelEmpty1 = await deliveriesPatch(
    new Request('http://localhost/api/deliveries', {
      method: 'PATCH',
      headers: h(drv1),
      body: JSON.stringify({ id: delA.id, action: 'cancel', reason: '   ' }),
    })
  );
  assert.equal(cancelEmpty1.status, 400);

  const cancelEmpty2 = await withdrawPatch(
    new Request('http://localhost/api/driver/withdraw', {
      method: 'PATCH',
      headers: h(drv1),
      body: JSON.stringify({ action: 'cancelTrip', deliveryId: delA.id, reason: '' }),
    })
  );
  assert.equal(cancelEmpty2.status, 400);

  // Driver 1 cancels with valid reason -> released, returned to SEARCHING_FOR_DRIVER, Driver 1 excluded, Driver 2 sees it
  const cancelValid = await deliveriesPatch(
    new Request('http://localhost/api/deliveries', {
      method: 'PATCH',
      headers: h(drv1),
      body: JSON.stringify({ id: delA.id, action: 'cancel', reason: 'Flat tire near Hazratganj' }),
    })
  );
  assert.equal(cancelValid.status, 200);
  const cancelledJson = await cancelValid.json();
  assert.equal(cancelledJson.delivery.status, 'SEARCHING_FOR_DRIVER');
  assert.equal(cancelledJson.delivery.driverId, undefined);
  assert.equal(cancelledJson.delivery.cancellationReason, 'Flat tire near Hazratganj');

  const drv1AfterCancel = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(drv1) }))).json();
  assert.equal(drv1AfterCancel.openRadarJobs.some((d: any) => d.id === delA.id), false, 'Cancelling driver should not be re-offered same trip');

  const drv2AfterCancel = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(drv2) }))).json();
  assert.equal(drv2AfterCancel.openRadarJobs.some((d: any) => d.id === delA.id), true, 'Released trip must return to Driver 2 radar');

  // 7. Driver 2 accepts and completes full OTP lifecycle
  const drv2Claim = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(drv2),
      body: JSON.stringify({ action: 'respond', deliveryId: delA.id, decision: 'ACCEPT' }),
    })
  );
  assert.equal(drv2Claim.status, 200);

  const pickupVerify = await otpPost(
    new Request(`http://localhost/api/deliveries/${delA.id}/otp`, {
      method: 'POST',
      headers: h(drv2),
      body: JSON.stringify({ otpType: 'PICKUP', otp: pickupOtpA }),
    }),
    { params: Promise.resolve({ id: delA.id }) }
  );
  assert.equal(pickupVerify.status, 200);

  // Driver 2 cannot cancel after pickup OTP verification
  const cancelAfterPickup = await deliveriesPatch(
    new Request('http://localhost/api/deliveries', {
      method: 'PATCH',
      headers: h(drv2),
      body: JSON.stringify({ id: delA.id, action: 'cancel', reason: 'Too late' }),
    })
  );
  assert.equal(cancelAfterPickup.status, 400);

  const inTransitRes = await telemetryPatch(
    new Request(`http://localhost/api/deliveries/${delA.id}/telemetry`, {
      method: 'PATCH',
      headers: h(drv2),
      body: JSON.stringify({ stage: 'IN_TRANSIT', note: 'Heading to Aliganj' }),
    }),
    { params: Promise.resolve({ id: delA.id }) }
  );
  assert.equal(inTransitRes.status, 200);

  const dropVerify = await otpPost(
    new Request(`http://localhost/api/deliveries/${delA.id}/otp`, {
      method: 'POST',
      headers: h(drv2),
      body: JSON.stringify({ otpType: 'DELIVERY', otp: deliveryOtpA, receiverName: 'Alpha Receiver' }),
    }),
    { params: Promise.resolve({ id: delA.id }) }
  );
  assert.equal(dropVerify.status, 200);
  const completedData = await dropVerify.json();
  assert.equal(completedData.delivery.status, 'DELIVERED');
  assert.equal(getDeliveryStatusLabel(completedData.delivery.status), 'Completed');

  // 8. Terminal-state immutability: completed delivery cannot be cancelled or reverted even by Admin
  const cancelCompleted = await deliveriesPatch(
    new Request('http://localhost/api/deliveries', {
      method: 'PATCH',
      headers: h(admin),
      body: JSON.stringify({ id: delA.id, action: 'cancel', reason: 'Oops' }),
    })
  );
  assert.equal(cancelCompleted.status, 409);

  const revertCompleted = await deliveriesPatch(
    new Request('http://localhost/api/deliveries', {
      method: 'PATCH',
      headers: h(admin),
      body: JSON.stringify({ id: delA.id, status: 'IN_TRANSIT' }),
    })
  );
  assert.equal(revertCompleted.status, 409);

  const claimCompleted = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(drv1),
      body: JSON.stringify({ action: 'respond', deliveryId: delA.id, decision: 'ACCEPT' }),
    })
  );
  assert.equal(claimCompleted.status, 409);

  // Customer B cancels delB -> Admin cannot revert CANCELLED back to active
  const custBCancel = await deliveriesPatch(
    new Request('http://localhost/api/deliveries', {
      method: 'PATCH',
      headers: h(custB),
      body: JSON.stringify({ id: delB.id, action: 'cancel', reason: 'Changed mind' }),
    })
  );
  assert.equal(custBCancel.status, 200);

  const revertCancelled = await deliveriesPatch(
    new Request('http://localhost/api/deliveries', {
      method: 'PATCH',
      headers: h(admin),
      body: JSON.stringify({ id: delB.id, status: 'DRIVER_ASSIGNED' }),
    })
  );
  assert.equal(revertCancelled.status, 409);

  // 9. Persistence across logout + re-login
  revokeUserSessions(custA.id, true);
  const custAReLogin = readPlatformDb().users.find(u => u.id === ids.custA)!;
  const freshCustAGet = await deliveryByIdGet(
    new Request(`http://localhost/api/deliveries/${delA.id}`, { headers: h(custAReLogin) }),
    { params: Promise.resolve({ id: delA.id }) }
  );
  assert.equal(freshCustAGet.status, 200);
  const persistedDelA = (await freshCustAGet.json()).delivery;
  assert.equal(persistedDelA.status, 'DELIVERED');
  assert.equal(persistedDelA.cancellationReason, 'Flat tire near Hazratganj');
  assert.equal(persistedDelA.proofOfDelivery?.receiverName, 'Alpha Receiver');
});

test('Ola Maps client retries with fresh token on 401 and avoids dead Vercel origin', async () => {
  const { olaFetch, getOlaAppOrigin } = await import('@/lib/server/olaMapsClient');
  const origin = getOlaAppOrigin();
  assert.equal(origin.includes('vercel.app'), false, 'Origin must not point to dead vercel deployment');

  const prevClientId = process.env.OLA_MAPS_CLIENT_ID;
  const prevClientSecret = process.env.OLA_MAPS_CLIENT_SECRET;
  const prevApiKey = process.env.OLA_MAPS_API_KEY;
  const origFetch = globalThis.fetch;

  process.env.OLA_MAPS_CLIENT_ID = 'test-client-id';
  process.env.OLA_MAPS_CLIENT_SECRET = 'test-client-secret';
  process.env.OLA_MAPS_API_KEY = 'test-api-key';
  globalThis.__olaTokenCache = { token: 'stale-token', expiresAt: Date.now() + 300_000 };

  const seenAuthHeaders: string[] = [];
  let tokenMintCount = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('openid-connect/token')) {
      tokenMintCount += 1;
      return new Response(JSON.stringify({ access_token: 'fresh-token', expires_in: 300 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const authHdr = (init?.headers as Record<string, string> | undefined)?.['Authorization'] || '';
    seenAuthHeaders.push(authHdr);
    if (authHdr === 'Bearer stale-token') {
      return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
    }
    return new Response(JSON.stringify({ status: 'ok', routes: [] }), { status: 200 });
  }) as typeof fetch;

  try {
    const res = await olaFetch('/routing/v1/directions?origin=26.84,80.94&destination=26.88,80.95', { method: 'POST' });
    assert.equal(res.ok, true);
    assert.equal(tokenMintCount, 1, 'Should mint a fresh token after 401');
    assert.deepEqual(seenAuthHeaders, ['Bearer stale-token', 'Bearer fresh-token']);
  } finally {
    globalThis.fetch = origFetch;
    globalThis.__olaTokenCache = undefined;
    if (prevClientId === undefined) delete process.env.OLA_MAPS_CLIENT_ID;
    else process.env.OLA_MAPS_CLIENT_ID = prevClientId;
    if (prevClientSecret === undefined) delete process.env.OLA_MAPS_CLIENT_SECRET;
    else process.env.OLA_MAPS_CLIENT_SECRET = prevClientSecret;
    if (prevApiKey === undefined) delete process.env.OLA_MAPS_API_KEY;
    else process.env.OLA_MAPS_API_KEY = prevApiKey;
  }
});

test('Driver Accept Ride & Vehicle Compatibility: distinct vehicle drivers, switchVehicle, atomic accept, reject pool return & active-trip block', async () => {
  const { POST: deliveriesPost, PATCH: deliveriesPatch } = await import('@/app/api/deliveries/route');
  const { GET: dispatchGet, POST: dispatchPost } = await import('@/app/api/dispatch/route');

  const nowIso = new Date().toISOString();
  const suffix = Date.now().toString(36);
  const custId = `usr_acc_cust_${suffix}`;
  const bikeDriverId = `usr_acc_bike_${suffix}`;
  const aceDriverId = `usr_acc_ace_${suffix}`;
  const multiDriverId = `usr_acc_multi_${suffix}`;

  const mkVehicle = (
    id: string,
    driverId: string,
    vehicleType: 'TWO_WHEELER' | 'TATA_ACE_MINI_TRUCK',
    reg: string,
    maxPayloadKg: number,
    kycStatus: 'APPROVED' | 'PENDING_REVIEW',
    isActive: boolean
  ) => ({
    id,
    driverId,
    vehicleType,
    vehicleModel: vehicleType === 'TWO_WHEELER' ? 'Hero Cargo EV' : 'Tata Ace Gold',
    regNumber: reg,
    maxPayloadKg,
    maxLengthCm: vehicleType === 'TWO_WHEELER' ? 60 : 240,
    maxWidthCm: vehicleType === 'TWO_WHEELER' ? 50 : 150,
    maxHeightCm: vehicleType === 'TWO_WHEELER' ? 50 : 150,
    dimensionsLabel: vehicleType === 'TWO_WHEELER' ? '60x50x50 cm' : '7.2ft bed',
    vehiclePhotos: [],
    rcNumber: `RC_${reg}`,
    insuranceNumber: 'INS_OK',
    fitnessCertNo: 'FIT_OK',
    pollutionCertNo: 'PUC_OK',
    kycStatus,
    isActive,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  mutatePlatformDb(db => {
    const mkUser = (id: string, name: string, role: 'BUYER' | 'DRIVER') => ({
      id,
      email: `${id}@portex.test`,
      phone: `+91 96${Math.floor(10000000 + Math.random() * 89999999)}`,
      fullName: name,
      passwordHash: db.users[0].passwordHash,
      avatarUrl: '',
      role,
      enabledRoles: [role],
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 1000,
      loyaltyPoints: 0,
      referralCode: `RF_${id.slice(-5)}`,
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    });
    const mkDrv = (userId: string, name: string, vehicles: ReturnType<typeof mkVehicle>[]) => ({
      id: `drv_${userId}`,
      userId,
      fullName: name,
      phone: `+91 95${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `${userId}@portex.test`,
      avatarUrl: '',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.847,
      currentLng: 80.947,
      currentHeading: 0,
      currentSpeedKmph: 0,
      rating: 4.9,
      totalTrips: 3,
      kycStatus: 'APPROVED' as const,
      vehicleType: vehicles[0].vehicleType,
      vehicleModel: vehicles[0].vehicleModel,
      vehicleRegNumber: vehicles[0].regNumber,
      maxPayloadKg: vehicles[0].maxPayloadKg,
      activeVehicleId: vehicles[0].id,
      vehicles,
      aadhaarMasked: 'XXXX-XXXX-4321',
      panNumber: 'ABCDE5678G',
      drivingLicense: 'UP32-ACC-DL',
      rcNumber: vehicles[0].rcNumber,
      insuranceNumber: 'INS_OK',
      fitnessCertNo: 'FIT_OK',
      pollutionCertNo: 'PUC_OK',
      bankAccountNo: '9876543210',
      bankIfsc: 'SBIN0001234',
      emergencyContact: '+91 90000 00009',
      preferredArea: 'Lucknow',
      totalEarnings: 0,
      incentivesEarned: 0,
      commissionPaid: 0,
      updatedAt: nowIso,
    });

    db.users.push(
      mkUser(custId, 'Accept Test Customer', 'BUYER'),
      mkUser(bikeDriverId, 'Bike Only Driver', 'DRIVER'),
      mkUser(aceDriverId, 'Tata Ace Driver', 'DRIVER'),
      mkUser(multiDriverId, 'Multi Vehicle Driver', 'DRIVER')
    );
    db.drivers.push(
      mkDrv(bikeDriverId, 'Bike Only Driver', [
        mkVehicle(`v_bike_${suffix}`, bikeDriverId, 'TWO_WHEELER', `UP32BK${suffix.slice(-2).toUpperCase()}`, 20, 'APPROVED', true),
      ]),
      mkDrv(aceDriverId, 'Tata Ace Driver', [
        mkVehicle(`v_ace_${suffix}`, aceDriverId, 'TATA_ACE_MINI_TRUCK', `UP32AC${suffix.slice(-2).toUpperCase()}`, 750, 'APPROVED', true),
      ]),
      mkDrv(multiDriverId, 'Multi Vehicle Driver', [
        mkVehicle(`v_mb_${suffix}`, multiDriverId, 'TWO_WHEELER', `UP32MB${suffix.slice(-2).toUpperCase()}`, 20, 'APPROVED', true),
        mkVehicle(`v_ma_${suffix}`, multiDriverId, 'TATA_ACE_MINI_TRUCK', `UP32MA${suffix.slice(-2).toUpperCase()}`, 750, 'APPROVED', false),
        mkVehicle(`v_mp_${suffix}`, multiDriverId, 'TATA_ACE_MINI_TRUCK', `UP32MP${suffix.slice(-2).toUpperCase()}`, 750, 'PENDING_REVIEW', false),
      ])
    );
  });

  const dbNow = readPlatformDb();
  const cust = dbNow.users.find(u => u.id === custId)!;
  const bikeDrv = dbNow.users.find(u => u.id === bikeDriverId)!;
  const aceDrv = dbNow.users.find(u => u.id === aceDriverId)!;
  const multiDrv = dbNow.users.find(u => u.id === multiDriverId)!;
  const h = (u: typeof cust) => ({
    'Content-Type': 'application/json',
    cookie: `portex_session=${createSessionForUser(u).signedToken}`,
  });

  // Create one Tata Ace delivery (200kg) and one 2-Wheeler delivery (4kg)
  const aceDelRes = await deliveriesPost(
    new Request('http://localhost/api/deliveries', {
      method: 'POST',
      headers: h(cust),
      body: JSON.stringify({
        pickup: { address: 'Hazratganj, Lucknow', lat: 26.8467, lng: 80.9462 },
        drop: { address: 'Transport Nagar, Lucknow', lat: 26.7745, lng: 80.892 },
        vehicleType: 'TATA_ACE_MINI_TRUCK',
        weightKg: 200,
        packageType: 'Office Furniture Batch',
        paymentMethod: 'CASH_ON_DELIVERY',
      }),
    })
  );
  assert.equal(aceDelRes.status, 201);
  const aceDel = (await aceDelRes.json()).booking;

  const bikeDelRes = await deliveriesPost(
    new Request('http://localhost/api/deliveries', {
      method: 'POST',
      headers: h(cust),
      body: JSON.stringify({
        pickup: { address: 'Aliganj, Lucknow', lat: 26.8854, lng: 80.9452 },
        drop: { address: 'Gomti Nagar, Lucknow', lat: 26.8505, lng: 81.0065 },
        vehicleType: 'TWO_WHEELER',
        weightKg: 4,
        packageType: 'Document Envelope',
        paymentMethod: 'CASH_ON_DELIVERY',
      }),
    })
  );
  assert.equal(bikeDelRes.status, 201);
  const bikeDel = (await bikeDelRes.json()).booking;

  // Bike-only driver checks All Fleet: sees Tata Ace job as incompatible WITH explicit reason
  const bikeRadar = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(bikeDrv) }))).json();
  const aceOnBikeAll = bikeRadar.allFleetRadarJobs.find((j: any) => j.id === aceDel.id);
  assert.ok(aceOnBikeAll, 'All Fleet includes unassigned Tata Ace job for transparency');
  assert.equal(aceOnBikeAll.compatibility.eligible, false);
  assert.match(aceOnBikeAll.compatibility.reason, /Requires Tata Ace/i);
  assert.match(aceOnBikeAll.compatibility.reason, /2-Wheeler/i);

  // Bike-only driver cannot accept Tata Ace job (403 with exact reason)
  const bikeTryAce = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(bikeDrv),
      body: JSON.stringify({ action: 'respond', deliveryId: aceDel.id, decision: 'ACCEPT' }),
    })
  );
  assert.equal(bikeTryAce.status, 403);
  assert.match((await bikeTryAce.json()).error, /Requires Tata Ace/i);

  // Multi-vehicle driver (active = TWO_WHEELER) sees Tata Ace job as eligible with needsVehicleSwitch: true
  const multiRadar = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(multiDrv) }))).json();
  const aceOnMulti = multiRadar.openRadarJobs.find((j: any) => j.id === aceDel.id);
  assert.ok(aceOnMulti, 'Multi-vehicle driver with approved Tata Ace receives job');
  assert.equal(aceOnMulti.compatibility.eligible, true);
  assert.equal(aceOnMulti.compatibility.needsVehicleSwitch, true);
  assert.equal(aceOnMulti.compatibility.matchingVehicleId, `v_ma_${suffix}`);

  // switchVehicle rejects unapproved PENDING_REVIEW vehicle with 403
  const badSwitch = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(multiDrv),
      body: JSON.stringify({ action: 'switchVehicle', vehicleId: `v_mp_${suffix}` }),
    })
  );
  assert.equal(badSwitch.status, 403);

  // Tata Ace driver rejects aceDel -> returned to pool (still visible to multiDrv, excluded from aceDrv)
  const aceReject = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(aceDrv),
      body: JSON.stringify({ action: 'respond', deliveryId: aceDel.id, decision: 'REJECT' }),
    })
  );
  assert.equal(aceReject.status, 200);
  const aceAfterRej = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(aceDrv) }))).json();
  assert.equal(aceAfterRej.openRadarJobs.some((j: any) => j.id === aceDel.id), false);

  // Multi-vehicle driver atomically switches to approved Tata Ace and accepts aceDel
  const multiAccept = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(multiDrv),
      body: JSON.stringify({
        action: 'respond',
        deliveryId: aceDel.id,
        decision: 'ACCEPT',
        vehicleId: `v_ma_${suffix}`,
      }),
    })
  );
  assert.equal(multiAccept.status, 200);
  const acceptedJson = await multiAccept.json();
  assert.equal(acceptedJson.delivery.status, 'DRIVER_ASSIGNED');
  assert.equal(acceptedJson.delivery.driverId, multiDriverId);
  assert.equal(acceptedJson.delivery.driverVehicleId, `v_ma_${suffix}`);

  // Duplicate acceptance by bike driver or ace driver is blocked with 409
  const dupAccept = await dispatchPost(
    new Request('http://localhost/api/dispatch', {
      method: 'POST',
      headers: h(aceDrv),
      body: JSON.stringify({ action: 'respond', deliveryId: aceDel.id, decision: 'ACCEPT' }),
    })
  );
  assert.equal(dupAccept.status, 409);

  // Assigned job must NOT appear in any driver's open or all-fleet radar
  const multiAfterAccept = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(multiDrv) }))).json();
  assert.equal(multiAfterAccept.openRadarJobs.some((j: any) => j.id === aceDel.id), false);
  assert.equal(multiAfterAccept.allFleetRadarJobs.some((j: any) => j.id === aceDel.id), false);

  // Multi driver now has an active trip -> bikeDel reports explicit active-trip reason
  const bikeOnBusyMulti = multiAfterAccept.allFleetRadarJobs.find((j: any) => j.id === bikeDel.id);
  assert.ok(bikeOnBusyMulti);
  assert.equal(bikeOnBusyMulti.compatibility.eligible, false);
  assert.match(bikeOnBusyMulti.compatibility.reason, /Complete your active trip first/i);

  // Cancel bikeDel -> must vanish from radar completely
  const cancelBike = await deliveriesPatch(
    new Request('http://localhost/api/deliveries', {
      method: 'PATCH',
      headers: h(cust),
      body: JSON.stringify({ id: bikeDel.id, action: 'cancel', reason: 'No longer needed' }),
    })
  );
  assert.equal(cancelBike.status, 200);
  const bikeAfterCancel = await (await dispatchGet(new Request('http://localhost/api/dispatch', { headers: h(bikeDrv) }))).json();
  assert.equal(bikeAfterCancel.openRadarJobs.some((j: any) => j.id === bikeDel.id), false);
  assert.equal(bikeAfterCancel.allFleetRadarJobs.some((j: any) => j.id === bikeDel.id), false);
});

test('Seller Messages & Notification Navigation: exact /chat?conv=<id> routing, dedupe, markRead sync, seller reply & markAllRead', async () => {
  const { GET: chatGet, POST: chatPost, PATCH: chatPatch } = await import('@/app/api/chat/route');
  const { GET: notifGet, PATCH: notifPatch } = await import('@/app/api/notifications/route');
  const { sendPlatformNotification } = await import('@/lib/server/notificationService');

  const nowIso = new Date().toISOString();
  const suffix = Date.now().toString(36);
  const sellerId = `usr_nc_seller_${suffix}`;
  const buyer1Id = `usr_nc_buyer1_${suffix}`;
  const buyer2Id = `usr_nc_buyer2_${suffix}`;
  const listingId = `lst_nc_${suffix}`;

  mutatePlatformDb(db => {
    const mkUser = (id: string, name: string, role: 'BUYER' | 'SELLER') => ({
      id,
      email: `${id}@portex.test`,
      phone: `+91 94${Math.floor(10000000 + Math.random() * 89999999)}`,
      fullName: name,
      passwordHash: db.users[0].passwordHash,
      avatarUrl: '',
      role,
      enabledRoles: [role],
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 500,
      loyaltyPoints: 0,
      referralCode: `NC_${id.slice(-5)}`,
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    });
    db.users.push(
      mkUser(sellerId, 'Notification Test Seller', 'SELLER'),
      mkUser(buyer1Id, 'Buyer One', 'BUYER'),
      mkUser(buyer2Id, 'Buyer Two', 'BUYER')
    );
    db.listings.unshift({
      id: listingId,
      title: 'Sony Camera Test Body',
      description: 'Clean camera body with box.',
      price: 38000,
      category: 'Electronics & Mobiles',
      condition: 'LIKE_NEW',
      images: ['https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=400&q=80'],
      weightKg: 1.5,
      dimensions: '20x15x12 cm',
      location: { address: 'Hazratganj', city: 'Lucknow', state: 'UP', pincode: '226001', lat: 26.8467, lng: 80.9462 },
      sellerId,
      sellerName: 'Notification Test Seller',
      sellerAvatar: '',
      sellerPhone: '+91 94000 00000',
      sellerVerified: true,
      sellerRating: 4.9,
      eligibleForDelivery: true,
      recommendedVehicle: 'TWO_WHEELER',
      status: 'ACTIVE',
      verificationStatus: 'APPROVED',
      views: 1,
      likes: 0,
      isFeatured: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    } as any);
  });

  const dbNow = readPlatformDb();
  const seller = dbNow.users.find(u => u.id === sellerId)!;
  const buyer1 = dbNow.users.find(u => u.id === buyer1Id)!;
  const buyer2 = dbNow.users.find(u => u.id === buyer2Id)!;
  const h = (u: typeof seller) => ({
    'Content-Type': 'application/json',
    cookie: `portex_session=${createSessionForUser(u).signedToken}`,
  });

  // 1. Buyer 1 starts conversation & sends a message
  const c1Res = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: h(buyer1),
      body: JSON.stringify({
        action: 'createOrGet',
        listingId,
        listingTitle: 'Sony Camera Test Body',
        listingPrice: 38000,
      }),
    })
  );
  assert.equal(c1Res.status, 201);
  const conv1Id = (await c1Res.json()).conversation.id as string;

  const b1MsgRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: h(buyer1),
      body: JSON.stringify({ action: 'sendMessage', conversationId: conv1Id, content: 'Is it available?' }),
    })
  );
  assert.equal(b1MsgRes.status, 201);

  // 2. Buyer 2 starts separate conversation & sends a message
  const c2Res = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: h(buyer2),
      body: JSON.stringify({
        action: 'createOrGet',
        listingId,
        listingTitle: 'Sony Camera Test Body',
        listingPrice: 38000,
      }),
    })
  );
  assert.equal(c2Res.status, 201);
  const conv2Id = (await c2Res.json()).conversation.id as string;
  assert.notEqual(conv1Id, conv2Id);

  const b2MsgRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: h(buyer2),
      body: JSON.stringify({ action: 'sendMessage', conversationId: conv2Id, content: 'Warranty available?' }),
    })
  );
  assert.equal(b2MsgRes.status, 201);

  // 3. Verify Seller notifications point to EXACT /chat?conv=<id> (never generic /chat or /negotiations)
  const sellerNotifsBefore = await (await notifGet(new Request('http://localhost/api/notifications', { headers: h(seller) }))).json();
  const c1Notif = sellerNotifsBefore.notifications.find((n: any) => n.conversationId === conv1Id && n.message.includes('Is it available'));
  const c2Notif = sellerNotifsBefore.notifications.find((n: any) => n.conversationId === conv2Id && n.message.includes('Warranty available'));
  assert.ok(c1Notif, 'Seller must receive notification for Buyer 1 message');
  assert.ok(c2Notif, 'Seller must receive notification for Buyer 2 message');
  assert.equal(c1Notif.actionUrl, `/chat?conv=${encodeURIComponent(conv1Id)}`);
  assert.equal(c2Notif.actionUrl, `/chat?conv=${encodeURIComponent(conv2Id)}`);

  // Buyer 1 must NOT receive Seller's private notifications
  const b1Notifs = await (await notifGet(new Request('http://localhost/api/notifications', { headers: h(buyer1) }))).json();
  assert.equal(b1Notifs.notifications.some((n: any) => n.conversationId === conv2Id), false);

  // 4. Duplicate notification prevention
  const beforeCount = sellerNotifsBefore.notifications.length;
  sendPlatformNotification({
    userId: sellerId,
    title: c1Notif.title,
    message: c1Notif.message,
    type: 'CHAT',
    conversationId: conv1Id,
    actionUrl: c1Notif.actionUrl,
    channels: ['IN_APP'],
  });
  const afterDup = await (await notifGet(new Request('http://localhost/api/notifications', { headers: h(seller) }))).json();
  assert.equal(afterDup.notifications.length, beforeCount, 'Duplicate unread chat notification must be suppressed');

  // 5. Clicking single notification marks ONLY that notification read
  const readOneRes = await notifPatch(
    new Request('http://localhost/api/notifications', {
      method: 'PATCH',
      headers: h(seller),
      body: JSON.stringify({ id: c1Notif.id }),
    })
  );
  assert.equal(readOneRes.status, 200);
  const afterReadOne = await readOneRes.json();
  assert.equal(afterReadOne.notifications.find((n: any) => n.id === c1Notif.id).isRead, true);
  assert.equal(afterReadOne.notifications.find((n: any) => n.id === c2Notif.id).isRead, false);

  // 6. Opening conversation 2 (markRead) clears unreadBy, marks messages read, AND marks conv2 notifications read
  const markConv2Res = await chatPatch(
    new Request('http://localhost/api/chat', {
      method: 'PATCH',
      headers: h(seller),
      body: JSON.stringify({ conversationId: conv2Id, action: 'markRead' }),
    })
  );
  assert.equal(markConv2Res.status, 200);

  const sellerChatAfter = await (await chatGet(new Request('http://localhost/api/chat', { headers: h(seller) }))).json();
  const conv2Server = sellerChatAfter.conversations.find((c: any) => c.id === conv2Id);
  assert.equal(conv2Server.unreadBy[sellerId] || 0, 0);
  const sellerNotifsAfterOpen = await (await notifGet(new Request('http://localhost/api/notifications', { headers: h(seller) }))).json();
  assert.equal(
    sellerNotifsAfterOpen.notifications.filter((n: any) => n.conversationId === conv2Id && !n.isRead).length,
    0,
    'Opening conversation 2 must clear its unread notifications'
  );

  // 7. Seller replies to Buyer 2 -> Buyer 2 gets exact /chat?conv=<conv2Id> notification and sees reply
  const sellerReplyRes = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: h(seller),
      body: JSON.stringify({ action: 'sendMessage', conversationId: conv2Id, content: 'Yes, 3 months warranty left.' }),
    })
  );
  assert.equal(sellerReplyRes.status, 201);
  const b2NotifsAfter = await (await notifGet(new Request('http://localhost/api/notifications', { headers: h(buyer2) }))).json();
  const b2ReplyNotif = b2NotifsAfter.notifications.find((n: any) => n.conversationId === conv2Id);
  assert.ok(b2ReplyNotif, 'Buyer 2 receives notification for seller reply');
  assert.equal(b2ReplyNotif.actionUrl, `/chat?conv=${encodeURIComponent(conv2Id)}`);

  // 8. Mark All Read clears every remaining unread notification for Seller
  const markAllRes = await notifPatch(
    new Request('http://localhost/api/notifications', {
      method: 'PATCH',
      headers: h(seller),
      body: JSON.stringify({ markAll: true }),
    })
  );
  assert.equal(markAllRes.status, 200);
  const markAllData = await markAllRes.json();
  assert.equal(markAllData.unreadCount, 0);
  assert.equal(markAllData.notifications.every((n: any) => n.isRead), true);
});

test('Admin Product Listings Moderation: real approval persistence, duplicate 409 block, seller linkage, independent feature & delete', async () => {
  const { GET: listingsGet, PATCH: listingsPatch, DELETE: listingsDelete } = await import('@/app/api/listings/route');

  const nowIso = new Date().toISOString();
  const suffix = Date.now().toString(36);
  const sellerId = `usr_mod_sel_${suffix}`;
  const listingId = `lst_mod_ok_${suffix}`;
  const orphanListingId = `lst_mod_orphan_${suffix}`;

  mutatePlatformDb(db => {
    db.users.push({
      id: sellerId,
      email: `${sellerId}@portex.test`,
      phone: `+91 93${Math.floor(10000000 + Math.random() * 89999999)}`,
      fullName: 'Moderation Seller',
      passwordHash: db.users[0].passwordHash,
      avatarUrl: '',
      role: 'SELLER',
      enabledRoles: ['BUYER', 'SELLER'],
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 0,
      loyaltyPoints: 0,
      referralCode: `MOD_${suffix.slice(-5)}`,
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    });
    const base = {
      description: 'Test product awaiting moderation.',
      price: 12500,
      category: 'Electronics & Mobiles',
      condition: 'LIKE_NEW' as const,
      images: ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=400&q=80'],
      weightKg: 2,
      dimensions: '25x20x15 cm',
      location: { address: 'Hazratganj', city: 'Lucknow', state: 'UP', pincode: '226001', lat: 26.8467, lng: 80.9462 },
      sellerName: 'Moderation Seller',
      sellerAvatar: '',
      sellerPhone: '+91 93000 00000',
      sellerVerified: true,
      sellerRating: 4.9,
      eligibleForDelivery: true,
      recommendedVehicle: 'TWO_WHEELER' as const,
      status: 'PENDING_APPROVAL' as const,
      verificationStatus: 'PENDING' as const,
      views: 0,
      likes: 0,
      isFeatured: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.listings.unshift(
      { ...base, id: listingId, title: 'Pending Admin Approval Item', sellerId } as any,
      { ...base, id: orphanListingId, title: 'Orphan Seller Item', sellerId: 'usr_nonexistent_ghost' } as any
    );
  });

  const dbNow = readPlatformDb();
  const admin = dbNow.users.find(u => u.role === 'ADMIN')!;
  const buyer = dbNow.users.find(u => u.role === 'BUYER')!;
  const seller = dbNow.users.find(u => u.id === sellerId)!;
  const h = (u: typeof admin) => ({
    'Content-Type': 'application/json',
    cookie: `portex_session=${createSessionForUser(u).signedToken}`,
  });

  // 1. Before approval: buyer cannot see it; seller & admin can
  const buyerBefore = await (await listingsGet(new Request('http://localhost/api/listings', { headers: h(buyer) }))).json();
  assert.equal(buyerBefore.listings.some((l: any) => l.id === listingId), false);
  const sellerBefore = await (await listingsGet(new Request('http://localhost/api/listings', { headers: h(seller) }))).json();
  assert.equal(sellerBefore.listings.some((l: any) => l.id === listingId), true);
  const adminBefore = await (await listingsGet(new Request('http://localhost/api/listings?includeAll=true', { headers: h(admin) }))).json();
  assert.equal(adminBefore.listings.some((l: any) => l.id === listingId), true);

  // 2. Non-admin cannot approve
  const sellerTry = await listingsPatch(
    new Request('http://localhost/api/listings', {
      method: 'PATCH',
      headers: h(seller),
      body: JSON.stringify({ id: listingId, verificationStatus: 'APPROVED' }),
    })
  );
  assert.equal(sellerTry.status, 403);

  // 3. Orphan seller listing fails with meaningful 400 error
  const orphanApprove = await listingsPatch(
    new Request('http://localhost/api/listings', {
      method: 'PATCH',
      headers: h(admin),
      body: JSON.stringify({ id: orphanListingId, verificationStatus: 'APPROVED' }),
    })
  );
  assert.equal(orphanApprove.status, 400);
  assert.match((await orphanApprove.json()).error, /linked seller/i);

  // 4. Admin approves valid listing -> persisted, visible to buyer & seller, sellerId intact
  const approveRes = await listingsPatch(
    new Request('http://localhost/api/listings', {
      method: 'PATCH',
      headers: h(admin),
      body: JSON.stringify({ id: listingId, verificationStatus: 'APPROVED' }),
    })
  );
  assert.equal(approveRes.status, 200);
  const approvedListing = (await approveRes.json()).listing;
  assert.equal(approvedListing.verificationStatus, 'APPROVED');
  assert.equal(approvedListing.status, 'ACTIVE');
  assert.equal(approvedListing.sellerId, sellerId);

  const buyerAfter = await (await listingsGet(new Request('http://localhost/api/listings', { headers: h(buyer) }))).json();
  assert.equal(buyerAfter.listings.some((l: any) => l.id === listingId), true);
  const sellerAfter = await (await listingsGet(new Request('http://localhost/api/listings', { headers: h(seller) }))).json();
  assert.equal(sellerAfter.listings.some((l: any) => l.id === listingId), true);

  // 5. Duplicate approval blocked with 409 Conflict (no duplicate notification)
  const sellerNotifsBeforeDup = readPlatformDb().notifications.filter(
    n => n.userId === sellerId && n.title.includes('Pending Admin Approval Item')
  ).length;
  const dupApprove = await listingsPatch(
    new Request('http://localhost/api/listings', {
      method: 'PATCH',
      headers: h(admin),
      body: JSON.stringify({ id: listingId, verificationStatus: 'APPROVED' }),
    })
  );
  assert.equal(dupApprove.status, 409);

  // 6. Feature / Unfeature works independently without sending duplicate approval notification
  const featRes = await listingsPatch(
    new Request('http://localhost/api/listings', {
      method: 'PATCH',
      headers: h(admin),
      body: JSON.stringify({ id: listingId, isFeatured: true }),
    })
  );
  assert.equal(featRes.status, 200);
  assert.equal((await featRes.json()).listing.isFeatured, true);
  const sellerNotifsAfterFeat = readPlatformDb().notifications.filter(
    n => n.userId === sellerId && n.title.includes('Pending Admin Approval Item')
  ).length;
  assert.equal(sellerNotifsAfterFeat, sellerNotifsBeforeDup, 'Featuring must not send duplicate approval notification');

  // 7. Delete works independently and removes listing from buyer & admin views
  const delRes = await listingsDelete(
    new Request(`http://localhost/api/listings?id=${encodeURIComponent(listingId)}`, {
      method: 'DELETE',
      headers: h(admin),
    })
  );
  assert.equal(delRes.status, 200);
  const buyerAfterDel = await (await listingsGet(new Request('http://localhost/api/listings', { headers: h(buyer) }))).json();
  assert.equal(buyerAfterDel.listings.some((l: any) => l.id === listingId), false);
});

test('Admin Seller KYC Approval: persists APPROVED, blocks duplicate 409, validates decision & supports reject/suspend/re-approve', async () => {
  const { GET: adminGet, POST: adminPost } = await import('@/app/api/admin/overview/route');

  const nowIso = new Date().toISOString();
  const suffix = Date.now().toString(36);
  const sellerUserId = `usr_sel_kyc_${suffix}`;
  const sellerRecId = `sel_kyc_${suffix}`;

  mutatePlatformDb(db => {
    db.users.push({
      id: sellerUserId,
      email: `${sellerUserId}@portex.test`,
      phone: `+91 92${Math.floor(10000000 + Math.random() * 89999999)}`,
      fullName: 'KYC Test Merchant',
      passwordHash: db.users[0].passwordHash,
      avatarUrl: '',
      role: 'SELLER',
      enabledRoles: ['BUYER', 'SELLER'],
      city: 'Lucknow',
      isVerified: false,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 0,
      loyaltyPoints: 0,
      referralCode: `SKY_${suffix.slice(-5)}`,
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    });
    db.sellers.unshift({
      id: sellerRecId,
      userId: sellerUserId,
      storeName: `Test Store ${suffix}`,
      address: 'GP Sec 3 New Delhi',
      identityDocType: 'AADHAAR',
      identityDocNumber: 'XXXX-XXXX-9988',
      panNumber: 'DATPJSSHHN',
      bankAccountNo: '1122339665',
      bankIfsc: 'SBIN0001234',
      upiId: 'test@upi',
      kycStatus: 'PENDING_REVIEW',
      badgeType: 'PENDING',
      totalRevenue: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    } as any);
  });

  const dbNow = readPlatformDb();
  const admin = dbNow.users.find(u => u.role === 'ADMIN')!;
  const buyer = dbNow.users.find(u => u.role === 'BUYER')!;
  const h = (u: typeof admin) => ({
    'Content-Type': 'application/json',
    cookie: `portex_session=${createSessionForUser(u).signedToken}`,
  });

  // 1. Non-admin rejected with 403
  const nonAdminTry = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: h(buyer),
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: sellerUserId, decision: 'APPROVED' }),
    })
  );
  assert.equal(nonAdminTry.status, 403);

  // 2. Invalid decision rejected with 400
  const badDecision = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: h(admin),
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: sellerUserId, decision: 'MAYBE' }),
    })
  );
  assert.equal(badDecision.status, 400);

  // 3. Missing seller returns 404
  const missingSel = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: h(admin),
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: 'usr_no_such_seller', decision: 'APPROVED' }),
    })
  );
  assert.equal(missingSel.status, 404);

  // 4. Approve seller succeeds and persists
  const approveRes = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: h(admin),
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: sellerUserId, decision: 'APPROVED', notes: 'yes approve' }),
    })
  );
  assert.equal(approveRes.status, 200);
  const approveJson = await approveRes.json();
  assert.equal(approveJson.seller.kycStatus, 'APPROVED');
  assert.equal(approveJson.seller.reviewNotes, 'yes approve');

  const ovAfter = await (await adminGet(new Request('http://localhost/api/admin/overview', { headers: h(admin) }))).json();
  const persistedSel = ovAfter.sellers.find((s: any) => s.id === sellerRecId);
  assert.equal(persistedSel.kycStatus, 'APPROVED');
  assert.equal(readPlatformDb().users.find(u => u.id === sellerUserId)?.isVerified, true);

  // 5. Duplicate approval blocked with 409
  const dupRes = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: h(admin),
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: sellerUserId, decision: 'APPROVED' }),
    })
  );
  assert.equal(dupRes.status, 409);

  // 6. Reject updates status & note cleanly
  const rejRes = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: h(admin),
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: sellerUserId, decision: 'REJECTED', notes: 'Re-upload PAN' }),
    })
  );
  assert.equal(rejRes.status, 200);
  assert.equal((await rejRes.json()).seller.kycStatus, 'REJECTED');
  assert.equal(readPlatformDb().users.find(u => u.id === sellerUserId)?.isVerified, false);

  // 7. Suspend marks user suspended
  const suspRes = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: h(admin),
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: sellerUserId, decision: 'SUSPENDED', notes: 'Audit hold' }),
    })
  );
  assert.equal(suspRes.status, 200);
  assert.equal(readPlatformDb().users.find(u => u.id === sellerUserId)?.isSuspended, true);

  // 8. Re-approving after rejection/suspension works and clears suspension
  const reApprove = await adminPost(
    new Request('http://localhost/api/admin/overview', {
      method: 'POST',
      headers: h(admin),
      body: JSON.stringify({ action: 'reviewSellerKyc', userId: sellerUserId, decision: 'APPROVED', notes: 'Verified' }),
    })
  );
  assert.equal(reApprove.status, 200);
  assert.equal(readPlatformDb().users.find(u => u.id === sellerUserId)?.isSuspended, false);
  assert.equal(readPlatformDb().users.find(u => u.id === sellerUserId)?.isVerified, true);
});
