import type {
  DeliveryVehicleType,
  ListingCondition,
  UserRole,
} from '@/types';

export type KycApprovalStatus =
  | 'NOT_SUBMITTED'
  | 'PENDING_REVIEW'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'EXPIRED';

export type ExtendedDeliveryStage =
  | 'DRAFT'
  | 'AWAITING_PAYMENT'
  | 'CONFIRMED'
  | 'SEARCHING_FOR_DRIVER'
  | 'BOOKING_CREATED'
  | 'DRIVER_ASSIGNED'
  | 'ACCEPTED'
  | 'DRIVER_ARRIVING_PICKUP'
  | 'DRIVER_ARRIVED_PICKUP'
  | 'PICKUP_OTP_VERIFIED'
  | 'ITEM_PICKED_UP'
  | 'IN_TRANSIT'
  | 'REACHED_DESTINATION'
  | 'NEAR_DESTINATION'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERY_OTP_VERIFIED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'DISPUTED';

export interface SavedAddressRecord {
  id: string;
  userId: string;
  tag: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  contactName?: string;
  contactPhone?: string;
  isDefault: boolean;
}

export interface SavedPaymentMethodRecord {
  id: string;
  userId: string;
  type: 'ONLINE' | 'UPI' | 'CARD' | 'NETBANKING';
  label: string;
  maskedValue: string;
  providerTokenRef: string;
  isDefault: boolean;
}

export interface BuyerProfileRecord {
  id: string;
  userId: string;
  displayName: string;
  profilePhotoUrl: string;
  contactEmail?: string;
  contactPhone?: string;
  city?: string;
  state?: string;
  pincode?: string;
  preferredPayment?: 'ONLINE' | 'COD' | 'UPI' | 'CARD' | 'NETBANKING';
  savedProductIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PlatformUserRecord {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  passwordHash: string;
  avatarUrl: string;
  role: UserRole;
  enabledRoles?: UserRole[];
  city: string;
  isVerified: boolean;
  phoneVerified: boolean;
  emailVerified: boolean;
  tokenVersion: number;
  twoFactorEnabled: boolean;
  twoFactorCodeDemo?: string;
  walletBalance: number;
  loyaltyPoints: number;
  referralCode: string;
  referredBy?: string;
  isSuspended: boolean;
  deletedAt?: string | null;
  businessName?: string;
  gstin?: string;
  notifPrefs: {
    sms: boolean;
    email: boolean;
    push: boolean;
    whatsapp: boolean;
  };
  createdAt: string;
}

export interface PlatformSessionRecord {
  id: string;
  userId: string;
  role: UserRole;
  tokenVersion: number;
  userAgent: string;
  ipAddress: string;
  revokedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface AuthOtpRecord {
  id: string;
  identifier: string;
  purpose: 'LOGIN' | 'VERIFY_PHONE' | 'VERIFY_EMAIL' | 'ADMIN_2FA' | 'PASSWORD_RESET';
  otpHash: string;
  sandboxCodePreview?: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface KycDocumentRecord {
  id: string;
  userId: string;
  docType: string;
  docNumber: string;
  fileUrl: string;
  status: KycApprovalStatus;
  reviewNotes?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface DriverVehicleRecord {
  id: string;
  driverId: string;
  vehicleType: DeliveryVehicleType;
  vehicleModel: string;
  regNumber: string;
  maxPayloadKg: number;
  maxLengthCm: number;
  maxWidthCm: number;
  maxHeightCm: number;
  dimensionsLabel: string;
  vehiclePhotos: string[];
  rcNumber: string;
  rcDocUrl?: string;
  insuranceNumber: string;
  insuranceDocUrl?: string;
  fitnessCertNo: string;
  fitnessDocUrl?: string;
  pollutionCertNo: string;
  pucDocUrl?: string;
  otherDocs?: Array<{ name: string; number?: string; fileUrl: string }>;
  kycStatus: KycApprovalStatus;
  reviewNotes?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DriverPartnerRecord {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string;
  avatarUrl: string;
  isOnline: boolean;
  isOnDuty: boolean;
  currentLat: number;
  currentLng: number;
  currentHeading: number;
  currentSpeedKmph: number;
  rating: number;
  totalTrips: number;
  kycStatus: KycApprovalStatus;
  kycReviewNotes?: string;
  vehicleType: DeliveryVehicleType;
  vehicleModel: string;
  vehicleRegNumber: string;
  maxPayloadKg: number;
  activeVehicleId?: string;
  vehicles?: DriverVehicleRecord[];
  aadhaarMasked: string;
  panNumber: string;
  drivingLicense: string;
  rcNumber: string;
  insuranceNumber: string;
  fitnessCertNo: string;
  pollutionCertNo: string;
  bankAccountNo: string;
  bankIfsc: string;
  emergencyContact: string;
  preferredArea: string;
  residentialAddress?: string;
  vehiclePhotos?: string[];
  trackingPermissionGranted?: boolean;
  totalEarnings: number;
  incentivesEarned: number;
  commissionPaid: number;
  withdrawnAmount?: number;
  approvedAt?: string;
  updatedAt: string;
}

export interface SellerPartnerRecord {
  id: string;
  userId: string;
  storeName: string;
  sellerType?: 'INDIVIDUAL' | 'BUSINESS';
  storeDescription?: string;
  businessCategory?: string;
  badgeType: string;
  kycStatus: KycApprovalStatus;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  businessEmail?: string;
  contactPhone?: string;
  website?: string;
  profilePhotoUrl?: string;
  shopLogoUrl?: string;
  identityDocType?: string;
  identityDocNumber?: string;
  identityDocUrl?: string;
  businessDocUrl?: string;
  reviewNotes?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  panNumber: string;
  gstin?: string;
  bankAccountNo: string;
  bankIfsc: string;
  upiId: string;
  totalSalesCount: number;
  totalRevenue: number;
  responseRate: number;
  trustScore: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface VehicleCategoryConfig {
  type: DeliveryVehicleType;
  name: string;
  subtitle: string;
  imageUrl: string;
  suitableGoods: string[];
  maxPayloadKg: number;
  maxLengthCm?: number;
  maxWidthCm?: number;
  maxHeightCm?: number;
  dimensionsLabel: string;
  baseFare: number;
  perKmRate: number;
  minimumFare: number;
  waitingChargePerMin: number;
  loadingCharge: number;
  extraWeightChargePerKg: number;
  freeWeightKg: number;
  etaBaseMinutes: number;
  avgSpeedKmph: number;
  isAvailable: boolean;
}

export interface ServiceAreaConfig {
  id: string;
  city: string;
  state: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  dispatchRadiusKm: number;
  peakMultiplier: number;
  isActive: boolean;
  enabledServices?: string[];
}

export interface DeliveryStopPoint {
  id: string;
  stopOrder: number;
  stopType: 'PICKUP' | 'WAYPOINT' | 'DROP';
  address: string;
  lat: number;
  lng: number;
  contactName?: string;
  contactPhone?: string;
  notes?: string;
  arrivedAt?: string;
}

export interface FareBreakdown {
  baseFare: number;
  distanceFare: number;
  weightSurcharge: number;
  loadingCharge: number;
  waitingCharge: number;
  multiStopCharge: number;
  tollCharge: number;
  peakSurcharge: number;
  membershipDiscount: number;
  promoDiscount: number;
  subtotal: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  driverEarning: number;
  platformCommission: number;
  platformCharge?: number;
  incentiveBonus?: number;
  estimatedEtaMins: number;
  driverArrivalMins: number;
}

export interface DeliveryAssignmentOffer {
  id: string;
  deliveryId: string;
  driverId: string;
  driverName: string;
  status: 'OFFERED' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED_TAKEN';
  distanceKm: number;
  offeredFare: number;
  expiresAt: string;
  respondedAt?: string;
  createdAt: string;
}

export interface DeliveryOtpHashRecord {
  otpType: 'PICKUP' | 'DELIVERY';
  otpHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  verifiedAt?: string;
  customerPreviewCode?: string; // Returned strictly to customer/sender UI, stripped for driver!
}

export interface DeliveryLocationPing {
  lat: number;
  lng: number;
  heading: number;
  speedKmph: number;
  accuracyM?: number;
  recordedAt: string;
}

export interface ShipmentItemRecord {
  id: string;
  name: string;
  category: string;
  description?: string;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  quantity: number;
  isFragile: boolean;
  specialInstructions?: string;
  photos?: string[];
}

export interface PlatformDeliveryRecord {
  id: string;
  trackingNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  driverId?: string;
  driverName?: string;
  driverPhone?: string;
  driverAvatar?: string;
  driverVehicleId?: string;
  driverVehicleModel?: string;
  driverVehicleNo?: string;
  driverRating?: number;
  driverLat?: number;
  driverLng?: number;
  driverHeading?: number;
  driverSpeedKmph?: number;
  vehicleType: DeliveryVehicleType;
  vehicleName: string;
  status: ExtendedDeliveryStage;
  pickup: {
    address: string;
    city: string;
    contactName: string;
    contactPhone: string;
    lat: number;
    lng: number;
  };
  drop: {
    address: string;
    city: string;
    contactName: string;
    contactPhone: string;
    lat: number;
    lng: number;
  };
  stops: DeliveryStopPoint[];
  shipmentItems?: ShipmentItemRecord[];
  packageType: string;
  packageCategory: string;
  packageWeightKg: number;
  packageQuantity?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  isFragile?: boolean;
  dimensions: string;
  parcelPhotos: string[];
  specialInstructions?: string;
  needLoadingHelper: boolean;
  scheduledFor?: string;
  distanceKm: number;
  durationMins: number;
  routeSource: 'OLA_MAPS' | 'OSRM_LIVE' | 'HAVERSINE_FALLBACK';
  pricingVersion?: number;
  pricing: FareBreakdown;
  promoCode?: string;
  cancellationFee?: number;
  cancellationReason?: string;
  cancelledByRole?: UserRole;
  sosIncidents?: Array<{
    id: string;
    severity: 'EMERGENCY' | 'BREAKDOWN' | 'ACCIDENT' | 'CUSTOMER_UNREACHABLE';
    note: string;
    reportedAt: string;
    lat?: number;
    lng?: number;
    resolved: boolean;
  }>;
  businessAccountId?: string;
  recurringScheduleId?: string;
  paymentMethod: string;
  paymentStatus: 'PENDING' | 'AUTHORIZED' | 'PAID' | 'FAILED' | 'REFUNDED';
  paymentId?: string;
  dispatchRadiusKm: number;
  dispatchAttempts: number;
  otps: {
    pickup: DeliveryOtpHashRecord;
    delivery: DeliveryOtpHashRecord;
  };
  proofOfDelivery?: {
    receiverName: string;
    signatureDataUrl?: string;
    deliveryPhotoUrl?: string;
    pickupParcelPhotoUrl?: string;
    packageCondition?: string;
    verifiedLat?: number;
    verifiedLng?: number;
    deliveredAt: string;
  };
  timeline: Array<{
    stage: ExtendedDeliveryStage;
    timestamp: string;
    label: string;
    completed: boolean;
    note?: string;
    lat?: number;
    lng?: number;
  }>;
  locationHistory: DeliveryLocationPing[];
  customerRating?: number;
  customerFeedback?: string;
  linkedOrderId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformListingRecord {
  id: string;
  title: string;
  description: string;
  price: number;
  originalPrice?: number;
  condition: ListingCondition;
  category: string;
  subCategory?: string;
  images: string[];
  sellerId: string;
  sellerName: string;
  sellerAvatar: string;
  sellerRating: number;
  sellerIsVerified: boolean;
  sellerPhone: string;
  location: {
    address: string;
    city: string;
    state: string;
    pincode: string;
    lat: number;
    lng: number;
  };
  weightKg: number;
  dimensions: string;
  eligibleForDelivery: boolean;
  recommendedVehicle: DeliveryVehicleType;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'ACTIVE' | 'PAUSED' | 'RESERVED' | 'SOLD' | 'REJECTED';
  verificationStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  moderationReason?: string;
  isFeatured: boolean;
  views: number;
  likes: number;
  createdAt: string;
  updatedAt: string;
}

export type OrderFulfillmentMode = 'PORTER_DELIVERY' | 'SELF_PICKUP';

export interface PlatformOrderRecord {
  id: string;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  fulfillmentMode: OrderFulfillmentMode;
  selfPickupStatus?: 'AWAITING_SELLER_CONFIRM' | 'READY_FOR_PICKUP' | 'COMPLETED';
  handoverCodeHash?: string;
  handoverCodePreview?: string;
  sellerConfirmedAt?: string;
  handoverCompletedAt?: string;
  sellerAddress?: string;
  sellerPhone?: string;
  productPrice: number;
  deliveryFee: number;
  platformFee: number;
  taxAmount: number;
  totalAmount: number;
  paymentId?: string;
  paymentMethod: string;
  paymentStatus: 'PENDING' | 'CAPTURED' | 'REFUNDED' | 'FAILED';
  escrowStatus: 'NONE' | 'HELD_IN_PROVIDER_SETTLEMENT' | 'RELEASE_ELIGIBLE' | 'SETTLED' | 'REFUNDED' | 'DISPUTED';
  providerTransferRef?: string;
  deliveryId?: string;
  buyerConfirmedAt?: string;
  disputeWindowEndsAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DriverEarningRecord {
  id: string;
  driverId: string;
  deliveryId: string;
  trackingNumber: string;
  vehicleType: DeliveryVehicleType;
  customerFare: number;
  platformCharge: number;
  commissionDeduction: number;
  incentiveBonus: number;
  otherDeductions: number;
  netEarning: number;
  status: 'PENDING' | 'AVAILABLE' | 'SETTLED';
  settledPayoutId?: string;
  createdAt: string;
}

export interface AdminVerificationLogRecord {
  id: string;
  adminId: string;
  adminName: string;
  targetType: 'DRIVER' | 'DRIVER_VEHICLE' | 'SELLER' | 'LISTING';
  targetId: string;
  targetUserId?: string;
  decision: KycApprovalStatus | 'APPROVED' | 'REJECTED';
  reason?: string;
  createdAt: string;
}

export interface PlatformPaymentRecord {
  id: string;
  userId: string;
  entityType: 'DELIVERY' | 'ORDER' | 'SUBSCRIPTION';
  entityId: string;
  provider: 'RAZORPAY' | 'WALLET' | 'SANDBOX_UPI';
  providerOrderId: string;
  providerPaymentId?: string;
  signature?: string;
  idempotencyKey: string;
  method: string;
  amount: number;
  currency: 'INR';
  status: 'PENDING' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  webhookVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformRefundRecord {
  id: string;
  paymentId: string;
  entityType: string;
  entityId: string;
  amount: number;
  reason: string;
  status: 'INITIATED' | 'PROCESSED' | 'FAILED';
  providerRefundId: string;
  createdAt: string;
}

export interface PlatformPayoutRecord {
  id: string;
  driverId: string;
  driverName: string;
  amount: number;
  bankAccount: string;
  status: 'PENDING' | 'PROCESSING' | 'PAID' | 'COMPLETED' | 'FAILED' | 'REVERSED';
  referenceId: string;
  createdAt: string;
}

export interface PlatformSettlementRecord {
  id: string;
  sellerId: string;
  sellerName: string;
  orderId: string;
  grossAmount: number;
  feeAmount: number;
  netAmount: number;
  status: 'PENDING' | 'RELEASED' | 'FAILED';
  referenceId: string;
  settledAt?: string;
  createdAt: string;
}

export interface NegotiationActivityRecord {
  id: string;
  actorId?: string;
  actorName: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface PlatformConversationRecord {
  id: string;
  participant1Id: string;
  participant2Id: string;
  participant1Name: string;
  participant2Name: string;
  participant1Role: UserRole;
  participant2Role: UserRole;
  participant1Avatar: string;
  participant2Avatar: string;
  listingId?: string;
  listingTitle?: string;
  listingPrice?: number;
  listingImage?: string;
  deliveryId?: string;
  blockedByIds: string[];
  reportedByIds: string[];
  unlockedByIds?: string[];
  agreedPrice?: number;
  agreedOfferMessageId?: string;
  agreedAt?: string;
  lastActiveBy?: Record<string, string>;
  activityLog?: NegotiationActivityRecord[];
  lastMessage: string;
  unreadBy: Record<string, number>;
  updatedAt: string;
}

export interface PlatformMessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  imageUrl?: string;
  offerAmount?: number;
  offerStatus?: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  offerExpiresAt?: string;
  offerExtendedCount?: number;
  messageCategory?: 'QUESTION' | 'OFFER' | 'COUNTER' | 'SYSTEM' | 'TEXT';
  isAutoReply?: boolean;
  isRead: boolean;
  createdAt: string;
}

export interface WalletTransactionRecord {
  id: string;
  userId: string;
  amount: number;
  type: 'TOPUP' | 'CHAT' | 'REFUND' | 'BONUS' | 'ORDER';
  description: string;
  balanceAfter: number;
  referenceId?: string;
  createdAt: string;
}

export interface PlatformNotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  channel: 'IN_APP' | 'SMS' | 'EMAIL' | 'PUSH' | 'WHATSAPP';
  type: string;
  actionUrl?: string;
  conversationId?: string;
  dedupeKey?: string;
  isRead: boolean;
  providerStatus: 'DELIVERED' | 'SANDBOX_LOGGED';
  createdAt: string;
}

export interface PlatformSubscriptionPlan {
  id: string;
  code: 'FREE' | 'BASIC' | 'ELITE_BUYER';
  name: string;
  priceMonthly: number;
  durationDays: number;
  deliveryDiscountPct: number;
  dispatchPriority: boolean;
  maxListings: number;
  benefits: string[];
  isActive: boolean;
}

export interface UserSubscriptionRecord {
  id: string;
  userId: string;
  planCode: 'FREE' | 'BASIC' | 'ELITE_BUYER';
  planName: string;
  status: 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
  pricePaid: number;
  startsAt: string;
  expiresAt: string;
  autoRenew: boolean;
  paymentId?: string;
}

export interface PlatformCoupon {
  id: string;
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FLAT';
  discountValue: number;
  maxDiscount?: number;
  minOrderAmount: number;
  usageLimit?: number;
  usedCount: number;
  expiresAt?: string;
  eligibleVehicleTypes?: DeliveryVehicleType[];
  isActive: boolean;
}

export interface PlatformDisputeRecord {
  id: string;
  raisedById: string;
  raisedByName: string;
  orderId?: string;
  deliveryId?: string;
  title: string;
  description: string;
  status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED_REFUND' | 'RESOLVED_RELEASE' | 'REJECTED';
  resolution?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformSupportTicket {
  id: string;
  userId?: string;
  name: string;
  email: string;
  phone?: string;
  category: 'LOGISTICS' | 'PAYMENT' | 'MARKETPLACE' | 'GRIEVANCE' | 'SAFETY';
  subject: string;
  message: string;
  refCode?: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  adminReply?: string;
  createdAt: string;
}

export interface PlatformAdminLog {
  id: string;
  adminId: string;
  adminName: string;
  action: string;
  module: string;
  details: string;
  createdAt: string;
}

export interface PlatformBusinessSettings {
  legalName: string;
  tradeName: string;
  gstin: string;
  principalAddress: string;
  grievanceOfficerName: string;
  grievanceOfficerEmail: string;
  grievanceOfficerPhone: string;
  platformFeePercent: number;
  deliveryCommissionPercent: number;
  gstRatePercent: number;
  defaultDispatchRadiusKm: number;
  maxDispatchRadiusKm: number;
  multiStopFeePerStop: number;
  waitingFreeMinutes: number;
  pricingVersion: number;
  cancellationFeeAmount: number;
  freeCancelWindowMinutes: number;
  referralBonusPoints: number;
  referralRewardInr: number;
  nightSurchargePercent: number;
  nightHoursEnabled: boolean;
  driverPlatformChargeFlat?: number;
  driverIncentivePerTrip?: number;
}

export interface BusinessDockLocation {
  id: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  contactName: string;
  contactPhone: string;
}

export interface BusinessTeamMember {
  id: string;
  name: string;
  email: string;
  role: 'OWNER' | 'DISPATCHER' | 'ACCOUNTANT' | 'VIEWER';
  addedAt: string;
}

export interface BusinessEnquiryRecord {
  id: string;
  subject: string;
  productOrCargo: string;
  quantity: string;
  status: 'OPEN' | 'QUOTED' | 'ACCEPTED' | 'CLOSED';
  createdAt: string;
}

export interface BusinessAccountRecord {
  id: string;
  ownerUserId: string;
  companyName: string;
  businessLogoUrl?: string;
  businessDescription?: string;
  gstin: string;
  billingEmail: string;
  contactPhone?: string;
  billingAddress: string;
  city?: string;
  state?: string;
  pincode?: string;
  verificationStatus?: KycApprovalStatus;
  verificationNotes?: string;
  bulkPurchasingEnabled?: boolean;
  bulkSellingEnabled?: boolean;
  enquiries?: BusinessEnquiryRecord[];
  creditLimit: number;
  usedCredit: number;
  billingCycle: 'WEEKLY' | 'MONTHLY';
  docks: BusinessDockLocation[];
  teamMembers: BusinessTeamMember[];
  createdAt: string;
  updatedAt: string;
}

export interface RecurringBookingRecord {
  id: string;
  userId: string;
  businessAccountId?: string;
  title: string;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  vehicleType: DeliveryVehicleType;
  pickup: {
    address: string;
    city: string;
    contactName: string;
    contactPhone: string;
    lat: number;
    lng: number;
  };
  drop: {
    address: string;
    city: string;
    contactName: string;
    contactPhone: string;
    lat: number;
    lng: number;
  };
  packageType: string;
  packageCategory: string;
  packageWeightKg: number;
  isActive: boolean;
  nextRunAt: string;
  lastRunAt?: string;
  totalRuns: number;
  createdAt: string;
}

export interface EnterpriseApiKeyRecord {
  id: string;
  userId: string;
  businessAccountId: string;
  name: string;
  keyHash: string;
  keyPrefix: string;
  rawKeyPreview?: string;
  webhookUrl?: string;
  isActive: boolean;
  usageCount: number;
  rateLimitPerMin: number;
  lastUsedAt?: string;
  createdAt: string;
}

export interface ReferralTransactionRecord {
  id: string;
  referrerUserId: string;
  referredUserId: string;
  referredUserName: string;
  referralCode: string;
  rewardInr: number;
  pointsAwarded: number;
  status: 'PENDING' | 'CREDITED';
  createdAt: string;
}

export interface WithdrawalRequestRecord {
  id: string;
  driverId: string;
  driverName: string;
  amount: number;
  bankAccountNo: string;
  bankIfsc: string;
  status: 'PENDING' | 'APPROVED' | 'COMPLETED' | 'REJECTED';
  referenceId: string;
  adminNote?: string;
  createdAt: string;
  processedAt?: string;
}
