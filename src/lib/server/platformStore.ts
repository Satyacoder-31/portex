import fs from 'fs';
import path from 'path';
import os from 'os';
import { Pool } from 'pg';
import { get as blobGet, put as blobPut } from '@vercel/blob';
import {
  AdminVerificationLogRecord,
  AuthOtpRecord,
  BusinessAccountRecord,
  BuyerProfileRecord,
  DeliveryAssignmentOffer,
  DriverEarningRecord,
  DriverPartnerRecord,
  DriverVehicleRecord,
  EnterpriseApiKeyRecord,
  KycApprovalStatus,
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
  WalletTransactionRecord,
  WithdrawalRequestRecord,
} from './platformTypes';
import type { DeliveryVehicleType } from '@/types';
import { hashPassword, sha256 } from './cryptoUtils';
import { INITIAL_LISTINGS } from '@/lib/data/mockData';

export const DEFAULT_VEHICLE_DIMENSIONS_CM: Record<
  DeliveryVehicleType,
  { maxLengthCm: number; maxWidthCm: number; maxHeightCm: number }
> = {
  TWO_WHEELER: { maxLengthCm: 45, maxWidthCm: 40, maxHeightCm: 40 },
  THREE_WHEELER_AUTO: { maxLengthCm: 168, maxWidthCm: 122, maxHeightCm: 122 },
  ELECTRIC_CARGO: { maxLengthCm: 177, maxWidthCm: 122, maxHeightCm: 128 },
  TATA_ACE_MINI_TRUCK: { maxLengthCm: 220, maxWidthCm: 146, maxHeightCm: 137 },
  PICKUP_8FT: { maxLengthCm: 259, maxWidthCm: 152, maxHeightCm: 146 },
  TEMPO_CLOSED: { maxLengthCm: 274, maxWidthCm: 158, maxHeightCm: 158 },
  EICHER_14FT: { maxLengthCm: 427, maxWidthCm: 198, maxHeightCm: 198 },
};

export function normalizePlatformDatabase(db: PlatformDatabase): PlatformDatabase {
  const nowIso = new Date().toISOString();
  db.driverEarnings = Array.isArray(db.driverEarnings) ? db.driverEarnings : [];
  db.walletTransactions = Array.isArray(db.walletTransactions) ? db.walletTransactions : [];
  db.verificationLogs = Array.isArray(db.verificationLogs) ? db.verificationLogs : [];

  db.vehicleCategories = (db.vehicleCategories || []).map(v => {
    const dims = DEFAULT_VEHICLE_DIMENSIONS_CM[v.type] || { maxLengthCm: 150, maxWidthCm: 120, maxHeightCm: 120 };
    return {
      ...v,
      maxLengthCm: v.maxLengthCm || dims.maxLengthCm,
      maxWidthCm: v.maxWidthCm || dims.maxWidthCm,
      maxHeightCm: v.maxHeightCm || dims.maxHeightCm,
    };
  });

  db.drivers = (db.drivers || []).map(drv => {
    const cat = db.vehicleCategories.find(c => c.type === drv.vehicleType);
    const dims = DEFAULT_VEHICLE_DIMENSIONS_CM[drv.vehicleType] || { maxLengthCm: 150, maxWidthCm: 120, maxHeightCm: 120 };
    const existingVehicles = Array.isArray(drv.vehicles) && drv.vehicles.length > 0
      ? drv.vehicles
      : [
          {
            id: `veh_${drv.id}_primary`,
            driverId: drv.userId,
            vehicleType: drv.vehicleType,
            vehicleModel: drv.vehicleModel,
            regNumber: drv.vehicleRegNumber,
            maxPayloadKg: drv.maxPayloadKg,
            maxLengthCm: cat?.maxLengthCm || dims.maxLengthCm,
            maxWidthCm: cat?.maxWidthCm || dims.maxWidthCm,
            maxHeightCm: cat?.maxHeightCm || dims.maxHeightCm,
            dimensionsLabel: cat?.dimensionsLabel || `${dims.maxLengthCm} x ${dims.maxWidthCm} x ${dims.maxHeightCm} cm`,
            vehiclePhotos: drv.vehiclePhotos || [],
            rcNumber: drv.rcNumber,
            insuranceNumber: drv.insuranceNumber,
            fitnessCertNo: drv.fitnessCertNo,
            pollutionCertNo: drv.pollutionCertNo,
            kycStatus: drv.kycStatus,
            reviewedAt: drv.approvedAt,
            isActive: true,
            createdAt: drv.updatedAt || nowIso,
            updatedAt: drv.updatedAt || nowIso,
          } satisfies DriverVehicleRecord,
        ];
    return {
      ...drv,
      activeVehicleId: drv.activeVehicleId || existingVehicles[0]?.id,
      vehicles: existingVehicles,
    };
  });

  db.orders = (db.orders || []).map(o => ({
    ...o,
    fulfillmentMode: o.fulfillmentMode || (o.deliveryId ? 'PORTER_DELIVERY' : 'SELF_PICKUP'),
  }));

  const dedupeById = <T extends { id: string }>(arr: T[]): T[] => {
    const seen = new Set<string>();
    const out: T[] = [];
    for (const item of arr) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  };
  const dedupeNearDuplicateListings = (items: PlatformListingRecord[]): PlatformListingRecord[] => {
    const out: PlatformListingRecord[] = [];
    const seenFingerprints = new Map<string, number[]>();
    for (const item of items) {
      const createdMs = Date.parse(item.createdAt || '');
      const fp = JSON.stringify([
        item.sellerId,
        String(item.title || '').trim(),
        Number(item.price),
        String(item.category || ''),
        String(item.description || '').trim(),
        item.images || [],
      ]);
      const timestamps = seenFingerprints.get(fp);
      if (
        Number.isFinite(createdMs) &&
        timestamps &&
        timestamps.some(ts => Math.abs(ts - createdMs) <= 60_000)
      ) {
        continue;
      }
      if (Number.isFinite(createdMs)) {
        if (timestamps) timestamps.push(createdMs);
        else seenFingerprints.set(fp, [createdMs]);
      }
      out.push(item);
    }
    return out;
  };
  db.users = dedupeById(db.users || []);
  db.drivers = dedupeById(db.drivers || []);
  db.sellers = dedupeById(db.sellers || []);
  db.buyerProfiles = dedupeById(db.buyerProfiles || []);
  db.businessAccounts = dedupeById(
    (db.businessAccounts || []).map(b => ({
      ...b,
      verificationStatus: b.verificationStatus || 'APPROVED',
      bulkPurchasingEnabled: b.bulkPurchasingEnabled ?? true,
      bulkSellingEnabled: b.bulkSellingEnabled ?? false,
      enquiries: Array.isArray(b.enquiries) ? b.enquiries : [],
    }))
  );
  db.deliveries = dedupeById(db.deliveries || []);
  db.listings = dedupeNearDuplicateListings(dedupeById(db.listings || []));

  // Non-destructive unified account migration: preserve existing Buyer & Seller records while linking roles via userId
  const buyerUserIds = new Set(db.buyerProfiles.map(b => b.userId));
  const sellerUserIds = new Set(db.sellers.map(s => s.userId));
  for (const usr of db.users) {
    const roles = new Set<PlatformUserRecord['role']>(
      Array.isArray(usr.enabledRoles) && usr.enabledRoles.length > 0 ? usr.enabledRoles : [usr.role]
    );
    roles.add(usr.role);
    if (usr.id === 'usr_seller_02') roles.add('BUYER');
    if (buyerUserIds.has(usr.id)) roles.add('BUYER');
    if (sellerUserIds.has(usr.id)) roles.add('SELLER');
    usr.enabledRoles = Array.from(roles);

    if (roles.has('BUYER') && !buyerUserIds.has(usr.id)) {
      db.buyerProfiles.push({
        id: `byr_${usr.id}`,
        userId: usr.id,
        displayName: usr.fullName,
        profilePhotoUrl: usr.avatarUrl,
        contactEmail: usr.email,
        contactPhone: usr.phone,
        city: usr.city,
        preferredPayment: 'UPI',
        savedProductIds: Array.isArray(db.favorites?.[usr.id]) ? db.favorites[usr.id] : [],
        createdAt: usr.createdAt || nowIso,
        updatedAt: nowIso,
      });
      buyerUserIds.add(usr.id);
    }
  }

  return db;
}

/**
 * Guarantees every DRIVER/SELLER user has a reviewable partner profile with KYC documents.
 * Google sign-ups and legacy accounts could previously exist as bare user rows, which made
 * them invisible on the Operations Admin KYC desks.
 */
export function reconcilePartnerProfiles(db: PlatformDatabase): {
  createdDrivers: number;
  createdSellers: number;
  createdDocs: number;
  updatedDocs: number;
} {
  const nowIso = new Date().toISOString();
  let createdDrivers = 0;
  let createdSellers = 0;
  let createdDocs = 0;
  let updatedDocs = 0;

  const ensureDoc = (userId: string, docType: string, docNumber: string, status: KycApprovalStatus) => {
    const existing = db.kycDocuments.find(k => k.userId === userId && k.docType === docType);
    if (existing) {
      // Placeholder rows (no uploaded file) always mirror the partner's current review state
      if (!existing.fileUrl && existing.status !== status) {
        existing.status = status;
        updatedDocs += 1;
      }
      return;
    }
    db.kycDocuments.unshift({
      id: `kyc_${Date.now()}_${docType}_${Math.random().toString(36).slice(2, 5)}`,
      userId,
      docType,
      docNumber,
      fileUrl: '',
      status,
      createdAt: nowIso,
    });
    createdDocs += 1;
  };

  for (const usr of db.users) {
    if (usr.role === 'DRIVER' && !db.drivers.some(d => d.userId === usr.id)) {
      const cat = db.vehicleCategories.find(v => v.type === 'TATA_ACE_MINI_TRUCK');
      db.drivers.unshift({
        id: `drv_${usr.id}`,
        userId: usr.id,
        fullName: usr.fullName,
        phone: usr.phone,
        email: usr.email,
        avatarUrl: usr.avatarUrl,
        isOnline: false,
        isOnDuty: false,
        currentLat: 26.8467,
        currentLng: 80.9462,
        currentHeading: 0,
        currentSpeedKmph: 0,
        rating: 5.0,
        totalTrips: 0,
        kycStatus: 'PENDING_REVIEW',
        vehicleType: 'TATA_ACE_MINI_TRUCK',
        vehicleModel: 'Vehicle details pending',
        vehicleRegNumber: 'PENDING-RC',
        maxPayloadKg: cat?.maxPayloadKg || 750,
        aadhaarMasked: 'XXXX-XXXX-0000',
        panNumber: 'PENDING',
        drivingLicense: 'PENDING',
        rcNumber: 'PENDING-RC',
        insuranceNumber: 'PENDING-INS',
        fitnessCertNo: 'PENDING-FIT',
        pollutionCertNo: 'PENDING-PUC',
        bankAccountNo: '',
        bankIfsc: '',
        emergencyContact: '',
        preferredArea: usr.city,
        totalEarnings: 0,
        incentivesEarned: 0,
        commissionPaid: 0,
        updatedAt: nowIso,
      });
      createdDrivers += 1;
    }

    if (usr.role === 'SELLER' && !db.sellers.some(s => s.userId === usr.id)) {
      db.sellers.unshift({
        id: `sel_${usr.id}`,
        userId: usr.id,
        storeName: usr.businessName || `${usr.fullName}'s Store`,
        badgeType: 'PENDING_KYC_SELLER',
        kycStatus: 'PENDING_REVIEW',
        panNumber: 'PENDING',
        gstin: usr.gstin,
        bankAccountNo: '',
        bankIfsc: '',
        upiId: '',
        totalSalesCount: 0,
        totalRevenue: 0,
        responseRate: 100,
        trustScore: 85,
      });
      createdSellers += 1;
    }
  }

  for (const drv of db.drivers) {
    ensureDoc(drv.userId, 'AADHAAR', drv.aadhaarMasked, drv.kycStatus);
    ensureDoc(drv.userId, 'PAN', drv.panNumber, drv.kycStatus);
    ensureDoc(drv.userId, 'DRIVING_LICENCE', drv.drivingLicense, drv.kycStatus);
    ensureDoc(drv.userId, 'VEHICLE_RC', drv.rcNumber, drv.kycStatus);
  }

  for (const sel of db.sellers) {
    ensureDoc(sel.userId, 'SELLER_PAN', sel.panNumber, sel.kycStatus);
    ensureDoc(sel.userId, 'SELLER_BANK', sel.bankAccountNo || 'PENDING', sel.kycStatus);
  }

  return { createdDrivers, createdSellers, createdDocs, updatedDocs };
}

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
  buyerProfiles: BuyerProfileRecord[];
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
  walletTransactions: WalletTransactionRecord[];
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
  driverPayouts?: PlatformPayoutRecord[];
  driverEarnings: DriverEarningRecord[];
  verificationLogs: AdminVerificationLogRecord[];
  withdrawalRequests: WithdrawalRequestRecord[];
  recoveredListingsRestoredV1?: boolean;
  categoryListingsSeededV2?: boolean;
}

function getStorageFilePath(): string {
  // Use workspace .portex-db locally if writable, fallback to os.tmpdir() on read-only serverless hosts
  try {
    const localDir = path.join(process.cwd(), '.portex-db');
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    const probe = path.join(localDir, '.write-probe');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return path.join(localDir, 'platform-db.json');
  } catch {}
  try {
    return path.join(os.tmpdir(), 'portex_enterprise_db_v4.json');
  } catch {}
  return '/tmp/portex_enterprise_db_v4.json';
}

let initialDbCache: PlatformDatabase | null = null;

function getInitialDatabaseDefaults(): PlatformDatabase {
  if (!initialDbCache) initialDbCache = createInitialDatabase();
  return initialDbCache;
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
      enabledRoles: ['SELLER', 'BUYER'],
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
      id: 'usr_drv_bike_west',
      email: 'ramesh.bike@portexlogistics.in',
      phone: '+91 94150 55101',
      fullName: 'Ramesh Verma',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 2450,
      loyaltyPoints: 80,
      referralCode: 'RAMESH21',
      isSuspended: false,
      notifPrefs: { sms: true, email: false, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_auto',
      email: 'dinesh.auto@portexlogistics.in',
      phone: '+91 94150 66201',
      fullName: 'Dinesh Maurya',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 4120,
      loyaltyPoints: 140,
      referralCode: 'DINESH33',
      isSuspended: false,
      notifPrefs: { sms: true, email: false, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_ev',
      email: 'deepak.ev@portexlogistics.in',
      phone: '+91 94150 66302',
      fullName: 'Deepak Nishad',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 3890,
      loyaltyPoints: 125,
      referralCode: 'DEEPAK51',
      isSuspended: false,
      notifPrefs: { sms: true, email: false, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_ace_2',
      email: 'suresh.ace@portexlogistics.in',
      phone: '+91 94150 66403',
      fullName: 'Suresh Tiwari',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 7210,
      loyaltyPoints: 230,
      referralCode: 'SURESH77',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_pickup',
      email: 'harish.pickup@portexlogistics.in',
      phone: '+91 94150 66504',
      fullName: 'Harish Chauhan',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 8950,
      loyaltyPoints: 260,
      referralCode: 'HARISH64',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_tempo',
      email: 'pankaj.tempo@portexlogistics.in',
      phone: '+91 94150 66605',
      fullName: 'Pankaj Verma',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 11200,
      loyaltyPoints: 310,
      referralCode: 'PANKAJ91',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_eicher',
      email: 'mahendra.eicher@portexlogistics.in',
      phone: '+91 94150 66706',
      fullName: 'Mahendra Pratap',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 18400,
      loyaltyPoints: 490,
      referralCode: 'MAHENDRA14',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_auto_2',
      email: 'arvind.auto@portexlogistics.in',
      phone: '+91 94150 66212',
      fullName: 'Arvind Kashyap',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 3100,
      loyaltyPoints: 105,
      referralCode: 'ARVIND39',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_pickup_2',
      email: 'manoj.pickup@portexlogistics.in',
      phone: '+91 94150 66514',
      fullName: 'Manoj Yadav',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 5400,
      loyaltyPoints: 185,
      referralCode: 'MANOJ71',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
      createdAt: nowIso,
    },
    {
      id: 'usr_drv_eicher_2',
      email: 'balwant.eicher@portexlogistics.in',
      phone: '+91 94150 66716',
      fullName: 'Balwant Singh',
      passwordHash: demoUserPwdHash,
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      role: 'DRIVER',
      city: 'Lucknow',
      isVerified: true,
      phoneVerified: true,
      emailVerified: true,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 14200,
      loyaltyPoints: 340,
      referralCode: 'BALWANT19',
      isSuspended: false,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: true },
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
      id: 'drv_ramesh_bike',
      userId: 'usr_drv_bike_west',
      fullName: 'Ramesh Verma',
      phone: '+91 94150 55101',
      email: 'ramesh.bike@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8421,
      currentLng: 80.9964,
      currentHeading: 85,
      currentSpeedKmph: 31,
      rating: 4.91,
      totalTrips: 118,
      kycStatus: 'APPROVED',
      vehicleType: 'TWO_WHEELER',
      vehicleModel: 'Bajaj CT 125X Courier',
      vehicleRegNumber: 'UP32 BK 2109',
      maxPayloadKg: 20,
      aadhaarMasked: 'XXXX-XXXX-2109',
      panNumber: 'CRKPV2109L',
      drivingLicense: 'UP32 20200021094',
      rcNumber: 'RC-UP32BK2109',
      insuranceNumber: 'HDFC-POL-21094',
      fitnessCertNo: 'FIT-UP32-2027-210',
      pollutionCertNo: 'PUC-UP32-21099',
      bankAccountNo: '501002109884',
      bankIfsc: 'HDFC0001024',
      emergencyContact: '+91 94150 55100',
      preferredArea: 'Gomti Nagar Extension & Mahanagar',
      residentialAddress: '214 Patrakarpuram, Gomti Nagar, Lucknow 226010',
      vehiclePhotos: ['https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 24500,
      incentivesEarned: 1200,
      commissionPaid: 3060,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_dinesh_auto',
      userId: 'usr_drv_auto',
      fullName: 'Dinesh Maurya',
      phone: '+91 94150 66201',
      email: 'dinesh.auto@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8682,
      currentLng: 80.9315,
      currentHeading: 150,
      currentSpeedKmph: 24,
      rating: 4.86,
      totalTrips: 164,
      kycStatus: 'APPROVED',
      vehicleType: 'THREE_WHEELER_AUTO',
      vehicleModel: 'Bajaj Maxima Z Cargo',
      vehicleRegNumber: 'UP32 CT 3318',
      maxPayloadKg: 400,
      aadhaarMasked: 'XXXX-XXXX-3318',
      panNumber: 'DKMPM3318B',
      drivingLicense: 'UP32 20180033185',
      rcNumber: 'RC-UP32CT3318',
      insuranceNumber: 'BAJAJ-POL-33185',
      fitnessCertNo: 'FIT-UP32-2027-331',
      pollutionCertNo: 'PUC-UP32-33180',
      bankAccountNo: '391003318400',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 66200',
      preferredArea: 'Alambagh, Charbagh & Hazratganj',
      residentialAddress: '45 Subhash Nagar, Alambagh, Lucknow 226005',
      vehiclePhotos: ['https://images.unsplash.com/photo-1617814076367-b759c7d7e738?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 41200,
      incentivesEarned: 1900,
      commissionPaid: 5150,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_deepak_ev',
      userId: 'usr_drv_ev',
      fullName: 'Deepak Nishad',
      phone: '+91 94150 66302',
      email: 'deepak.ev@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8245,
      currentLng: 80.9381,
      currentHeading: 64,
      currentSpeedKmph: 27,
      rating: 4.92,
      totalTrips: 112,
      kycStatus: 'APPROVED',
      vehicleType: 'ELECTRIC_CARGO',
      vehicleModel: 'Mahindra Treo Zor EV',
      vehicleRegNumber: 'UP32 EV 5102',
      maxPayloadKg: 500,
      aadhaarMasked: 'XXXX-XXXX-5102',
      panNumber: 'ENSPN5102C',
      drivingLicense: 'UP32 20220051024',
      rcNumber: 'RC-UP32EV5102',
      insuranceNumber: 'ICICI-POL-51024',
      fitnessCertNo: 'FIT-UP32-2027-510',
      pollutionCertNo: 'EV-EXEMPT',
      bankAccountNo: '501005102991',
      bankIfsc: 'HDFC0001024',
      emergencyContact: '+91 94150 66300',
      preferredArea: 'Chinhat, Gomti Nagar & Amausi',
      residentialAddress: '19 Kamta Chauraha, Lucknow 226028',
      vehiclePhotos: ['https://images.unsplash.com/photo-1593941707882-a5bba14938c7?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 38900,
      incentivesEarned: 1650,
      commissionPaid: 4862,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_suresh_ace2',
      userId: 'usr_drv_ace_2',
      fullName: 'Suresh Tiwari',
      phone: '+91 94150 66403',
      email: 'suresh.ace@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8191,
      currentLng: 80.9124,
      currentHeading: 10,
      currentSpeedKmph: 25,
      rating: 4.89,
      totalTrips: 185,
      kycStatus: 'APPROVED',
      vehicleType: 'TATA_ACE_MINI_TRUCK',
      vehicleModel: 'Tata Ace HT Gold',
      vehicleRegNumber: 'UP32 HT 7741',
      maxPayloadKg: 750,
      aadhaarMasked: 'XXXX-XXXX-7741',
      panNumber: 'FKTPT7741D',
      drivingLicense: 'UP32 20170077411',
      rcNumber: 'RC-UP32HT7741',
      insuranceNumber: 'NEWIND-77410',
      fitnessCertNo: 'FIT-UP32-2027-774',
      pollutionCertNo: 'PUC-UP32-77410',
      bankAccountNo: '391007741220',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 66400',
      preferredArea: 'Transport Nagar, Amausi & Ashiyana',
      residentialAddress: 'Sector D, LDA Colony Kanpur Road, Lucknow 226012',
      vehiclePhotos: ['https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 72100,
      incentivesEarned: 3200,
      commissionPaid: 9012,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_harish_pickup',
      userId: 'usr_drv_pickup',
      fullName: 'Harish Chauhan',
      phone: '+91 94150 66504',
      email: 'harish.pickup@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.7842,
      currentLng: 80.9038,
      currentHeading: 55,
      currentSpeedKmph: 29,
      rating: 4.94,
      totalTrips: 210,
      kycStatus: 'APPROVED',
      vehicleType: 'PICKUP_8FT',
      vehicleModel: 'Mahindra Bolero Pik-Up ExtraLong',
      vehicleRegNumber: 'UP32 KT 6420',
      maxPayloadKg: 1250,
      aadhaarMasked: 'XXXX-XXXX-6420',
      panNumber: 'GHCPC6420E',
      drivingLicense: 'UP32 20160064202',
      rcNumber: 'RC-UP32KT6420',
      insuranceNumber: 'TATA-AIG-64201',
      fitnessCertNo: 'FIT-UP32-2027-642',
      pollutionCertNo: 'PUC-UP32-64201',
      bankAccountNo: '622006420118',
      bankIfsc: 'ICIC0000492',
      emergencyContact: '+91 94150 66500',
      preferredArea: 'Amausi Industrial Estate, Chinhat & Ring Road',
      residentialAddress: 'Plot 19, Transport Nagar, Lucknow 226012',
      vehiclePhotos: ['https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 89500,
      incentivesEarned: 4100,
      commissionPaid: 11187,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_pankaj_tempo',
      userId: 'usr_drv_tempo',
      fullName: 'Pankaj Verma',
      phone: '+91 94150 66605',
      email: 'pankaj.tempo@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8615,
      currentLng: 81.0012,
      currentHeading: 210,
      currentSpeedKmph: 26,
      rating: 4.96,
      totalTrips: 178,
      kycStatus: 'APPROVED',
      vehicleType: 'TEMPO_CLOSED',
      vehicleModel: 'Ashok Leyland Dost+ Closed Container 9ft',
      vehicleRegNumber: 'UP32 LT 9120',
      maxPayloadKg: 1500,
      aadhaarMasked: 'XXXX-XXXX-9120',
      panNumber: 'HJTPV9120F',
      drivingLicense: 'UP32 20180091203',
      rcNumber: 'RC-UP32LT9120',
      insuranceNumber: 'ORIENTAL-91203',
      fitnessCertNo: 'FIT-UP32-2027-912',
      pollutionCertNo: 'PUC-UP32-91203',
      bankAccountNo: '501009120341',
      bankIfsc: 'HDFC0001024',
      emergencyContact: '+91 94150 66600',
      preferredArea: 'Vibhuti Khand, Indira Nagar & Shaheed Path',
      residentialAddress: 'H-42 Chinhat Industrial Area, Lucknow 226019',
      vehiclePhotos: ['https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 112000,
      incentivesEarned: 5200,
      commissionPaid: 14000,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_mahendra_eicher',
      userId: 'usr_drv_eicher',
      fullName: 'Mahendra Pratap',
      phone: '+91 94150 66706',
      email: 'mahendra.eicher@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.7681,
      currentLng: 80.8965,
      currentHeading: 35,
      currentSpeedKmph: 22,
      rating: 4.97,
      totalTrips: 254,
      kycStatus: 'APPROVED',
      vehicleType: 'EICHER_14FT',
      vehicleModel: 'Eicher Pro 2049 Heavy 14ft Truck',
      vehicleRegNumber: 'UP32 HV 1408',
      maxPayloadKg: 3500,
      aadhaarMasked: 'XXXX-XXXX-1408',
      panNumber: 'IKLPP1408G',
      drivingLicense: 'UP32 20150014089',
      rcNumber: 'RC-UP32HV1408',
      insuranceNumber: 'BAJAJ-HV-14089',
      fitnessCertNo: 'FIT-UP32-2027-140',
      pollutionCertNo: 'PUC-UP32-14089',
      bankAccountNo: '391001408992',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 66700',
      preferredArea: 'Amausi Logistics Park, Kanpur Road & Intercity',
      residentialAddress: 'Block C, Shaheed Path Freight Corridor, Lucknow 226008',
      vehiclePhotos: ['https://images.unsplash.com/photo-1592838064575-70ed626d3a0e?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 184000,
      incentivesEarned: 8500,
      commissionPaid: 23000,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_arvind_auto2',
      userId: 'usr_drv_auto_2',
      fullName: 'Arvind Kashyap',
      phone: '+91 94150 66212',
      email: 'arvind.auto@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.851,
      currentLng: 80.962,
      currentHeading: 90,
      currentSpeedKmph: 24,
      rating: 4.87,
      totalTrips: 92,
      kycStatus: 'APPROVED',
      vehicleType: 'THREE_WHEELER_AUTO',
      vehicleModel: 'Piaggio Ape Xtra LDX',
      vehicleRegNumber: 'UP32 CT 3902',
      maxPayloadKg: 400,
      aadhaarMasked: 'XXXX-XXXX-3902',
      panNumber: 'ARVPK3902H',
      drivingLicense: 'UP32 20190039021',
      rcNumber: 'RC-UP32CT3902',
      insuranceNumber: 'BAJAJ-POL-39021',
      fitnessCertNo: 'FIT-UP32-2027-390',
      pollutionCertNo: 'PUC-UP32-39021',
      bankAccountNo: '391003902114',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 66210',
      preferredArea: 'Hazratganj, Gomti Nagar & Aliganj',
      residentialAddress: '18 Tedhi Pulia Ring Road, Lucknow 226022',
      vehiclePhotos: ['https://images.unsplash.com/photo-1617814076367-b759c7d7e738?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 31000,
      incentivesEarned: 1500,
      commissionPaid: 3875,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_manoj_pickup2',
      userId: 'usr_drv_pickup_2',
      fullName: 'Manoj Yadav',
      phone: '+91 94150 66514',
      email: 'manoj.pickup@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.831,
      currentLng: 80.935,
      currentHeading: 120,
      currentSpeedKmph: 27,
      rating: 4.93,
      totalTrips: 148,
      kycStatus: 'APPROVED',
      vehicleType: 'PICKUP_8FT',
      vehicleModel: 'Ashok Leyland Bada Dost i4 8ft',
      vehicleRegNumber: 'UP32 KT 7120',
      maxPayloadKg: 1250,
      aadhaarMasked: 'XXXX-XXXX-7120',
      panNumber: 'MNJPY7120J',
      drivingLicense: 'UP32 20170071204',
      rcNumber: 'RC-UP32KT7120',
      insuranceNumber: 'ICICI-POL-71204',
      fitnessCertNo: 'FIT-UP32-2027-712',
      pollutionCertNo: 'PUC-UP32-71204',
      bankAccountNo: '622007120442',
      bankIfsc: 'ICIC0000492',
      emergencyContact: '+91 94150 66510',
      preferredArea: 'Alambagh, Transport Nagar & Gomti Nagar',
      residentialAddress: 'Plot 33, Transport Nagar Phase 1, Lucknow 226012',
      vehiclePhotos: ['https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 54000,
      incentivesEarned: 2400,
      commissionPaid: 6750,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_balwant_eicher2',
      userId: 'usr_drv_eicher_2',
      fullName: 'Balwant Singh',
      phone: '+91 94150 66716',
      email: 'balwant.eicher@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.805,
      currentLng: 80.915,
      currentHeading: 45,
      currentSpeedKmph: 25,
      rating: 4.96,
      totalTrips: 196,
      kycStatus: 'APPROVED',
      vehicleType: 'EICHER_14FT',
      vehicleModel: 'Tata Ultra T.7 14ft Heavy Commercial',
      vehicleRegNumber: 'UP32 HV 1920',
      maxPayloadKg: 3500,
      aadhaarMasked: 'XXXX-XXXX-1920',
      panNumber: 'BLWPS1920K',
      drivingLicense: 'UP32 20160019205',
      rcNumber: 'RC-UP32HV1920',
      insuranceNumber: 'TATA-AIG-19205',
      fitnessCertNo: 'FIT-UP32-2027-192',
      pollutionCertNo: 'PUC-UP32-19205',
      bankAccountNo: '391001920554',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 66710',
      preferredArea: 'Shaheed Path, Amausi & Chinhat Corridor',
      residentialAddress: 'Sector H, LDA Freight Enclave, Lucknow 226012',
      vehiclePhotos: ['https://images.unsplash.com/photo-1592838064575-70ed626d3a0e?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 142000,
      incentivesEarned: 6200,
      commissionPaid: 17750,
      withdrawnAmount: 0,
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
      id: 'drv_ramesh_bike',
      userId: 'usr_drv_bike_west',
      fullName: 'Ramesh Verma',
      phone: '+91 94150 55101',
      email: 'ramesh.bike@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8421,
      currentLng: 80.9964,
      currentHeading: 85,
      currentSpeedKmph: 31,
      rating: 4.91,
      totalTrips: 118,
      kycStatus: 'APPROVED',
      vehicleType: 'TWO_WHEELER',
      vehicleModel: 'Bajaj CT 125X Courier',
      vehicleRegNumber: 'UP32 BK 2109',
      maxPayloadKg: 20,
      aadhaarMasked: 'XXXX-XXXX-2109',
      panNumber: 'CRKPV2109L',
      drivingLicense: 'UP32 20200021094',
      rcNumber: 'RC-UP32BK2109',
      insuranceNumber: 'HDFC-POL-21094',
      fitnessCertNo: 'FIT-UP32-2027-210',
      pollutionCertNo: 'PUC-UP32-21099',
      bankAccountNo: '501002109884',
      bankIfsc: 'HDFC0001024',
      emergencyContact: '+91 94150 55100',
      preferredArea: 'Gomti Nagar Extension & Mahanagar',
      residentialAddress: '214 Patrakarpuram, Gomti Nagar, Lucknow 226010',
      vehiclePhotos: ['https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 24500,
      incentivesEarned: 1200,
      commissionPaid: 3060,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_dinesh_auto',
      userId: 'usr_drv_auto',
      fullName: 'Dinesh Maurya',
      phone: '+91 94150 66201',
      email: 'dinesh.auto@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8682,
      currentLng: 80.9315,
      currentHeading: 150,
      currentSpeedKmph: 24,
      rating: 4.86,
      totalTrips: 164,
      kycStatus: 'APPROVED',
      vehicleType: 'THREE_WHEELER_AUTO',
      vehicleModel: 'Bajaj Maxima Z Cargo',
      vehicleRegNumber: 'UP32 CT 3318',
      maxPayloadKg: 400,
      aadhaarMasked: 'XXXX-XXXX-3318',
      panNumber: 'DKMPM3318B',
      drivingLicense: 'UP32 20180033185',
      rcNumber: 'RC-UP32CT3318',
      insuranceNumber: 'BAJAJ-POL-33185',
      fitnessCertNo: 'FIT-UP32-2027-331',
      pollutionCertNo: 'PUC-UP32-33180',
      bankAccountNo: '391003318400',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 66200',
      preferredArea: 'Alambagh, Charbagh & Hazratganj',
      residentialAddress: '45 Subhash Nagar, Alambagh, Lucknow 226005',
      vehiclePhotos: ['https://images.unsplash.com/photo-1617814076367-b759c7d7e738?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 41200,
      incentivesEarned: 1900,
      commissionPaid: 5150,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_deepak_ev',
      userId: 'usr_drv_ev',
      fullName: 'Deepak Nishad',
      phone: '+91 94150 66302',
      email: 'deepak.ev@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8245,
      currentLng: 80.9381,
      currentHeading: 64,
      currentSpeedKmph: 27,
      rating: 4.92,
      totalTrips: 112,
      kycStatus: 'APPROVED',
      vehicleType: 'ELECTRIC_CARGO',
      vehicleModel: 'Mahindra Treo Zor EV',
      vehicleRegNumber: 'UP32 EV 5102',
      maxPayloadKg: 500,
      aadhaarMasked: 'XXXX-XXXX-5102',
      panNumber: 'ENSPN5102C',
      drivingLicense: 'UP32 20220051024',
      rcNumber: 'RC-UP32EV5102',
      insuranceNumber: 'ICICI-POL-51024',
      fitnessCertNo: 'FIT-UP32-2027-510',
      pollutionCertNo: 'EV-EXEMPT',
      bankAccountNo: '501005102991',
      bankIfsc: 'HDFC0001024',
      emergencyContact: '+91 94150 66300',
      preferredArea: 'Chinhat, Gomti Nagar & Amausi',
      residentialAddress: '19 Kamta Chauraha, Lucknow 226028',
      vehiclePhotos: ['https://images.unsplash.com/photo-1593941707882-a5bba14938c7?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 38900,
      incentivesEarned: 1650,
      commissionPaid: 4862,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_suresh_ace2',
      userId: 'usr_drv_ace_2',
      fullName: 'Suresh Tiwari',
      phone: '+91 94150 66403',
      email: 'suresh.ace@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8191,
      currentLng: 80.9124,
      currentHeading: 10,
      currentSpeedKmph: 25,
      rating: 4.89,
      totalTrips: 185,
      kycStatus: 'APPROVED',
      vehicleType: 'TATA_ACE_MINI_TRUCK',
      vehicleModel: 'Tata Ace HT Gold',
      vehicleRegNumber: 'UP32 HT 7741',
      maxPayloadKg: 750,
      aadhaarMasked: 'XXXX-XXXX-7741',
      panNumber: 'FKTPT7741D',
      drivingLicense: 'UP32 20170077411',
      rcNumber: 'RC-UP32HT7741',
      insuranceNumber: 'NEWIND-77410',
      fitnessCertNo: 'FIT-UP32-2027-774',
      pollutionCertNo: 'PUC-UP32-77410',
      bankAccountNo: '391007741220',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 66400',
      preferredArea: 'Transport Nagar, Amausi & Ashiyana',
      residentialAddress: 'Sector D, LDA Colony Kanpur Road, Lucknow 226012',
      vehiclePhotos: ['https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 72100,
      incentivesEarned: 3200,
      commissionPaid: 9012,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_harish_pickup',
      userId: 'usr_drv_pickup',
      fullName: 'Harish Chauhan',
      phone: '+91 94150 66504',
      email: 'harish.pickup@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.7842,
      currentLng: 80.9038,
      currentHeading: 55,
      currentSpeedKmph: 29,
      rating: 4.94,
      totalTrips: 210,
      kycStatus: 'APPROVED',
      vehicleType: 'PICKUP_8FT',
      vehicleModel: 'Mahindra Bolero Pik-Up ExtraLong',
      vehicleRegNumber: 'UP32 KT 6420',
      maxPayloadKg: 1250,
      aadhaarMasked: 'XXXX-XXXX-6420',
      panNumber: 'GHCPC6420E',
      drivingLicense: 'UP32 20160064202',
      rcNumber: 'RC-UP32KT6420',
      insuranceNumber: 'TATA-AIG-64201',
      fitnessCertNo: 'FIT-UP32-2027-642',
      pollutionCertNo: 'PUC-UP32-64201',
      bankAccountNo: '622006420118',
      bankIfsc: 'ICIC0000492',
      emergencyContact: '+91 94150 66500',
      preferredArea: 'Amausi Industrial Estate, Chinhat & Ring Road',
      residentialAddress: 'Plot 19, Transport Nagar, Lucknow 226012',
      vehiclePhotos: ['https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 89500,
      incentivesEarned: 4100,
      commissionPaid: 11187,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_pankaj_tempo',
      userId: 'usr_drv_tempo',
      fullName: 'Pankaj Verma',
      phone: '+91 94150 66605',
      email: 'pankaj.tempo@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.8615,
      currentLng: 81.0012,
      currentHeading: 210,
      currentSpeedKmph: 26,
      rating: 4.96,
      totalTrips: 178,
      kycStatus: 'APPROVED',
      vehicleType: 'TEMPO_CLOSED',
      vehicleModel: 'Ashok Leyland Dost+ Closed Container 9ft',
      vehicleRegNumber: 'UP32 LT 9120',
      maxPayloadKg: 1500,
      aadhaarMasked: 'XXXX-XXXX-9120',
      panNumber: 'HJTPV9120F',
      drivingLicense: 'UP32 20180091203',
      rcNumber: 'RC-UP32LT9120',
      insuranceNumber: 'ORIENTAL-91203',
      fitnessCertNo: 'FIT-UP32-2027-912',
      pollutionCertNo: 'PUC-UP32-91203',
      bankAccountNo: '501009120341',
      bankIfsc: 'HDFC0001024',
      emergencyContact: '+91 94150 66600',
      preferredArea: 'Vibhuti Khand, Indira Nagar & Shaheed Path',
      residentialAddress: 'H-42 Chinhat Industrial Area, Lucknow 226019',
      vehiclePhotos: ['https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 112000,
      incentivesEarned: 5200,
      commissionPaid: 14000,
      withdrawnAmount: 0,
      approvedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'drv_mahendra_eicher',
      userId: 'usr_drv_eicher',
      fullName: 'Mahendra Pratap',
      phone: '+91 94150 66706',
      email: 'mahendra.eicher@portexlogistics.in',
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      isOnline: true,
      isOnDuty: true,
      currentLat: 26.7681,
      currentLng: 80.8965,
      currentHeading: 35,
      currentSpeedKmph: 22,
      rating: 4.97,
      totalTrips: 254,
      kycStatus: 'APPROVED',
      vehicleType: 'EICHER_14FT',
      vehicleModel: 'Eicher Pro 2049 Heavy 14ft Truck',
      vehicleRegNumber: 'UP32 HV 1408',
      maxPayloadKg: 3500,
      aadhaarMasked: 'XXXX-XXXX-1408',
      panNumber: 'IKLPP1408G',
      drivingLicense: 'UP32 20150014089',
      rcNumber: 'RC-UP32HV1408',
      insuranceNumber: 'BAJAJ-HV-14089',
      fitnessCertNo: 'FIT-UP32-2027-140',
      pollutionCertNo: 'PUC-UP32-14089',
      bankAccountNo: '391001408992',
      bankIfsc: 'SBIN0004120',
      emergencyContact: '+91 94150 66700',
      preferredArea: 'Amausi Logistics Park, Kanpur Road & Intercity',
      residentialAddress: 'Block C, Shaheed Path Freight Corridor, Lucknow 226008',
      vehiclePhotos: ['https://images.unsplash.com/photo-1592838064575-70ed626d3a0e?auto=format&fit=crop&w=600&q=80'],
      trackingPermissionGranted: true,
      totalEarnings: 184000,
      incentivesEarned: 8500,
      commissionPaid: 23000,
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
      driverId: 'usr_drv_bike_west',
      driverName: 'Ramesh Verma',
      driverPhone: '+91 94150 55101',
      driverAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      driverVehicleNo: 'UP32 BK 2109',
      driverRating: 4.91,
      driverLat: 26.8421,
      driverLng: 80.9964,
      driverHeading: 85,
      driverSpeedKmph: 31,
      vehicleType: 'TWO_WHEELER',
      vehicleName: '2-Wheeler Express Bike',
      status: 'DRIVER_ASSIGNED',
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
        { stage: 'DRIVER_ASSIGNED', timestamp: nowIso, label: 'Driver Assigned (Ramesh Verma • UP32 BK 2109)', completed: true },
      ],
      locationHistory: [
        { lat: 26.8421, lng: 80.9964, heading: 85, speedKmph: 31, recordedAt: nowIso },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'del-auto-103',
      trackingNumber: 'PRTX-77310-LKO',
      customerId: 'usr_buyer_99',
      customerName: 'Krishna Verma',
      customerPhone: '+91 98765 43210',
      driverId: 'usr_drv_auto',
      driverName: 'Dinesh Maurya',
      driverPhone: '+91 94150 66201',
      driverAvatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
      driverVehicleNo: 'UP32 CT 3318',
      driverRating: 4.86,
      driverLat: 26.8682,
      driverLng: 80.9315,
      driverHeading: 150,
      driverSpeedKmph: 24,
      vehicleType: 'THREE_WHEELER_AUTO',
      vehicleName: '3-Wheeler Auto (Open / Covered)',
      status: 'DRIVER_ARRIVED_PICKUP',
      pickup: {
        address: 'Naka Hindola Electronics Market, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Rakesh Gupta',
        contactPhone: '+91 98390 11223',
        lat: 26.8392,
        lng: 80.9225,
      },
      drop: {
        address: 'Kapurthala Bagh, Aliganj, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Krishna Verma',
        contactPhone: '+91 98765 43210',
        lat: 26.8854,
        lng: 80.9452,
      },
      stops: [
        { id: 'stop-a1', stopOrder: 0, stopType: 'PICKUP', address: 'Naka Hindola Electronics Market, Lucknow, UP', lat: 26.8392, lng: 80.9225, contactName: 'Rakesh Gupta', contactPhone: '+91 98390 11223' },
        { id: 'stop-a2', stopOrder: 1, stopType: 'DROP', address: 'Kapurthala Bagh, Aliganj, Lucknow, UP', lat: 26.8854, lng: 80.9452, contactName: 'Krishna Verma', contactPhone: '+91 98765 43210' },
      ],
      packageType: 'Washing Machine & Home Appliances',
      packageCategory: 'Appliances',
      packageWeightKg: 95,
      dimensions: '110 x 80 x 90 cm',
      parcelPhotos: [],
      needLoadingHelper: true,
      distanceKm: 6.2,
      durationMins: 22,
      routeSource: 'OLA_MAPS',
      pricing: {
        baseFare: 140,
        distanceFare: 93,
        weightSurcharge: 0,
        loadingCharge: 50,
        waitingCharge: 0,
        multiStopCharge: 0,
        tollCharge: 0,
        peakSurcharge: 0,
        membershipDiscount: 0,
        promoDiscount: 0,
        subtotal: 283,
        gstPercent: 18,
        gstAmount: 50.94,
        totalAmount: 333.94,
        driverEarning: 247.63,
        platformCommission: 35.37,
        estimatedEtaMins: 22,
        driverArrivalMins: 3,
      },
      paymentMethod: 'RAZORPAY_UPI',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 12,
      dispatchAttempts: 1,
      otps: {
        pickup: { otpType: 'PICKUP', otpHash: sha256('3184'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, customerPreviewCode: '3184' },
        delivery: { otpType: 'DELIVERY', otpHash: sha256('6691'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, customerPreviewCode: '6691' },
      },
      timeline: [
        { stage: 'BOOKING_CREATED', timestamp: nowIso, label: 'Booking Confirmed', completed: true },
        { stage: 'DRIVER_ASSIGNED', timestamp: nowIso, label: 'Driver Assigned (Dinesh Maurya • UP32 CT 3318)', completed: true },
        { stage: 'DRIVER_ARRIVED_PICKUP', timestamp: nowIso, label: 'Driver Arrived at Pickup Gate', completed: true },
      ],
      locationHistory: [{ lat: 26.8682, lng: 80.9315, heading: 150, speedKmph: 24, recordedAt: nowIso }],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'del-ev-104',
      trackingNumber: 'PRTX-64821-LKO',
      customerId: 'usr_porter_01',
      customerName: 'Amit Sharma',
      customerPhone: '+91 98234 56780',
      businessAccountId: 'biz_sharma_01',
      driverId: 'usr_drv_ev',
      driverName: 'Deepak Nishad',
      driverPhone: '+91 94150 66302',
      driverAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      driverVehicleNo: 'UP32 EV 5102',
      driverRating: 4.92,
      driverLat: 26.8245,
      driverLng: 80.9381,
      driverHeading: 64,
      driverSpeedKmph: 27,
      vehicleType: 'ELECTRIC_CARGO',
      vehicleName: 'Portex Eco EV-Cargo 3W',
      status: 'IN_TRANSIT',
      pickup: {
        address: 'Plot 24, Amausi Industrial Estate, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Ramesh Tiwari',
        contactPhone: '+91 98234 56781',
        lat: 26.7606,
        lng: 80.8893,
      },
      drop: {
        address: 'Hazratganj Retail Hub, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Amit Sharma',
        contactPhone: '+91 98234 56780',
        lat: 26.8467,
        lng: 80.9462,
      },
      stops: [
        { id: 'stop-e1', stopOrder: 0, stopType: 'PICKUP', address: 'Plot 24, Amausi Industrial Estate, Lucknow, UP', lat: 26.7606, lng: 80.8893 },
        { id: 'stop-e2', stopOrder: 1, stopType: 'DROP', address: 'Hazratganj Retail Hub, Lucknow, UP', lat: 26.8467, lng: 80.9462 },
      ],
      packageType: 'Retail Stock & FMCG Cartons',
      packageCategory: 'Commercial Goods',
      packageWeightKg: 320,
      dimensions: '5.5 x 3.8 x 4.0 ft',
      parcelPhotos: [],
      needLoadingHelper: true,
      distanceKm: 11.4,
      durationMins: 32,
      routeSource: 'OLA_MAPS',
      pricing: {
        baseFare: 160,
        distanceFare: 159.6,
        weightSurcharge: 340,
        loadingCharge: 60,
        waitingCharge: 0,
        multiStopCharge: 0,
        tollCharge: 0,
        peakSurcharge: 0,
        membershipDiscount: 0,
        promoDiscount: 0,
        subtotal: 719.6,
        gstPercent: 18,
        gstAmount: 129.53,
        totalAmount: 849.13,
        driverEarning: 629.65,
        platformCommission: 89.95,
        estimatedEtaMins: 32,
        driverArrivalMins: 8,
      },
      paymentMethod: 'CORPORATE_CREDIT',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 12,
      dispatchAttempts: 1,
      otps: {
        pickup: { otpType: 'PICKUP', otpHash: sha256('4410'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, verifiedAt: nowIso, customerPreviewCode: '4410' },
        delivery: { otpType: 'DELIVERY', otpHash: sha256('9204'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, customerPreviewCode: '9204' },
      },
      timeline: [
        { stage: 'BOOKING_CREATED', timestamp: nowIso, label: 'Corporate EV Dispatch Confirmed', completed: true },
        { stage: 'DRIVER_ASSIGNED', timestamp: nowIso, label: 'Driver Assigned (Deepak Nishad • UP32 EV 5102)', completed: true },
        { stage: 'IN_TRANSIT', timestamp: nowIso, label: 'Zero-Emission Carrier In Transit', completed: true },
      ],
      locationHistory: [{ lat: 26.8245, lng: 80.9381, heading: 64, speedKmph: 27, recordedAt: nowIso }],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'del-pickup-105',
      trackingNumber: 'PRTX-55209-LKO',
      customerId: 'usr_porter_01',
      customerName: 'Amit Sharma',
      customerPhone: '+91 98234 56780',
      businessAccountId: 'biz_sharma_01',
      driverId: 'usr_drv_pickup',
      driverName: 'Harish Chauhan',
      driverPhone: '+91 94150 66504',
      driverAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
      driverVehicleNo: 'UP32 KT 6420',
      driverRating: 4.94,
      driverLat: 26.7842,
      driverLng: 80.9038,
      driverHeading: 55,
      driverSpeedKmph: 29,
      vehicleType: 'PICKUP_8FT',
      vehicleName: 'Pickup 8ft (Bolero Pik-Up)',
      status: 'ITEM_PICKED_UP',
      pickup: {
        address: 'Transport Nagar Phase 2, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Vikram Batra',
        contactPhone: '+91 98390 55441',
        lat: 26.7745,
        lng: 80.8921,
      },
      drop: {
        address: 'Chinhat Industrial Area, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Amit Sharma',
        contactPhone: '+91 98234 56780',
        lat: 26.8721,
        lng: 81.0315,
      },
      stops: [
        { id: 'stop-p1', stopOrder: 0, stopType: 'PICKUP', address: 'Transport Nagar Phase 2, Lucknow, UP', lat: 26.7745, lng: 80.8921 },
        { id: 'stop-p2', stopOrder: 1, stopType: 'DROP', address: 'Chinhat Industrial Area, Lucknow, UP', lat: 26.8721, lng: 81.0315 },
      ],
      packageType: 'Industrial Hardware & Steel Crates',
      packageCategory: 'Construction & Hardware',
      packageWeightKg: 890,
      dimensions: '8.0 x 4.8 x 4.5 ft',
      parcelPhotos: [],
      needLoadingHelper: true,
      distanceKm: 17.8,
      durationMins: 46,
      routeSource: 'OLA_MAPS',
      pricing: {
        baseFare: 320,
        distanceFare: 409.4,
        weightSurcharge: 735,
        loadingCharge: 180,
        waitingCharge: 0,
        multiStopCharge: 0,
        tollCharge: 0,
        peakSurcharge: 0,
        membershipDiscount: 0,
        promoDiscount: 0,
        subtotal: 1644.4,
        gstPercent: 18,
        gstAmount: 295.99,
        totalAmount: 1940.39,
        driverEarning: 1438.85,
        platformCommission: 205.55,
        estimatedEtaMins: 46,
        driverArrivalMins: 12,
      },
      paymentMethod: 'CORPORATE_CREDIT',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 15,
      dispatchAttempts: 1,
      otps: {
        pickup: { otpType: 'PICKUP', otpHash: sha256('7120'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, verifiedAt: nowIso, customerPreviewCode: '7120' },
        delivery: { otpType: 'DELIVERY', otpHash: sha256('3905'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, customerPreviewCode: '3905' },
      },
      timeline: [
        { stage: 'BOOKING_CREATED', timestamp: nowIso, label: 'Pickup 8ft Scheduled', completed: true },
        { stage: 'DRIVER_ASSIGNED', timestamp: nowIso, label: 'Driver Assigned (Harish Chauhan • UP32 KT 6420)', completed: true },
        { stage: 'ITEM_PICKED_UP', timestamp: nowIso, label: '890kg Hardware Loaded & Verified', completed: true },
      ],
      locationHistory: [{ lat: 26.7842, lng: 80.9038, heading: 55, speedKmph: 29, recordedAt: nowIso }],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'del-tempo-106',
      trackingNumber: 'PRTX-48903-LKO',
      customerId: 'usr_seller_02',
      customerName: 'Priya Patel',
      customerPhone: '+91 97654 32109',
      driverId: 'usr_drv_tempo',
      driverName: 'Pankaj Verma',
      driverPhone: '+91 94150 66605',
      driverAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
      driverVehicleNo: 'UP32 LT 9120',
      driverRating: 4.96,
      driverLat: 26.8615,
      driverLng: 81.0012,
      driverHeading: 210,
      driverSpeedKmph: 26,
      vehicleType: 'TEMPO_CLOSED',
      vehicleName: 'Closed Body Container 9ft',
      status: 'IN_TRANSIT',
      pickup: {
        address: 'Vibhuti Khand Cyber Park, Gomti Nagar, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Priya Patel',
        contactPhone: '+91 97654 32109',
        lat: 26.8619,
        lng: 81.0074,
      },
      drop: {
        address: 'Mahanagar Extension Tech Hub, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Sandeep Joshi',
        contactPhone: '+91 98392 77810',
        lat: 26.8812,
        lng: 80.9554,
      },
      stops: [
        { id: 'stop-t1', stopOrder: 0, stopType: 'PICKUP', address: 'Vibhuti Khand Cyber Park, Lucknow, UP', lat: 26.8619, lng: 81.0074 },
        { id: 'stop-t2', stopOrder: 1, stopType: 'DROP', address: 'Mahanagar Extension Tech Hub, Lucknow, UP', lat: 26.8812, lng: 80.9554 },
      ],
      packageType: 'Locked IT Workstation & Server Racks',
      packageCategory: 'IT & Medical Electronics',
      packageWeightKg: 1120,
      dimensions: '8.8 x 5.0 x 5.0 ft',
      parcelPhotos: [],
      needLoadingHelper: true,
      distanceKm: 7.5,
      durationMins: 26,
      routeSource: 'OLA_MAPS',
      pricing: {
        baseFare: 420,
        distanceFare: 195,
        weightSurcharge: 744,
        loadingCharge: 220,
        waitingCharge: 0,
        multiStopCharge: 0,
        tollCharge: 0,
        peakSurcharge: 0,
        membershipDiscount: 0,
        promoDiscount: 0,
        subtotal: 1579,
        gstPercent: 18,
        gstAmount: 284.22,
        totalAmount: 1863.22,
        driverEarning: 1381.63,
        platformCommission: 197.37,
        estimatedEtaMins: 26,
        driverArrivalMins: 9,
      },
      paymentMethod: 'RAZORPAY_UPI',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 14,
      dispatchAttempts: 1,
      otps: {
        pickup: { otpType: 'PICKUP', otpHash: sha256('8841'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, verifiedAt: nowIso, customerPreviewCode: '8841' },
        delivery: { otpType: 'DELIVERY', otpHash: sha256('5502'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, customerPreviewCode: '5502' },
      },
      timeline: [
        { stage: 'BOOKING_CREATED', timestamp: nowIso, label: 'Locked 9ft Container Confirmed', completed: true },
        { stage: 'DRIVER_ASSIGNED', timestamp: nowIso, label: 'Driver Assigned (Pankaj Verma • UP32 LT 9120)', completed: true },
        { stage: 'IN_TRANSIT', timestamp: nowIso, label: 'Weatherproof Sealed Transit Active', completed: true },
      ],
      locationHistory: [{ lat: 26.8615, lng: 81.0012, heading: 210, speedKmph: 26, recordedAt: nowIso }],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'del-eicher-107',
      trackingNumber: 'PRTX-31904-LKO',
      customerId: 'usr_porter_01',
      customerName: 'Amit Sharma',
      customerPhone: '+91 98234 56780',
      businessAccountId: 'biz_sharma_01',
      driverId: 'usr_drv_eicher',
      driverName: 'Mahendra Pratap',
      driverPhone: '+91 94150 66706',
      driverAvatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80',
      driverVehicleNo: 'UP32 HV 1408',
      driverRating: 4.97,
      driverLat: 26.7681,
      driverLng: 80.8965,
      driverHeading: 35,
      driverSpeedKmph: 22,
      vehicleType: 'EICHER_14FT',
      vehicleName: 'Eicher 14ft Heavy Truck',
      status: 'DRIVER_ASSIGNED',
      pickup: {
        address: 'Amausi Logistics Park, Kanpur Road, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Ramesh Tiwari',
        contactPhone: '+91 98234 56781',
        lat: 26.7606,
        lng: 80.8893,
      },
      drop: {
        address: 'Chinhat Warehouse Depot 4, Lucknow, UP',
        city: 'Lucknow',
        contactName: 'Amit Sharma',
        contactPhone: '+91 98234 56780',
        lat: 26.8794,
        lng: 81.0412,
      },
      stops: [
        { id: 'stop-h1', stopOrder: 0, stopType: 'PICKUP', address: 'Amausi Logistics Park, Lucknow, UP', lat: 26.7606, lng: 80.8893 },
        { id: 'stop-h2', stopOrder: 1, stopType: 'DROP', address: 'Chinhat Warehouse Depot 4, Lucknow, UP', lat: 26.8794, lng: 81.0412 },
      ],
      packageType: 'Palletized Industrial Freight (2.8 Ton)',
      packageCategory: 'Bulk Commercial Pallets',
      packageWeightKg: 2800,
      dimensions: '14.0 x 6.4 x 6.4 ft',
      parcelPhotos: [],
      needLoadingHelper: true,
      distanceKm: 22.4,
      durationMins: 62,
      routeSource: 'OLA_MAPS',
      pricing: {
        baseFare: 950,
        distanceFare: 806.4,
        weightSurcharge: 1800,
        loadingCharge: 350,
        waitingCharge: 0,
        multiStopCharge: 0,
        tollCharge: 60,
        peakSurcharge: 0,
        membershipDiscount: 0,
        promoDiscount: 0,
        subtotal: 3966.4,
        gstPercent: 18,
        gstAmount: 713.95,
        totalAmount: 4680.35,
        driverEarning: 3470.6,
        platformCommission: 495.8,
        estimatedEtaMins: 62,
        driverArrivalMins: 15,
      },
      paymentMethod: 'CORPORATE_CREDIT',
      paymentStatus: 'PAID',
      dispatchRadiusKm: 20,
      dispatchAttempts: 1,
      otps: {
        pickup: { otpType: 'PICKUP', otpHash: sha256('1408'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, customerPreviewCode: '1408' },
        delivery: { otpType: 'DELIVERY', otpHash: sha256('7714'), attempts: 0, maxAttempts: 5, expiresAt: futureOtp, customerPreviewCode: '7714' },
      },
      timeline: [
        { stage: 'BOOKING_CREATED', timestamp: nowIso, label: '14ft Eicher Freight Confirmed', completed: true },
        { stage: 'DRIVER_ASSIGNED', timestamp: nowIso, label: 'Heavy Fleet Driver Assigned (Mahendra Pratap • UP32 HV 1408)', completed: true },
      ],
      locationHistory: [{ lat: 26.7681, lng: 80.8965, heading: 35, speedKmph: 22, recordedAt: nowIso }],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const dispatchOffers: DeliveryAssignmentOffer[] = [
    {
      id: 'off_seed_1',
      deliveryId: 'del-open-102',
      driverId: 'usr_drv_bike_west',
      driverName: 'Ramesh Verma',
      status: 'ACCEPTED',
      distanceKm: 2.1,
      offeredFare: 97.65,
      expiresAt: futureOtp,
      respondedAt: nowIso,
      createdAt: nowIso,
    },
  ];

  const listings: PlatformListingRecord[] = INITIAL_LISTINGS.map(l => {
    const parsedCreatedMs = l.createdAt ? Date.parse(l.createdAt) : NaN;
    const createdAtIso = Number.isFinite(parsedCreatedMs) ? new Date(parsedCreatedMs).toISOString() : nowIso;
    return {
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
      createdAt: createdAtIso,
      updatedAt: createdAtIso,
    };
  });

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
    driverPlatformChargeFlat: 0,
    driverIncentivePerTrip: 0,
  };

  const businessAccounts: BusinessAccountRecord[] = [
    {
      id: 'biz_sharma_01',
      ownerUserId: 'usr_porter_01',
      companyName: 'Sharma Electronics & Trade Distribution',
      businessLogoUrl: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=300&q=80',
      businessDescription: 'Authorized wholesale distributor for industrial electronics, bulk parcel dispatch, and verified B2B GST invoicing.',
      gstin: '09AAECS1429B1Z2',
      billingEmail: 'billing@sharmalogistics.in',
      contactPhone: '+91 98234 56780',
      billingAddress: 'Plot 24, Amausi Industrial Estate, Lucknow 226008',
      city: 'Lucknow',
      state: 'Uttar Pradesh',
      pincode: '226008',
      verificationStatus: 'APPROVED',
      bulkPurchasingEnabled: true,
      bulkSellingEnabled: true,
      enquiries: [
        {
          id: 'enq_sharma_01',
          subject: 'Monthly Commercial Fleet Rate Contract',
          productOrCargo: 'Bulk Electronics Pallets (30x/mo)',
          quantity: '30 Shipments / month',
          status: 'QUOTED',
          createdAt: nowIso,
        },
      ],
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
    buyerProfiles: [
      {
        id: 'byr_usr_buyer_99',
        userId: 'usr_buyer_99',
        displayName: 'Krishna Verma',
        profilePhotoUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
        contactEmail: 'krishna.verma@example.com',
        contactPhone: '+91 98765 43210',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226024',
        preferredPayment: 'UPI',
        savedProductIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'byr_usr_seller_02',
        userId: 'usr_seller_02',
        displayName: 'Priya Patel',
        profilePhotoUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=250&q=80',
        contactEmail: 'priya.patel@patelhome.in',
        contactPhone: '+91 97654 32109',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226010',
        preferredPayment: 'UPI',
        savedProductIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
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
    driverEarnings: [
      {
        id: 'earn_seed_1',
        driverId: 'usr_drv_imran',
        deliveryId: 'del-delivered-seed-1',
        trackingNumber: 'PRTX-88101-LKO',
        vehicleType: 'TATA_ACE_MINI_TRUCK',
        customerFare: 820,
        platformCharge: 20,
        commissionDeduction: 100,
        incentiveBonus: 50,
        otherDeductions: 0,
        netEarning: 750,
        status: 'AVAILABLE',
        createdAt: nowIso,
      },
    ],
    verificationLogs: [],
    settlements: [],
    walletTransactions: [],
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
    recoveredListingsRestoredV1: true,
    categoryListingsSeededV2: true,
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __portex_platform_db: PlatformDatabase | undefined;
  // eslint-disable-next-line no-var
  var __portex_blob_etag: string | undefined;
  // eslint-disable-next-line no-var
  var __portex_cloud_hydrated: boolean | undefined;
  // eslint-disable-next-line no-var
  var __portex_supabase_updated_at: string | undefined;
  // eslint-disable-next-line no-var
  var __portex_firebase_updated_at: string | undefined;
  // eslint-disable-next-line no-var
  var __portex_firebase_token_cache: { token: string; expiresAtMs: number; clientEmail: string } | undefined;
  // eslint-disable-next-line no-var
  var __portex_last_cloud_error: string | undefined;
  // eslint-disable-next-line no-var
  var __portex_store_pg_pool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __portex_pg_table_ready: boolean | undefined;
}

export function getLastCloudSyncError(): string | null {
  return globalThis.__portex_last_cloud_error || null;
}

export function isCloudDbHydrated(): boolean {
  return Boolean(globalThis.__portex_cloud_hydrated);
}

function sameInstant(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const ma = Date.parse(a);
  const mb = Date.parse(b);
  return Number.isFinite(ma) && Number.isFinite(mb) && ma === mb;
}

const BLOB_DB_PATHNAME = 'portex-platform-db.json';
const CLOUD_STATE_KEY = 'portex_platform_db_v1';

function getPostgresUrl(): string | null {
  const url = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
  return url ? url : null;
}

function getSupabaseRestConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();
  return url && key ? { url, key } : null;
}

function getRedisRestConfig(): { url: string; token: string } | null {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

function isVercelBlobEnabled(): boolean {
  return Boolean(
    (process.env.VERCEL === '1' || process.env.PORTEX_USE_VERCEL_BLOB === '1') &&
      process.env.BLOB_READ_WRITE_TOKEN
  );
}

type FirebaseRtdbConfig = {
  url: string;
  clientEmail?: string;
  privateKey?: string;
  tokenUri: string;
  databaseSecret?: string;
};

function getFirebaseRtdbConfig(): FirebaseRtdbConfig | null {
  const url = (process.env.FIREBASE_DATABASE_URL || process.env.FIREBASE_RTDB_URL || '').trim().replace(/\/+$/, '');
  if (!url) return null;

  const rawSa = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawSa) {
    try {
      const parsed = JSON.parse(rawSa) as {
        client_email?: string;
        private_key?: string;
        token_uri?: string;
      };
      if (parsed.client_email && parsed.private_key) {
        return {
          url,
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key.replace(/\\n/g, '\n'),
          tokenUri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
        };
      }
    } catch (err) {
      console.error('[PORTEX FIREBASE] Invalid FIREBASE_SERVICE_ACCOUNT_JSON:', err);
    }
  }

  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  if (clientEmail && privateKey) {
    return {
      url,
      clientEmail,
      privateKey,
      tokenUri: 'https://oauth2.googleapis.com/token',
    };
  }

  const databaseSecret = (process.env.FIREBASE_DATABASE_SECRET || '').trim();
  if (databaseSecret) {
    return {
      url,
      tokenUri: 'https://oauth2.googleapis.com/token',
      databaseSecret,
    };
  }

  return null;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function jsonToBase64Url(obj: unknown): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(obj)));
}

function pemToPkcs8Bytes(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out.buffer;
}

async function getFirebaseAccessToken(cfg: FirebaseRtdbConfig): Promise<string | null> {
  if (!cfg.clientEmail || !cfg.privateKey) return null;
  const cached = globalThis.__portex_firebase_token_cache;
  if (cached && cached.clientEmail === cfg.clientEmail && cached.expiresAtMs - Date.now() > 120_000) {
    return cached.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const unsigned = `${jsonToBase64Url({ alg: 'RS256', typ: 'JWT' })}.${jsonToBase64Url({
    iss: cfg.clientEmail,
    scope: 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database',
    aud: cfg.tokenUri,
    iat: nowSec,
    exp: nowSec + 3600,
  })}`;

  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8Bytes(cfg.privateKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await globalThis.crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsigned)
  );
  const assertion = `${unsigned}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;

  const res = await fetch(cfg.tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) {
    throw new Error(`Firebase OAuth2 token error HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const tokenData = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!tokenData.access_token) {
    throw new Error('Firebase OAuth2 response missing access_token');
  }
  globalThis.__portex_firebase_token_cache = {
    token: tokenData.access_token,
    expiresAtMs: Date.now() + Number(tokenData.expires_in || 3600) * 1000,
    clientEmail: cfg.clientEmail,
  };
  return tokenData.access_token;
}

async function firebaseRtdbFetch(cfg: FirebaseRtdbConfig, pathSuffix: string, init?: RequestInit): Promise<Response> {
  const cleanPath = pathSuffix.replace(/^\/+/, '');
  const accessToken = await getFirebaseAccessToken(cfg);
  const sep = cleanPath.includes('?') ? '&' : '?';
  const url = accessToken
    ? `${cfg.url}/${cleanPath}`
    : `${cfg.url}/${cleanPath}${sep}auth=${encodeURIComponent(cfg.databaseSecret || '')}`;
  const headers = new Headers(init?.headers);
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return fetch(url, { ...init, headers, cache: 'no-store' });
}

export function getActiveCloudBackend():
  | 'FIREBASE_RTDB'
  | 'POSTGRESQL'
  | 'SUPABASE_REST'
  | 'REDIS_REST'
  | 'VERCEL_BLOB'
  | 'LOCAL_JSON' {
  if (getFirebaseRtdbConfig()) return 'FIREBASE_RTDB';
  if (getSupabaseRestConfig()) return 'SUPABASE_REST';
  if (getPostgresUrl()) return 'POSTGRESQL';
  if (getRedisRestConfig()) return 'REDIS_REST';
  if (isVercelBlobEnabled()) return 'VERCEL_BLOB';
  return 'LOCAL_JSON';
}

async function getPgStatePool(): Promise<Pool | null> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) return null;
  if (!globalThis.__portex_store_pg_pool) {
    globalThis.__portex_store_pg_pool = new Pool({
      connectionString: pgUrl,
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 6000,
    });
  }
  const pool = globalThis.__portex_store_pg_pool;
  if (!globalThis.__portex_pg_table_ready) {
    await pool.query(
      `CREATE TABLE IF NOT EXISTS portex_platform_state (
        key TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`
    );
    globalThis.__portex_pg_table_ready = true;
  }
  return pool;
}

function hydrateParsedDatabaseWithMeta(parsed: PlatformDatabase): {
  db: PlatformDatabase;
  migratedListings: boolean;
} {
  const defaults = getInitialDatabaseDefaults();
  // Ensure every collection defaults cleanly (Firebase RTDB omits empty arrays/objects)
  parsed.users = Array.isArray(parsed.users) ? parsed.users : [];
  parsed.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
  parsed.authOtps = Array.isArray(parsed.authOtps) ? parsed.authOtps : [];
  parsed.passwordResets = Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [];
  parsed.drivers = Array.isArray(parsed.drivers) ? parsed.drivers : [];
  parsed.sellers = Array.isArray(parsed.sellers) ? parsed.sellers : [];
  parsed.buyerProfiles = Array.isArray(parsed.buyerProfiles) ? parsed.buyerProfiles : [];
  parsed.kycDocuments = Array.isArray(parsed.kycDocuments) ? parsed.kycDocuments : [];
  parsed.vehicleCategories = Array.isArray(parsed.vehicleCategories) ? parsed.vehicleCategories : defaults.vehicleCategories;
  parsed.serviceAreas = Array.isArray(parsed.serviceAreas) ? parsed.serviceAreas : defaults.serviceAreas;
  parsed.coupons = Array.isArray(parsed.coupons) ? parsed.coupons : defaults.coupons;
  parsed.deliveries = Array.isArray(parsed.deliveries) ? parsed.deliveries : [];
  parsed.dispatchOffers = Array.isArray(parsed.dispatchOffers) ? parsed.dispatchOffers : [];
  parsed.orders = Array.isArray(parsed.orders) ? parsed.orders : [];
  parsed.payments = Array.isArray(parsed.payments) ? parsed.payments : [];
  parsed.processedWebhookIds = Array.isArray(parsed.processedWebhookIds) ? parsed.processedWebhookIds : [];
  parsed.refunds = Array.isArray(parsed.refunds) ? parsed.refunds : [];
  parsed.settlements = Array.isArray(parsed.settlements) ? parsed.settlements : [];
  parsed.payouts = Array.isArray(parsed.payouts) ? parsed.payouts : [];
  parsed.notifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
  parsed.conversations = Array.isArray(parsed.conversations) ? parsed.conversations : [];
  parsed.messages = parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {};
  parsed.favorites = parsed.favorites && typeof parsed.favorites === 'object' ? parsed.favorites : {};
  parsed.addresses = Array.isArray(parsed.addresses) ? parsed.addresses : [];
  parsed.paymentMethods = Array.isArray(parsed.paymentMethods) ? parsed.paymentMethods : [];
  parsed.supportTickets = Array.isArray(parsed.supportTickets) ? parsed.supportTickets : [];
  parsed.disputes = Array.isArray(parsed.disputes) ? parsed.disputes : [];
  parsed.subscriptionPlans = Array.isArray(parsed.subscriptionPlans) ? parsed.subscriptionPlans : defaults.subscriptionPlans;
  parsed.userSubscriptions = Array.isArray(parsed.userSubscriptions) ? parsed.userSubscriptions : [];
  parsed.adminLogs = Array.isArray(parsed.adminLogs) ? parsed.adminLogs : [];
  parsed.businessAccounts = Array.isArray(parsed.businessAccounts) ? parsed.businessAccounts : defaults.businessAccounts;
  parsed.recurringBookings = Array.isArray(parsed.recurringBookings) ? parsed.recurringBookings : defaults.recurringBookings;
  parsed.enterpriseApiKeys = Array.isArray(parsed.enterpriseApiKeys) ? parsed.enterpriseApiKeys : defaults.enterpriseApiKeys;
  parsed.referralTransactions = Array.isArray(parsed.referralTransactions) ? parsed.referralTransactions : defaults.referralTransactions;
  parsed.withdrawalRequests = Array.isArray(parsed.withdrawalRequests) ? parsed.withdrawalRequests : defaults.withdrawalRequests;

  // Restore nested empty arrays stripped by Firebase RTDB
  parsed.deliveries = parsed.deliveries.map(d => ({
    ...d,
    stops: Array.isArray(d.stops) ? d.stops : [],
    parcelPhotos: Array.isArray(d.parcelPhotos) ? d.parcelPhotos : [],
    timeline: Array.isArray(d.timeline) ? d.timeline : [],
    locationHistory: Array.isArray(d.locationHistory) ? d.locationHistory : [],
  }));
  parsed.conversations = parsed.conversations.map(c => ({
    ...c,
    blockedByIds: Array.isArray(c.blockedByIds) ? c.blockedByIds : [],
    reportedByIds: Array.isArray(c.reportedByIds) ? c.reportedByIds : [],
    unreadBy: c.unreadBy && typeof c.unreadBy === 'object' ? c.unreadBy : {},
    activityLog: Array.isArray(c.activityLog) ? c.activityLog : [],
  }));
  parsed.listings = (Array.isArray(parsed.listings) ? parsed.listings : []).map(l => ({
    ...l,
    images: Array.isArray(l.images) ? l.images : [],
  }));

  parsed.settings = { ...defaults.settings, ...(parsed.settings || {}) };
  parsed.users = (parsed.users || []).map((u, idx) => ({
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
  for (const defUser of defaults.users) {
    if (!parsed.users.some(u => u.id === defUser.id)) parsed.users.push(defUser);
  }
  for (const defDrv of defaults.drivers) {
    if (!parsed.drivers.some(d => d.id === defDrv.id)) parsed.drivers.push(defDrv);
  }
  for (const defDel of defaults.deliveries) {
    if (!parsed.deliveries.some(d => d.id === defDel.id)) parsed.deliveries.push(defDel);
  }

  let migratedListings = false;
  parsed.listings = Array.isArray(parsed.listings) ? parsed.listings : [];
  if (!parsed.recoveredListingsRestoredV1) {
    let addedCount = 0;
    for (const defListing of defaults.listings) {
      if (!parsed.listings.some(l => l.id === defListing.id)) {
        parsed.listings.push(defListing);
        addedCount += 1;
      }
    }
    parsed.recoveredListingsRestoredV1 = true;
    parsed.categoryListingsSeededV2 = true;
    migratedListings = true;
    if (addedCount > 0) {
      console.log(`[PORTEX DB] Restored ${addedCount} missing recovered seller listing(s).`);
    }
  } else if (!parsed.categoryListingsSeededV2) {
    const categorySeedIds = new Set(['lst-106', 'lst-107', 'lst-108']);
    let addedCount = 0;
    for (const defListing of defaults.listings) {
      if (categorySeedIds.has(defListing.id) && !parsed.listings.some(l => l.id === defListing.id)) {
        parsed.listings.push(defListing);
        addedCount += 1;
      }
    }
    parsed.categoryListingsSeededV2 = true;
    migratedListings = true;
    if (addedCount > 0) {
      console.log(`[PORTEX DB] Seeded ${addedCount} missing category listing(s) (appliances/commercial/books).`);
    }
  }

  const dedupeById = <T extends { id: string }>(arr: T[]): T[] => {
    const seen = new Set<string>();
    const out: T[] = [];
    for (const item of arr) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  };
  parsed.users = dedupeById(parsed.users);
  parsed.drivers = dedupeById(parsed.drivers);
  parsed.deliveries = dedupeById(parsed.deliveries);
  parsed.listings = dedupeById(parsed.listings);

  return { db: normalizePlatformDatabase(parsed), migratedListings };
}

function hydrateParsedDatabase(parsed: PlatformDatabase): PlatformDatabase {
  return hydrateParsedDatabaseWithMeta(parsed).db;
}

const waitMs = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function syncPlatformDbFromCloud(force = false): Promise<PlatformDatabase> {
  const backend = getActiveCloudBackend();
  if (backend === 'LOCAL_JSON') {
    globalThis.__portex_cloud_hydrated = true;
    return readPlatformDb();
  }

  void force;
  if (backend === 'FIREBASE_RTDB') {
    const fb = getFirebaseRtdbConfig()!;
    try {
      // Lightweight freshness check (~30 bytes) to minimize RTDB download egress
      if (
        !force &&
        globalThis.__portex_cloud_hydrated &&
        globalThis.__portex_platform_db &&
        globalThis.__portex_firebase_updated_at
      ) {
        const metaRes = await firebaseRtdbFetch(fb, `${CLOUD_STATE_KEY}/meta/updatedAt.json`);
        if (metaRes.ok) {
          const remoteTs = (await metaRes.json()) as string | null;
          if (remoteTs && sameInstant(remoteTs, globalThis.__portex_firebase_updated_at)) {
            globalThis.__portex_last_cloud_error = undefined;
            return globalThis.__portex_platform_db;
          }
        } else {
          const errText = (await metaRes.text()).slice(0, 240);
          globalThis.__portex_last_cloud_error = `HTTP ${metaRes.status}: ${errText}`;
          console.error('[PORTEX FIREBASE] Meta sync failed:', metaRes.status, errText);
          return readPlatformDb();
        }
      }

      const res = await firebaseRtdbFetch(fb, `${CLOUD_STATE_KEY}.json`);
      if (res.ok) {
        const payload = (await res.json()) as {
          meta?: { updatedAt?: string };
          data?: PlatformDatabase;
        } | null;

        if (!payload) {
          const fresh = readPlatformDb();
          globalThis.__portex_cloud_hydrated = true;
          globalThis.__portex_last_cloud_error = undefined;
          await flushPlatformDbToCloud(fresh, { allowInitialSeedFlush: true });
          return fresh;
        }

        const data = payload.data;
        const remoteTs = payload.meta?.updatedAt;
        if (data && Array.isArray(data.users) && Array.isArray(data.vehicleCategories)) {
          const { db: normalized, migratedListings } = hydrateParsedDatabaseWithMeta(data);
          globalThis.__portex_platform_db = normalized;
          globalThis.__portex_cloud_hydrated = true;
          globalThis.__portex_firebase_updated_at = remoteTs || new Date().toISOString();
          globalThis.__portex_last_cloud_error = undefined;
          if (migratedListings) {
            await flushPlatformDbToCloud(normalized);
          }
          return normalized;
        }
      }
      const errText = (await res.text()).slice(0, 240);
      globalThis.__portex_last_cloud_error = `HTTP ${res.status}: ${errText}`;
      console.error('[PORTEX FIREBASE] Sync read failed:', res.status, errText);
    } catch (err: any) {
      globalThis.__portex_last_cloud_error = String(err?.message || err).slice(0, 240);
      console.error('[PORTEX FIREBASE] Sync read error:', err);
    }
    return readPlatformDb();
  }

  if (backend === 'SUPABASE_REST') {
    const sb = getSupabaseRestConfig()!;
    try {
      // Lightweight freshness check (~60 bytes) to avoid re-downloading the full JSON blob on every poll
      if (
        !force &&
        globalThis.__portex_cloud_hydrated &&
        globalThis.__portex_platform_db &&
        globalThis.__portex_supabase_updated_at
      ) {
        const metaRes = await fetch(
          `${sb.url}/rest/v1/portex_platform_state?key=eq.${encodeURIComponent(CLOUD_STATE_KEY)}&select=updated_at`,
          {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            cache: 'no-store',
          }
        );
        if (metaRes.ok) {
          const metaRows = (await metaRes.json()) as Array<{ updated_at?: string }>;
          const remoteTs = Array.isArray(metaRows) ? metaRows[0]?.updated_at : undefined;
          if (sameInstant(remoteTs, globalThis.__portex_supabase_updated_at)) {
            globalThis.__portex_last_cloud_error = undefined;
            return globalThis.__portex_platform_db;
          }
        } else {
          const errText = (await metaRes.text()).slice(0, 240);
          globalThis.__portex_last_cloud_error = `HTTP ${metaRes.status}: ${errText}`;
          console.error('[PORTEX SUPABASE] Meta sync failed:', metaRes.status, errText);
          return readPlatformDb();
        }
      }

      const res = await fetch(
        `${sb.url}/rest/v1/portex_platform_state?key=eq.${encodeURIComponent(CLOUD_STATE_KEY)}&select=data,updated_at`,
        {
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{ data?: PlatformDatabase; updated_at?: string }>;
        const data = Array.isArray(rows) ? rows[0]?.data : undefined;
        const remoteTs = Array.isArray(rows) ? rows[0]?.updated_at : undefined;
        if (data && Array.isArray(data.users) && Array.isArray(data.vehicleCategories)) {
          const { db: normalized, migratedListings } = hydrateParsedDatabaseWithMeta(data);
          globalThis.__portex_platform_db = normalized;
          globalThis.__portex_cloud_hydrated = true;
          globalThis.__portex_supabase_updated_at = remoteTs;
          globalThis.__portex_last_cloud_error = undefined;
          if (migratedListings) {
            await flushPlatformDbToCloud(normalized);
          }
          return normalized;
        }
        if (Array.isArray(rows) && rows.length === 0) {
          const fresh = readPlatformDb();
          globalThis.__portex_cloud_hydrated = true;
          globalThis.__portex_last_cloud_error = undefined;
          await flushPlatformDbToCloud(fresh, { allowInitialSeedFlush: true });
          return fresh;
        }
      }
      const errText = (await res.text()).slice(0, 240);
      globalThis.__portex_last_cloud_error = `HTTP ${res.status}: ${errText}`;
      console.error('[PORTEX SUPABASE] Sync read failed:', res.status, errText);
    } catch (err: any) {
      globalThis.__portex_last_cloud_error = String(err?.message || err).slice(0, 240);
      console.error('[PORTEX SUPABASE] Sync read error:', err);
    }
    return readPlatformDb();
  }

  if (backend === 'POSTGRESQL') {
    try {
      const pool = await getPgStatePool();
      if (pool) {
        const res = await pool.query(`SELECT data FROM portex_platform_state WHERE key = $1 LIMIT 1`, [
          CLOUD_STATE_KEY,
        ]);
        if (res.rows.length > 0 && res.rows[0].data) {
          const parsed = res.rows[0].data as PlatformDatabase;
          if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.vehicleCategories)) {
            const { db: normalized, migratedListings } = hydrateParsedDatabaseWithMeta(parsed);
            globalThis.__portex_platform_db = normalized;
            globalThis.__portex_cloud_hydrated = true;
            try {
              fs.writeFileSync(getStorageFilePath(), JSON.stringify(normalized), 'utf-8');
            } catch {}
            if (migratedListings) {
              await flushPlatformDbToCloud(normalized);
            }
            return normalized;
          }
        } else {
          const fresh = readPlatformDb();
          globalThis.__portex_cloud_hydrated = true;
          await flushPlatformDbToCloud(fresh, { allowInitialSeedFlush: true });
          return fresh;
        }
      }
    } catch (err) {
      console.error('[PORTEX PG] Sync read fallback:', err);
    }
    return readPlatformDb();
  }

  if (backend === 'REDIS_REST') {
    const redis = getRedisRestConfig()!;
    try {
      const res = await fetch(`${redis.url}/get/${encodeURIComponent(CLOUD_STATE_KEY)}`, {
        headers: { Authorization: `Bearer ${redis.token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string | null };
        if (typeof json.result === 'string' && json.result.length > 2) {
          const parsed = JSON.parse(json.result) as PlatformDatabase;
          if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.vehicleCategories)) {
            const { db: normalized, migratedListings } = hydrateParsedDatabaseWithMeta(parsed);
            globalThis.__portex_platform_db = normalized;
            globalThis.__portex_cloud_hydrated = true;
            try {
              fs.writeFileSync(getStorageFilePath(), JSON.stringify(normalized), 'utf-8');
            } catch {}
            if (migratedListings) {
              await flushPlatformDbToCloud(normalized);
            }
            return normalized;
          }
        } else if (json.result === null) {
          const fresh = readPlatformDb();
          globalThis.__portex_cloud_hydrated = true;
          await flushPlatformDbToCloud(fresh, { allowInitialSeedFlush: true });
          return fresh;
        }
      }
    } catch (err) {
      console.error('[PORTEX REDIS] Sync read fallback:', err);
    }
    return readPlatformDb();
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await blobGet(BLOB_DB_PATHNAME, {
        access: 'private',
        useCache: false,
        ifNoneMatch: !force && attempt === 0 ? globalThis.__portex_blob_etag : undefined,
      });

      if (!res) {
        const fresh = readPlatformDb();
        globalThis.__portex_cloud_hydrated = true;
        await flushPlatformDbToCloud(fresh, { allowInitialSeedFlush: true });
        return fresh;
      }

      if (res.statusCode === 304 && globalThis.__portex_platform_db) {
        globalThis.__portex_cloud_hydrated = true;
        return globalThis.__portex_platform_db;
      }

      if (res.statusCode === 200 && res.stream) {
        const rawText = await new Response(res.stream).text();
        const parsed = JSON.parse(rawText) as PlatformDatabase;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.vehicleCategories)) {
          const { db: normalized, migratedListings } = hydrateParsedDatabaseWithMeta(parsed);
          globalThis.__portex_platform_db = normalized;
          globalThis.__portex_blob_etag = res.blob.etag;
          globalThis.__portex_cloud_hydrated = true;
          try {
            fs.writeFileSync(getStorageFilePath(), JSON.stringify(normalized), 'utf-8');
          } catch {}
          if (migratedListings) {
            await flushPlatformDbToCloud(normalized);
          }
          return normalized;
        }
      }
    } catch (err: any) {
      const msg = String(err?.message || err);
      if (msg.includes('403')) {
        console.error('[PORTEX BLOB] Blob store access denied (403):', msg);
        break;
      }
      if (attempt === 2) {
        console.error('[PORTEX BLOB] Sync read fallback after 3 attempts:', err);
      } else {
        await waitMs(150 * (attempt + 1));
      }
    }
  }
  return readPlatformDb();
}

export async function flushPlatformDbToCloud(
  explicitDb?: PlatformDatabase,
  options?: { allowInitialSeedFlush?: boolean }
): Promise<boolean> {
  const backend = getActiveCloudBackend();
  if (backend === 'LOCAL_JSON') return true;

  // Prevent cold isolate fallback state from accidentally overwriting live cloud records
  if (!globalThis.__portex_cloud_hydrated && !options?.allowInitialSeedFlush) {
    console.warn('[PORTEX CLOUD] Refusing flush from unhydrated cold isolate to prevent overwriting cloud data.');
    return false;
  }

  const dbToWrite = explicitDb || readPlatformDb();
  if (backend === 'FIREBASE_RTDB') {
    const fb = getFirebaseRtdbConfig()!;
    const writeTs = new Date().toISOString();
    try {
      const res = await firebaseRtdbFetch(fb, `${CLOUD_STATE_KEY}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          meta: {
            updatedAt: writeTs,
            schemaVersion: 1,
          },
          data: dbToWrite,
        }),
      });
      if (!res.ok) {
        const errText = (await res.text()).slice(0, 240);
        globalThis.__portex_last_cloud_error = `HTTP ${res.status}: ${errText}`;
        console.error('[PORTEX FIREBASE] Flush failed:', res.status, errText);
        return false;
      }
      globalThis.__portex_firebase_updated_at = writeTs;
      globalThis.__portex_last_cloud_error = undefined;
      return true;
    } catch (err: any) {
      globalThis.__portex_last_cloud_error = String(err?.message || err).slice(0, 240);
      console.error('[PORTEX FIREBASE] Flush error:', err);
      return false;
    }
  }

  if (backend === 'SUPABASE_REST') {
    const sb = getSupabaseRestConfig()!;
    const writeTs = new Date().toISOString();
    try {
      const res = await fetch(`${sb.url}/rest/v1/portex_platform_state?on_conflict=key`, {
        method: 'POST',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify([
          { key: CLOUD_STATE_KEY, data: dbToWrite, updated_at: writeTs },
        ]),
      });
      if (!res.ok) {
        const errText = (await res.text()).slice(0, 240);
        globalThis.__portex_last_cloud_error = `HTTP ${res.status}: ${errText}`;
        console.error('[PORTEX SUPABASE] Flush failed:', res.status, errText);
        return false;
      }
      globalThis.__portex_supabase_updated_at = writeTs;
      globalThis.__portex_last_cloud_error = undefined;
      return true;
    } catch (err: any) {
      globalThis.__portex_last_cloud_error = String(err?.message || err).slice(0, 240);
      console.error('[PORTEX SUPABASE] Flush error:', err);
      return false;
    }
  }

  if (backend === 'POSTGRESQL') {
    try {
      const pool = await getPgStatePool();
      if (pool) {
        await pool.query(
          `INSERT INTO portex_platform_state (key, data, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [CLOUD_STATE_KEY, JSON.stringify(dbToWrite)]
        );
        return true;
      }
    } catch (err) {
      console.error('[PORTEX PG] Failed persisting platform DB to Postgres:', err);
    }
    return false;
  }

  if (backend === 'REDIS_REST') {
    const redis = getRedisRestConfig()!;
    try {
      const res = await fetch(`${redis.url}/set/${encodeURIComponent(CLOUD_STATE_KEY)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'text/plain',
        },
        body: JSON.stringify(dbToWrite),
      });
      if (!res.ok) {
        console.error('[PORTEX REDIS] Flush failed:', res.status);
        return false;
      }
      return true;
    } catch (err) {
      console.error('[PORTEX REDIS] Failed persisting platform DB to Redis:', err);
      return false;
    }
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await blobPut(BLOB_DB_PATHNAME, JSON.stringify(dbToWrite), {
        access: 'private',
        allowOverwrite: true,
        addRandomSuffix: false,
        contentType: 'application/json',
      });
      globalThis.__portex_blob_etag = res.etag;
      return true;
    } catch (err: any) {
      const msg = String(err?.message || err);
      if (msg.includes('403')) {
        console.error('[PORTEX BLOB] Blob store write denied (403):', msg);
        return false;
      }
      if (attempt === 2) {
        console.error('[PORTEX BLOB] Failed persisting platform DB to Vercel Blob after 3 attempts:', err);
      } else {
        await waitMs(200 * (attempt + 1));
      }
    }
  }
  return false;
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
        const normalized = hydrateParsedDatabase(parsed);
        globalThis.__portex_platform_db = normalized;
        return normalized;
      }
    }
  } catch (err) {
    console.error('[PORTEX DB] Failed loading persisted JSON store:', err);
  }

  const fresh = normalizePlatformDatabase(createInitialDatabase());
  globalThis.__portex_platform_db = fresh;
  try {
    fs.writeFileSync(filePath, JSON.stringify(fresh, null, 2), 'utf-8');
  } catch {}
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
