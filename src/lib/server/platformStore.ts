import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  AuthOtpRecord,
  BusinessAccountRecord,
  DeliveryAssignmentOffer,
  DriverPartnerRecord,
  EnterpriseApiKeyRecord,
  KycDocumentRecord,
  PlatformAdminLog,
  PlatformBusinessSettings,
  PlatformConversationRecord,
  PlatformCoupon,
  PlatformDeliveryRecord,
  PlatformDisputeRecord,
  PlatformListingRecord,
  PlatformMessageRecord,
  PlatformNotificationRecord,
  PlatformOrderRecord,
  PlatformPaymentRecord,
  PlatformPayoutRecord,
  PlatformRefundRecord,
  PlatformSessionRecord,
  PlatformSettlementRecord,
  PlatformSubscriptionPlan,
  PlatformSupportTicket,
  PlatformUserRecord,
  RecurringBookingRecord,
  ReferralTransactionRecord,
  SavedAddressRecord,
  SavedPaymentMethodRecord,
  SellerPartnerRecord,
  ServiceAreaConfig,
  UserSubscriptionRecord,
  VehicleCategoryConfig,
  WithdrawalRequestRecord,
} from './platformTypes';
import { hashPassword, sha256 } from './cryptoUtils';
import { INITIAL_LISTINGS } from '@/lib/data/mockData';

export interface PlatformDatabase {
  users: PlatformUserRecord[];
  sessions: PlatformSessionRecord[];
  authOtps: AuthOtpRecord[];
  passwordResets: Array<{
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: string;
    usedAt: string | null;
  }>;
  addresses: SavedAddressRecord[];
  paymentMethods: SavedPaymentMethodRecord[];
  kycDocuments: KycDocumentRecord[];
  drivers: DriverPartnerRecord[];
  sellers: SellerPartnerRecord[];
  vehicleCategories: VehicleCategoryConfig[];
  serviceAreas: ServiceAreaConfig[];
  deliveries: PlatformDeliveryRecord[];
  dispatchOffers: DeliveryAssignmentOffer[];
  listings: PlatformListingRecord[];
  favorites: Record<string, string[]>; // userId -> listingId[]
  orders: PlatformOrderRecord[];
  payments: PlatformPaymentRecord[];
  refunds: PlatformRefundRecord[];
  payouts: PlatformPayoutRecord[];
  settlements: PlatformSettlementRecord[];
  conversations: PlatformConversationRecord[];
  messages: Record<string, PlatformMessageRecord[]>;
  notifications: PlatformNotificationRecord[];
  subscriptionPlans: PlatformSubscriptionPlan[];
  userSubscriptions: UserSubscriptionRecord[];
  coupons: PlatformCoupon[];
  disputes: PlatformDisputeRecord[];
  supportTickets: PlatformSupportTicket[];
  adminLogs: PlatformAdminLog[];
  settings: PlatformBusinessSettings;
  processedWebhookIds: string[];
  businessAccounts: BusinessAccountRecord[];
  recurringBookings: RecurringBookingRecord[];
  enterpriseApiKeys: EnterpriseApiKeyRecord[];
  referralTransactions: ReferralTransactionRecord[];
  withdrawalRequests: WithdrawalRequestRecord[];
}

function getStorageFilePath(): string {
  // Use workspace .portex-db locally if writable, fallback to os.tmpdir() on read-only serverless hosts like Vercel
  const localDir = path.join(process.cwd(), '.portex-db');
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    const probe = path.join(localDir, '.write-probe');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return path.join(localDir, 'platform-db.json');
  } catch {
    return path.join(os.tmpdir(), 'portex_enterprise_db_v3.json');
  }
}

function createInitialDatabase(): PlatformDatabase {
  const nowIso = new Date().toISOString();
  const futureOtp = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
  const demoUserPwdHash = hashPassword('password123');
  const demoAdminPwdHash = hashPassword('admin123');

  const users: PlatformUserRecord[] = [
    {
      id: 'usr_buyer_99',
      email: 'krishna.verma@example.com',
      phone: '+91 98765 43210',
      fullName: 'Krishna Verma',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
      role: 'BUYER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 1450,
      loyaltyPoints: 320,
      referralCode: 'KRISH99',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    },
    {
      id: 'usr_seller_02',
      email: 'priya.patel@patelhome.in',
      phone: '+91 97654 32109',
      fullName: 'Priya Patel',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=250&q=80',
      role: 'SELLER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 24500,
      loyaltyPoints: 540,
      referralCode: 'PRIYA02',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_imran',
      email: 'imran.driver@portexlogistics.in',
      phone: '+91 94150 99999',
      fullName: 'Mohd. Imran Khan',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 6420,
      loyaltyPoints: 180,
      referralCode: 'IMRAN88',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_bike',
      email: 'sanjay.bike@portexlogistics.in',
      phone: '+91 94150 44321',
      fullName: 'Sanjay Yadav',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 3180,
      loyaltyPoints: 95,
      referralCode: 'SANJAY44',
      isSuspended: false,
      notifPrefs: { sms: true, email: false, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_pending',
      email: 'vikram.fleet@portexlogistics.in',
      phone: '+91 98390 12345',
      fullName: 'Vikram Singh',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: false,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 0,
      loyaltyPoints: 0,
      referralCode: 'VIKRAM32',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    },
    {
      id: 'usr_porter_01',
      email: 'amit.sharma@sharmalogistics.in',
      phone: '+91 98234 56780',
      fullName: 'Amit Sharma',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      role: 'ENTERPRISE',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 18500,
      loyaltyPoints: 890,
      referralCode: 'SHARMA01',
      isSuspended: false,
      businessName: 'Sharma Electronics & Trade Distribution',
      gstin: '09AAECS1429B1Z2',
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_admin_01',
      email: 'admin@portexlogistics.in',
      phone: '+91 80099 24000',
      fullName: 'Siddharth Rao (Ops Admin)',
      passwordHash: demoAdminPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      role: 'ADMIN',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: true,
      twoFactorCodeDemo: '918273',
      walletBalance: 0,
      loyaltyPoints: 0,
      referralCode: 'PRTXADMIN',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    },
  ];

  const vehicleCategories: VehicleCategoryConfig[] = [
    {
      type: 'TWO_WHEELER',
      name: '2-Wheeler Express Bike',
      subtitle: 'Ideal for keys, documents, parcels & electronics under 20 kg',
      imageUrl: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=600&q=80',
      suitableGoods: ['Documents', 'Keys & Gadgets', 'Small Boxes', 'Food & Pharmacy'],
      maxPayloadKg: 20,
      dimensionsLabel: '40 x 40 x 40 cm',
      baseFare: 45,
      perKmRate: 9,
      minimumFare: 50,
      waitingChargePerMin: 1.5,
      loadingCharge: 0,
      extraWeightChargePerKg: 5,
      freeWeightKg: 10,
      etaBaseMinutes: 4,
      avgSpeedKmph: 32,
      isAvailable: true,
    },
    {
      type: 'THREE_WHEELER_AUTO',
      name: '3-Wheeler Auto (Open / Covered)',
      subtitle: 'Affordable urban cargo hauling up to 400 kg',
      imageUrl: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?auto=format&fit=crop&w=600&q=80',
      suitableGoods: ['Medium Cartons', 'Appliances', 'Commercial Bags', 'Luggage'],
      maxPayloadKg: 400,
      dimensionsLabel: '5.5 x 4.0 x 4.0 ft',
      baseFare: 140,
      perKmRate: 15,
      minimumFare: 160,
      waitingChargePerMin: 2.5,
      loadingCharge: 50,
      extraWeightChargePerKg: 2,
      freeWeightKg: 100,
      etaBaseMinutes: 7,
      avgSpeedKmph: 25,
      isAvailable: true,
    },
    {
      type: 'ELECTRIC_CARGO',
      name: 'Portex Eco EV-Cargo 3W',
      subtitle: 'Zero-emission electric commercial carrier',
      imageUrl: 'https://images.unsplash.com/photo-1593941707882-a5bba14938c7?auto=format&fit=crop&w=600&q=80',
      suitableGoods: ['Retail Stock', 'FMCG Cartons', 'Clean Electronics'],
      maxPayloadKg: 500,
      dimensionsLabel: '5.8 x 4.0 x 4.2 ft',
      baseFare: 160,
      perKmRate: 14,
      minimumFare: 175,
      waitingChargePerMin: 2,
      loadingCharge: 60,
      extraWeightChargePerKg: 2,
      freeWeightKg: 150,
      etaBaseMinutes: 8,
      avgSpeedKmph: 25,
      isAvailable: true,
    },
    {
      type: 'TATA_ACE_MINI_TRUCK',
      name: 'Tata Ace (Chota Hathi / Gold CNG)',
      subtitle: 'Flagship mini commercial truck for home & business moves',
      imageUrl: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=600&q=80',
      suitableGoods: ['Furniture & Sofas', 'Refrigerators & Washers', '1BHK Boxes', 'Wholesale Trade'],
      maxPayloadKg: 750,
      dimensionsLabel: '7.2 x 4.8 x 4.5 ft',
      baseFare: 220,
      perKmRate: 18,
      minimumFare: 250,
      waitingChargePerMin: 3,
      loadingCharge: 120,
      extraWeightChargePerKg: 1.5,
      freeWeightKg: 250,
      etaBaseMinutes: 9,
      avgSpeedKmph: 26,
      isAvailable: true,
    },
    {
      type: 'PICKUP_8FT',
      name: 'Pickup 8ft (Bolero Pik-Up)',
      subtitle: 'Heavy-duty flatbed / tarpaulin carrier for large furniture & timber',
      imageUrl: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80',
      suitableGoods: ['Full 1BHK Shifting', 'Office Desks', 'Construction & Hardware'],
      maxPayloadKg: 1250,
      dimensionsLabel: '8.5 x 5.0 x 4.8 ft',
      baseFare: 320,
      perKmRate: 23,
      minimumFare: 360,
      waitingChargePerMin: 4,
      loadingCharge: 180,
      extraWeightChargePerKg: 1.5,
      freeWeightKg: 400,
      etaBaseMinutes: 12,
      avgSpeedKmph: 24,
      isAvailable: true,
    },
    {
      type: 'TEMPO_CLOSED',
      name: 'Closed Body Container 9ft',
      subtitle: 'Weatherproof locked container for high-value electronics',
      imageUrl: 'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=600&q=80',
      suitableGoods: ['MacBooks & IT Hardware', 'Medical Devices', 'Fragile Retail'],
      maxPayloadKg: 1500,
      dimensionsLabel: '9.0 x 5.2 x 5.2 ft',
      baseFare: 420,
      perKmRate: 26,
      minimumFare: 450,
      waitingChargePerMin: 4.5,
      loadingCharge: 220,
      extraWeightChargePerKg: 1.2,
      freeWeightKg: 500,
      etaBaseMinutes: 14,
      avgSpeedKmph: 23,
      isAvailable: true,
    },
    {
      type: 'EICHER_14FT',
      name: 'Eicher 14ft Heavy Truck',
      subtitle: 'Inter-city & industrial palletized freight carrier',
      imageUrl: 'https://images.unsplash.com/photo-1592838064575-70ed626d3a0e?auto=format&fit=crop&w=600&q=80',
      suitableGoods: ['Industrial Pallets', '2BHK/3BHK Relocation', 'Bulk Commercial Loads'],
      maxPayloadKg: 3500,
      dimensionsLabel: '14.0 x 6.5 x 6.5 ft',
      baseFare: 950,
      perKmRate: 36,
      minimumFare: 1100,
      waitingChargePerMin: 6,
      loadingCharge: 350,
      extraWeightChargePerKg: 1.0,
      freeWeightKg: 1000,
      etaBaseMinutes: 18,
      avgSpeedKmph: 22,
      isAvailable: true,
    },
  ];

  const drivers: DriverPartnerRecord[] = [
    {
      id: 'drv_imran',
      userId: 'usr_drv_imran',
      fullName: 'Mohd. Imran Khan',
      phone: '+91 94150 99999',
      email: 'imran.driver@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8512,
      currentLng: 80.9498,
      currentHeading: 42,
      currentSpeedKmph: 28,
      rating: 4.95,
      totalTrips: 142,
      kycStatus: 'APPROVED',
      vehicleType: 'TATA_ACE_MINI_TRUCK',
      vehicleModel: 'Tata Ace Gold CNG',
      vehicleRegNumber: 'UP32 EZ 4912',
      maxPayloadKg: 750,
      aadhaarMasked: 'XXXX-XXXX-8412',
      panNumber: 'ABCPI4921M',
      drivingLicense: 'UP32 20190048192',
      rcNumber: 'RC-UP32EZ4912',
      insuranceNumber: 'ICICI-POL-994102',
      fitnessCertNo: 'FIT-UP32-2026-441',
      pollutionCertNo: 'PUC-UP32-88120',
      bankAccountNo: '391000249102',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 88811',
      preferredArea: 'Hazratganj, Gomti Nagar & Aliganj',
      residentialAddress: '14/22 Nishatganj Main Road, Lucknow 226006',
      vehiclePhotos: [
        'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80',
      ],
      trackingPermissionGranted: true,
      totalEarnings: 48200,
      incentivesEarned: 2400,
      commissionPaid: 6025,
      withdrawnAmount: 4250,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_sanjay',
      userId: 'usr_drv_bike',
      fullName: 'Sanjay Yadav',
      phone: '+91 94150 44321',
      email: 'sanjay.bike@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8602,
      currentLng: 80.9921,
      currentHeading: 120,
      currentSpeedKmph: 35,
      rating: 4.88,
      totalTrips: 96,
      kycStatus: 'APPROVED',
      vehicleType: 'TWO_WHEELER',
      vehicleModel: 'Hero Nyx Cargo EV',
      vehicleRegNumber: 'UP32 EV 1024',
      maxPayloadKg: 20,
      aadhaarMasked: 'XXXX-XXXX-3319',
      panNumber: 'BGHPY2210K',
      drivingLicense: 'UP32 20210011294',
      rcNumber: 'RC-UP32EV1024',
      insuranceNumber: 'BAJAJ-POL-44219',
      fitnessCertNo: 'FIT-UP32-2027-019',
      pollutionCertNo: 'EV-EXEMPT',
      bankAccountNo: '501002941280',
      bankIfsc: 'HDFC0001024',
      emergencyContact: '+91 94150 44399',
      preferredArea: 'Gomti Nagar, Indira Nagar & Aliganj',
      residentialAddress: 'B-112 Indira Nagar Sector 8, Lucknow 226016',
      vehiclePhotos: [
        'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=600&q=80',
      ],
      trackingPermissionGranted: true,
      totalEarnings: 19600,
      incentivesEarned: 1100,
      commissionPaid: 2450,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_pending_vikram',
      userId: 'usr_drv_pending',
      fullName: 'Vikram Singh',
      phone: '+91 98390 12345',
      email: 'vikram.fleet@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      isOnline: false,
      isOnDuty: false,
      currentLat: 26.8204,
      currentLng: 80.9102,
      currentHeading: 0,
      currentSpeedKmph: 0,
      rating: 5.0,
      totalTrips: 0,
      kycStatus: 'PENDING_REVIEW',
      vehicleType: 'PICKUP_8FT',
      vehicleModel: 'Mahindra Bolero Pik-Up 8ft',
      vehicleRegNumber: 'UP32 KT 8841',
      maxPayloadKg: 1250,
      aadhaarMasked: 'XXXX-XXXX-9910',
      panNumber: 'DLWPS8810R',
      drivingLicense: 'UP32 20200077412',
      rcNumber: 'RC-UP32KT8841',
      insuranceNumber: 'TATA-AIG-55210',
      fitnessCertNo: 'FIT-UP32-2026-901',
      pollutionCertNo: 'PUC-UP32-44901',
      bankAccountNo: '622019481022',
      bankIfsc: 'ICIC0000492',
      emergencyContact: '+91 98390 12300',
      preferredArea: 'Transport Nagar & Kanpur Road',
      residentialAddress: 'Plot 8, Transport Nagar Phase 2, Lucknow 226012',
      vehiclePhotos: [],
      trackingPermissionGranted: false,
      totalEarnings: 0,
      incentivesEarned: 0,
      commissionPaid: 0,
      withdrawnAmount: 0,
      updatedAt: nowIso,
    },
  ];

  const kycDocuments: KycDocumentRecord[] = [
    {
      id: 'kyc_1',
      userId: 'usr_drv_pending',
      docType: 'DRIVING_LICENCE',
      docNumber: 'UP32 20200077412',
      fileUrl: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=600&q=80',
      status: 'PENDING_REVIEW',
      createdAt: nowIso,
    },
    {
      id: 'kyc_2',
      userId: 'usr_drv_pending',
      docType: 'VEHICLE_RC',
      docNumber: 'RC-UP32KT8841',
      fileUrl: 'https://images.unsplash.com/photo-1589829085413-56de8ae18c73?auto=format&fit=crop&w=600&q=80',
      status: 'PENDING_REVIEW',
      createdAt: nowIso,
    },
    {
      id: 'kyc_3',
      userId: 'usr_drv_pending',
      docType: 'VEHICLE_INSURANCE',
      docNumber: 'TATA-AIG-55210',
      fileUrl: 'https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=600&q=80',
      status: 'PENDING_REVIEW',
      createdAt: nowIso,
    },
  ];

  const sellers: SellerPartnerRecord[] = [
    {
      id: 'sel_priya',
      userId: 'usr_seller_02',
      storeName: 'Patel Curated Home & Vintage Pre-Owned',
      badgeType: 'VERIFIED_STORE',
      kycStatus: 'APPROVED',
      panNumber: 'ADTPP4412N',
      gstin: '09ADTPP4412N1Z5',
      bankAccountNo: '98765432100021',
      bankIfsc: 'UTIB0000124',
      upiId: 'priyapatel@okaxis',
      totalSalesCount: 42,
      totalRevenue: 482000,
      responseRate: 98.8,
      trustScore: 97,
    },
  ];

  const serviceAreas: ServiceAreaConfig[] = [
    {
      id: 'area_lko',
      city: 'Lucknow',
      state: 'Uttar Pradesh',
      centerLat: 26.8467,
      centerLng: 80.9462,
      radiusKm: 40,
      dispatchRadiusKm: 12,
      peakMultiplier: 1.0,
      isActive: true,
      enabledServices: [
        'TWO_WHEELER',
        'THREE_WHEELER',
        'MINI_TRUCK',
        'URBAN_CARRIER',
        'PICKUP_8FT',
        'HEAVY_COMMERCIAL',
        'PACKERS_MOVERS',
        'INTERCITY_FREIGHT',
        'BUSINESS_LOGISTICS',
      ],
    },
    {
      id: 'area_knp',
      city: 'Kanpur',
      state: 'Uttar Pradesh',
      centerLat: 26.4499,
      centerLng: 80.3319,
      radiusKm: 35,
      dispatchRadiusKm: 10,
      peakMultiplier: 1.0,
      isActive: true,
      enabledServices: [
        'TWO_WHEELER',
        'THREE_WHEELER',
        'MINI_TRUCK',
        'URBAN_CARRIER',
        'PICKUP_8FT',
        'PACKERS_MOVERS',
        'INTERCITY_FREIGHT',
      ],
    },
    {
      id: 'area_del',
      city: 'Delhi NCR',
      state: 'Delhi',
      centerLat: 28.6139,
      centerLng: 77.209,
      radiusKm: 50,
      dispatchRadiusKm: 15,
      peakMultiplier: 1.1,
      isActive: true,
      enabledServices: [
        'TWO_WHEELER',
        'THREE_WHEELER',
        'MINI_TRUCK',
        'URBAN_CARRIER',
        'PICKUP_8FT',
        'HEAVY_COMMERCIAL',
        'PACKERS_MOVERS',
        'INTERCITY_FREIGHT',
        'BUSINESS_LOGISTICS',
      ],
    },
    {
      id: 'area_blr',
      city: 'Bengaluru',
      state: 'Karnataka',
      centerLat: 12.9716,
      centerLng: 77.5946,
      radiusKm: 45,
      dispatchRadiusKm: 12,
      peakMultiplier: 1.05,
      isActive: true,
      enabledServices: [
        'TWO_WHEELER',
        'THREE_WHEELER',
        'MINI_TRUCK',
        'URBAN_CARRIER',
        'PICKUP_8FT',
        'HEAVY_COMMERCIAL',
        'PACKERS_MOVERS',
        'INTERCITY_FREIGHT',
        'BUSINESS_LOGISTICS',
      ],
    },
  ];

  const subscriptionPlans: PlatformSubscriptionPlan[] = [
    {
      id: 'plan_free',
      code: 'FREE',
      name: 'Standard Free',
      priceMonthly: 0,
      durationDays: 30,
      deliveryDiscountPct: 0,
      dispatchPriority: false,
      maxListings: 5,
      benefits: ['Standard dispatch queue', 'Up to 5 active marketplace listings', 'UPI / Card checkout'],
      isActive: true,
    },
    {
      id: 'plan_basic',
      code: 'BASIC',
      name: 'Portex Basic Mover',
      priceMonthly: 49,
      durationDays: 30,
      deliveryDiscountPct: 5,
      dispatchPriority: false,
      maxListings: 20,
      benefits: ['5% off CargoMove fleet delivery fares', 'Up to 20 TradeSquare listings', 'Priority support desk'],
      isActive: true,
    },
    {
      id: 'plan_elite',
      code: 'ELITE_BUYER',
      name: 'Elite Buyer Club',
      priceMonthly: 99,
      durationDays: 30,
      deliveryDiscountPct: 15,
      dispatchPriority: true,
      maxListings: 100,
      benefits: [
        '15% discount on all CargoMove vehicle bookings',
        'Priority driver radar matching',
        'Zero TradeSquare escrow convenience fee',
        'Extended 72-hr inspection window',
      ],
      isActive: true,
    },
  ];

  const futureCouponIso = new Date(Date.now() + 90 * 86400 * 1000).toISOString();

  const coupons: PlatformCoupon[] = [
    {
      id: 'cpn_1',
      code: 'PORTEX50',
      description: 'Flat ₹50 off on CargoMove vehicle bookings above ₹200',
      discountType: 'FLAT',
      discountValue: 50,
      minOrderAmount: 200,
      usageLimit: 500,
      usedCount: 14,
      expiresAt: futureCouponIso,
      isActive: true,
    },
    {
      id: 'cpn_2',
      code: 'ELITE20',
      description: '20% off (up to ₹150) on commercial & mini truck bookings',
      discountType: 'PERCENT',
      discountValue: 20,
      maxDiscount: 150,
      minOrderAmount: 300,
      usageLimit: 250,
      usedCount: 9,
      expiresAt: futureCouponIso,
      eligibleVehicleTypes: ['THREE_WHEELER_AUTO', 'TATA_ACE_MINI_TRUCK', 'PICKUP_8FT', 'EICHER_14FT'],
      isActive: true,
    },
  ];

  const deliveries: PlatformDeliveryRecord[] = [
    {
      id: 'del-active-101',
      trackingNumber: 'PRTX-88219-LKO',
      customerId: 'usr_buyer_99',
      customerName: 'Krishna Verma',
      customerPhone: '+91 98765 43210',
      driverId: 'usr_drv_imran',
      driverName: 'Mohd. Imran Khan',
      driverPhone: '+91 94150 99999',
      driverAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      driverVehicleNo: 'UP32 EZ 4912',
      driverRating: 4.95,
      driverLat: 26.8548,
      driverLng: 80.9462,
      driverHeading: 18,
      driverSpeedKmph: 26,
      vehicleType: 'TATA_ACE_MINI_TRUCK',
      vehicleName: 'Tata Ace (Chota Hathi / Gold CNG)',
      status: 'IN_TRANSIT',
      pickup: {
        address: 'Shop 14, Hazratganj Central Hub, Lucknow, UP 226001',
        city: 'Lucknow',
        contactName: 'Priya Patel',
        contactPhone: '+91 97654 32109',
        lat: 26.8467,
        lng: 80.9462,
      },
      drop: {
        address: 'E-3/776, Sector-I Aliganj, Lucknow, UP 226024',
        city: 'Lucknow',
        contactName: 'Krishna Verma',
        contactPhone: '+91 98765 43210',
        lat: 26.8854,
        lng: 80.9452,
      },
      stops: [
        {
          id: 'stop-1',
          stopOrder: 0,
          stopType: 'PICKUP',
          address: 'Shop 14, Hazratganj Central Hub, Lucknow, UP 226001',
          lat: 26.8467,
          lng: 80.9462,
          contactName: 'Priya Patel',
          contactPhone: '+91 97654 32109',
        },
        {
          id: 'stop-2',
          stopOrder: 1,
          stopType: 'DROP',
          address: 'E-3/776, Sector-I Aliganj, Lucknow, UP 226024',
          lat: 26.8854,
          lng: 80.9452,
          contactName: 'Krishna Verma',
          contactPhone: '+91 98765 43210',
        },
      ],
      packageType: 'High Value Electronics (MacBook Pro)',
      packageCategory: 'Electronics & Fragile Goods',
      packageWeightKg: 6.5,
      dimensions: '45 x 35 x 18 cm',
      parcelPhotos: [],
      specialInstructions: 'Keep dry. Call receiver 5 mins prior to reaching Gate 2.',
      needLoadingHelper: true,
      distanceKm: 5.3,
      durationMins: 20,
      routeSource: 'OLA_MAPS',
      pricing: {
        baseFare: 220,
        distanceFare: 95.4,
        weightSurcharge: 0,
        loadingCharge: 120,
        waitingCharge: 0,
        multiStopCharge: 0,
        tollCharge: 0,
        peakSurcharge: 0,
        membershipDiscount: 0,
        promoDiscount: 0,
        subtotal: 435.4,
        gstPercent: 18,
        gstAmount: 78.37,
        totalAmount: 513.77,
        driverEarning: 380.98,
        platformCommission: 54.42,
        estimatedEtaMins: 20,
        driverArrivalMins: 6,
      },
      paymentMethod: 'RAZORPAY_UPI',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 12,
      dispatchAttempts: 1,
      otps: {
        pickup: {
          otpType: 'PICKUP',
          otpHash: sha256('4921'),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: futureOtp,
          verifiedAt: nowIso,
          customerPreviewCode: '4921',
        },
        delivery: {
          otpType: 'DELIVERY',
          otpHash: sha256('8302'),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: futureOtp,
          customerPreviewCode: '8302',
        },
      },
      timeline: [
        { stage: 'BOOKING_CREATED', timestamp: nowIso, label: 'Booking Confirmed & Dispatched', completed: true },
        { stage: 'DRIVER_ASSIGNED', timestamp: nowIso, label: 'Driver Assigned (Mohd. Imran Khan)', completed: true },
        { stage: 'ITEM_PICKED_UP', timestamp: nowIso, label: 'Pickup OTP Verified & Loaded', completed: true },
        { stage: 'IN_TRANSIT', timestamp: nowIso, label: 'In Transit on Road Network', completed: true },
      ],
      locationHistory: [
        { lat: 26.8467, lng: 80.9462, heading: 0, speedKmph: 18, recordedAt: nowIso },
        { lat: 26.8548, lng: 80.9462, heading: 18, speedKmph: 26, recordedAt: nowIso },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'del-open-102',
      trackingNumber: 'PRTX-91402-LKO',
      customerId: 'usr_porter_01',
      customerName: 'Amit Sharma',
      customerPhone: '+91 98234 56780',
      vehicleType: 'TWO_WHEELER',
      vehicleName: '2-Wheeler Express Bike',
      status: 'SEARCHING_FOR_DRIVER',
      pickup: {
        address: 'Gomti Nagar Extension, Sector 4, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Amit Sharma',
        contactPhone: '+91 98234 56780',
        lat: 26.8351,
        lng: 81.0085,
      },
      drop: {
        address: 'Mahanagar Metro Gate 1, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Rohan Malhotra',
        contactPhone: '+91 98391 22019',
        lat: 26.8772,
        lng: 80.9583,
      },
      stops: [
        {
          id: 'stop-o1',
          stopOrder: 0,
          stopType: 'PICKUP',
          address: 'Gomti Nagar Extension, Sector 4, Lucknow, UP',
          lat: 26.8351,
          lng: 81.0085,
          contactName: 'Amit Sharma',
          contactPhone: '+91 98234 56780',
        },
        {
          id: 'stop-o2',
          stopOrder: 1,
          stopType: 'DROP',
          address: 'Mahanagar Metro Gate 1, Lucknow, UP',
          lat: 26.8772,
          lng: 80.9583,
          contactName: 'Rohan Malhotra',
          contactPhone: '+91 98391 22019',
        },
      ],
      packageType: 'Signed Commercial Documents & Tender File',
      packageCategory: 'Documents & Express',
      packageWeightKg: 1.5,
      dimensions: '35 x 25 x 5 cm',
      parcelPhotos: [],
      specialInstructions: 'Urgent legal envelope. Collect from security desk.',
      needLoadingHelper: false,
      distanceKm: 7.4,
      durationMins: 19,
      routeSource: 'OLA_MAPS',
      pricing: {
        baseFare: 45,
        distanceFare: 66.6,
        weightSurcharge: 0,
        loadingCharge: 0,
        waitingCharge: 0,
        multiStopCharge: 0,
        tollCharge: 0,
        peakSurcharge: 0,
        membershipDiscount: 0,
        promoDiscount: 0,
        subtotal: 111.6,
        gstPercent: 18,
        gstAmount: 20.09,
        totalAmount: 131.69,
        driverEarning: 97.65,
        platformCommission: 13.95,
        estimatedEtaMins: 19,
        driverArrivalMins: 4,
      },
      paymentMethod: 'RAZORPAY_UPI',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 12,
      dispatchAttempts: 1,
      otps: {
        pickup: {
          otpType: 'PICKUP',
          otpHash: sha256('5519'),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: futureOtp,
          customerPreviewCode: '5519',
        },
        delivery: {
          otpType: 'DELIVERY',
          otpHash: sha256('7742'),
          attempts: 0,
          maxAttempts: 5,
          expiresAt: futureOtp,
          customerPreviewCode: '7742',
        },
      },
      timeline: [
        { stage: 'BOOKING_CREATED', timestamp: nowIso, label: 'Booking Confirmed', completed: true },
        { stage: 'SEARCHING_FOR_DRIVER', timestamp: nowIso, label: 'Broadcasting to Nearby 2-Wheelers', completed: true },
      ],
      locationHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const dispatchOffers: DeliveryAssignmentOffer[] = [
    {
      id: 'off_seed_1',
      deliveryId: 'del-open-102',
      driverId: 'usr_drv_bike',
      driverName: 'Sanjay Yadav',
      status: 'OFFERED',
      distanceKm: 3.1,
      offeredFare: 97.65,
      expiresAt: futureOtp,
      createdAt: nowIso,
    },
  ];

  const listings: PlatformListingRecord[] = INITIAL_LISTINGS.map(l => ({
    id: l.id,
    title: l.title,
    description: l.description,
    price: l.price,
    originalPrice: l.originalPrice,
    condition: l.condition,
    category: l.category,
    subCategory: l.subCategory,
    images: l.images,
    sellerId: l.sellerId === 'sel-1' ? 'usr_seller_02' : l.sellerId,
    sellerName: l.sellerName,
    sellerAvatar: l.sellerAvatar,
    sellerRating: l.sellerRating,
    sellerIsVerified: l.sellerIsVerified,
    sellerPhone: l.sellerPhone,
    location: l.location,
    weightKg: l.weightKg,
    dimensions: l.dimensions,
    eligibleForDelivery: (l as any).eligibleForDelivery !== false,
    recommendedVehicle: l.recommendedVehicle || 'TATA_ACE_MINI_TRUCK',
    status: l.status === 'ACTIVE' ? 'ACTIVE' : 'ACTIVE',
    verificationStatus: l.verificationStatus || 'APPROVED',
    isFeatured: l.isFeatured || false,
    views: l.views || 0,
    likes: l.likes || 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const settings: PlatformBusinessSettings = {
    legalName: 'MANGO TECH ENTERPRISES',
    tradeName: 'M/S MANGO TECH ENTERPRISES',
    gstin: '09ABRFM9138P1Z3',
    principalAddress: 'E-3/776, SECTOR-I ALIGANJ, LUCKNOW, Lucknow, Uttar Pradesh, 226024',
    grievanceOfficerName: 'Rajeshwari Tiwari (Compliance & Grievance Officer)',
    grievanceOfficerEmail: 'grievance@portexlogistics.in',
    grievanceOfficerPhone: '+91 80099 24001',
    platformFeePercent: 2.0,
    deliveryCommissionPercent: 12.5,
    gstRatePercent: 18.0,
    defaultDispatchRadiusKm: 10,
    maxDispatchRadiusKm: 30,
    multiStopFeePerStop: 35,
    waitingFreeMinutes: 10,
    pricingVersion: 1,
    cancellationFeeAmount: 50,
    freeCancelWindowMinutes: 5,
    referralBonusPoints: 100,
    referralRewardInr: 75,
    nightSurchargePercent: 10,
    nightHoursEnabled: false,
  };

  const businessAccounts: BusinessAccountRecord[] = [
    {
      id: 'biz_sharma_01',
      ownerUserId: 'usr_porter_01',
      companyName: 'Sharma Electronics & Trade Distribution',
      gstin: '09AAECS1429B1Z2',
      billingEmail: 'billing@sharmalogistics.in',
      billingAddress: 'Plot 24, Amausi Industrial Estate, Lucknow 226008',
      creditLimit: 150000,
      usedCredit: 24800,
      billingCycle: 'MONTHLY',
      docks: [
        {
          id: 'dock_1',
          name: 'Amausi Central Warehouse',
          address: 'Plot 24, Amausi Industrial Estate, Lucknow',
          city: 'Lucknow',
          lat: 26.7606,
          lng: 80.8893,
          contactName: 'Ramesh Tiwari',
          contactPhone: '+91 98234 56781',
        },
        {
          id: 'dock_2',
          name: 'Hazratganj Retail Hub',
          address: 'Shop 14, Hazratganj Main Market, Lucknow',
          city: 'Lucknow',
          lat: 26.8467,
          lng: 80.9462,
          contactName: 'Amit Sharma',
          contactPhone: '+91 98234 56780',
        },
      ],
      teamMembers: [
        {
          id: 'tm_1',
          name: 'Amit Sharma',
          email: 'amit.sharma@sharmalogistics.in',
          role: 'OWNER',
          addedAt: nowIso,
        },
        {
          id: 'tm_2',
          name: 'Ramesh Tiwari',
          email: 'dispatch@sharmalogistics.in',
          role: 'DISPATCHER',
          addedAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const recurringBookings: RecurringBookingRecord[] = [
    {
      id: 'rec_1',
      userId: 'usr_porter_01',
      businessAccountId: 'biz_sharma_01',
      title: 'Daily Morning Hub Replenishment',
      frequency: 'DAILY',
      vehicleType: 'TATA_ACE_MINI_TRUCK',
      pickup: {
        address: 'Plot 24, Amausi Industrial Estate, Lucknow',
        city: 'Lucknow',
        contactName: 'Ramesh Tiwari',
        contactPhone: '+91 98234 56781',
        lat: 26.7606,
        lng: 80.8893,
      },
      drop: {
        address: 'Shop 14, Hazratganj Main Market, Lucknow',
        city: 'Lucknow',
        contactName: 'Amit Sharma',
        contactPhone: '+91 98234 56780',
        lat: 26.8467,
        lng: 80.9462,
      },
      packageType: 'Packed Electronics Crates',
      packageCategory: 'Commercial Goods',
      packageWeightKg: 280,
      isActive: true,
      nextRunAt: new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
      totalRuns: 6,
      createdAt: nowIso,
    },
  ];

  const enterpriseApiKeys: EnterpriseApiKeyRecord[] = [
    {
      id: 'eak_1',
      userId: 'usr_porter_01',
      businessAccountId: 'biz_sharma_01',
      name: 'ERP Production Dispatch Key',
      keyHash: sha256('prtx_ent_demo_key_2026'),
      keyPrefix: 'prtx_ent_demo...',
      rawKeyPreview: 'prtx_ent_demo_key_2026',
      webhookUrl: 'https://portex-theta.vercel.app/api/enterprise/v1/bookings',
      isActive: true,
      usageCount: 42,
      rateLimitPerMin: 120,
      createdAt: nowIso,
    },
  ];

  const referralTransactions: ReferralTransactionRecord[] = [
    {
      id: 'ref_seed_1',
      referrerUserId: 'usr_buyer_99',
      referredUserId: 'usr_porter_01',
      referredUserName: 'Amit Sharma',
      referralCode: 'KRISH99',
      rewardInr: 75,
      pointsAwarded: 100,
      status: 'CREDITED',
      createdAt: nowIso,
    },
  ];

  const withdrawalRequests: WithdrawalRequestRecord[] = [
    {
      id: 'wd_seed_1',
      driverId: 'usr_drv_imran',
      driverName: 'Mohd. Imran Khan',
      amount: 4250,
      bankAccountNo: '391000249102',
      bankIfsc: 'SBIN0004120',
      status: 'COMPLETED',
      referenceId: 'IMPS-99481024',
      createdAt: nowIso,
      processedAt: nowIso,
    },
  ];

  return {
    users,
    sessions: [],
    authOtps: [],
    passwordResets: [],
    addresses: [
      {
        id: 'addr_1',
        userId: 'usr_buyer_99',
        tag: 'Home',
        line1: 'E-3/776, Sector-I Aliganj',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226024',
        lat: 26.8854,
        lng: 80.9452,
        contactName: 'Krishna Verma',
        contactPhone: '+91 98765 43210',
        isDefault: true,
      },
      {
        id: 'addr_2',
        userId: 'usr_buyer_99',
        tag: 'Warehouse / Office',
        line1: 'Gomti Nagar Extension, Sector 4',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226010',
        lat: 26.8351,
        lng: 81.0085,
        contactName: 'Krishna Verma',
        contactPhone: '+91 94150 99881',
        isDefault: false,
      },
    ],
    paymentMethods: [
      {
        id: 'pm_1',
        userId: 'usr_buyer_99',
        type: 'UPI',
        label: 'Primary HDFC UPI',
        maskedValue: 'krish****@okhdfcbank',
        providerTokenRef: 'tok_sandbox_upi_99',
        isDefault: true,
      },
    ],
    kycDocuments,
    drivers,
    sellers,
    vehicleCategories,
    serviceAreas,
    deliveries,
    dispatchOffers,
    listings,
    favorites: { usr_buyer_99: [] },
    orders: [],
    payments: [],
    refunds: [],
    payouts: [
      {
        id: 'pay_seed_1',
        driverId: 'usr_drv_imran',
        driverName: 'Mohd. Imran Khan',
        amount: 4250,
        bankAccount: 'SBIN ****9102',
        status: 'COMPLETED',
        referenceId: 'IMPS-99481024',
        createdAt: nowIso,
      },
    ],
    settlements: [],
    conversations: [
      {
        id: 'conv_seed_1',
        participant1Id: 'usr_buyer_99',
        participant2Id: 'usr_drv_imran',
        participant1Name: 'Krishna Verma',
        participant2Name: 'Mohd. Imran Khan',
        participant1Role: 'BUYER',
        participant2Role: 'DRIVER',
        participant1Avatar: users[0].avatarUrl,
        participant2Avatar: users[2].avatarUrl,
        deliveryId: 'del-active-101',
        listingTitle: 'Active Trip #PRTX-88219-LKO (MacBook Pro)',
        blockedByIds: [],
        reportedByIds: [],
        lastMessage: 'Picked up parcel safely from Hazratganj hub, en route to Aliganj.',
        unreadBy: { usr_buyer_99: 1 },
        updatedAt: nowIso,
      },
    ],
    messages: {
      conv_seed_1: [
        {
          id: 'msg_seed_1',
          conversationId: 'conv_seed_1',
          senderId: 'usr_drv_imran',
          senderName: 'Mohd. Imran Khan',
          content: 'Picked up parcel safely from Hazratganj hub, en route to Aliganj.',
          isRead: false,
          createdAt: nowIso,
        },
      ],
    },
    notifications: [
      {
        id: 'ntf_1',
        userId: 'usr_buyer_99',
        title: 'Driver In Transit — #PRTX-88219-LKO',
        message: 'Mohd. Imran Khan has picked up your parcel and is heading toward Aliganj.',
        channel: 'IN_APP',
        type: 'DELIVERY',
        actionUrl: '/tracking/del-active-101',
        isRead: false,
        providerStatus: 'DELIVERED',
        createdAt: nowIso,
      },
    ],
    subscriptionPlans,
    userSubscriptions: [
      {
        id: 'usub_1',
        userId: 'usr_buyer_99',
        planCode: 'FREE',
        planName: 'Standard Free',
        status: 'ACTIVE',
        pricePaid: 0,
        startsAt: nowIso,
        expiresAt: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
        autoRenew: true,
      },
    ],
    coupons,
    disputes: [],
    supportTickets: [],
    adminLogs: [
      {
        id: 'alog_1',
        adminId: 'usr_admin_01',
        adminName: 'Siddharth Rao (Ops Admin)',
        action: 'SYSTEM_SEED_INITIALIZED',
        module: 'PLATFORM',
        details: 'Initialized configurable vehicles, service areas, demo RBAC accounts, and dispatch engine.',
        createdAt: nowIso,
      },
    ],
    settings,
    processedWebhookIds: [],
    businessAccounts,
    recurringBookings,
    enterpriseApiKeys,
    referralTransactions,
    withdrawalRequests,
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __portex_platform_db: PlatformDatabase | undefined;
}

export function readPlatformDb(): PlatformDatabase {
  if (globalThis.__portex_platform_db) {
    return globalThis.__portex_platform_db;
  }

  const filePath = getStorageFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as PlatformDatabase;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.vehicleCategories)) {
        const defaults = createInitialDatabase();
        parsed.businessAccounts = Array.isArray(parsed.businessAccounts) ? parsed.businessAccounts : defaults.businessAccounts;
        parsed.recurringBookings = Array.isArray(parsed.recurringBookings) ? parsed.recurringBookings : defaults.recurringBookings;
        parsed.enterpriseApiKeys = Array.isArray(parsed.enterpriseApiKeys) ? parsed.enterpriseApiKeys : defaults.enterpriseApiKeys;
        parsed.referralTransactions = Array.isArray(parsed.referralTransactions) ? parsed.referralTransactions : defaults.referralTransactions;
        parsed.withdrawalRequests = Array.isArray(parsed.withdrawalRequests) ? parsed.withdrawalRequests : defaults.withdrawalRequests;
        parsed.settings = { ...defaults.settings, ...(parsed.settings || {}) };
        parsed.users = parsed.users.map((u, idx) => ({
          ...u,
          loyaltyPoints: typeof u.loyaltyPoints === 'number' ? u.loyaltyPoints : 0,
          referralCode: u.referralCode || `PRTX${idx + 100}`,
        }));
        parsed.coupons = (parsed.coupons || []).map((c) => ({
          ...c,
          usedCount: typeof c.usedCount === 'number' ? c.usedCount : 0,
        }));
        parsed.serviceAreas = (parsed.serviceAreas || []).map((a) => ({
          ...a,
          enabledServices: Array.isArray(a.enabledServices)
            ? a.enabledServices
            : defaults.serviceAreas[0]?.enabledServices || [],
        }));
        globalThis.__portex_platform_db = parsed;
        return parsed;
      }
    }
  } catch (err) {
    console.error('[PORTEX DB] Failed loading persisted JSON store:', err);
  }

  const fresh = createInitialDatabase();
  globalThis.__portex_platform_db = fresh;
  writePlatformDb(fresh);
  return fresh;
}

export function writePlatformDb(db: PlatformDatabase): void {
  globalThis.__portex_platform_db = db;
  try {
    const filePath = getStorageFilePath();
    fs.writeFileSync(filePath, JSON.stringify(db, null, 2), 'utf-8');
  } catch (err) {
    console.error('[PORTEX DB] Failed writing persisted JSON store:', err);
  }
}

export function mutatePlatformDb<T>(mutator: (db: PlatformDatabase) => T): T {
  const db = readPlatformDb();
  const result = mutator(db);
  writePlatformDb(db);
  return result;
}
