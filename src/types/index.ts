export type UserRole = 'BUYER' | 'SELLER' | 'DRIVER' | 'ADMIN' | 'ENTERPRISE';

export type ListingCondition = 'BRAND_NEW' | 'LIKE_NEW' | 'EXCELLENT' | 'GOOD' | 'FAIR';

export type ListingStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'ACTIVE' | 'PAUSED' | 'RESERVED' | 'SOLD' | 'EXPIRED' | 'REJECTED';

export type DeliveryVehicleType =
  | 'TWO_WHEELER'
  | 'THREE_WHEELER_AUTO'
  | 'TATA_ACE_MINI_TRUCK'
  | 'PICKUP_8FT'
  | 'TEMPO_CLOSED'
  | 'EICHER_14FT'
  | 'ELECTRIC_CARGO';

export type DeliveryStatusStage =
  | 'BOOKING_CREATED'
  | 'DRIVER_ASSIGNED'
  | 'DRIVER_ARRIVING_PICKUP'
  | 'ITEM_PICKED_UP'
  | 'IN_TRANSIT'
  | 'NEAR_DESTINATION'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type UserIntent = 'PORTER_PARCEL' | 'MARKETPLACE' | 'ALL_IN_ONE';

export interface PorterUserProfile {
  userType: 'INDIVIDUAL' | 'BUSINESS' | 'ENTERPRISE';
  businessName?: string;
  gstin?: string;
  defaultPickupAddress?: string;
  pickupPincode?: string;
  pickupFloor?: string;
  hasLift?: boolean;
  frequentCargoType?: string;
  preferredVehicle?: DeliveryVehicleType;
  needHelper?: boolean;
  alternatePhone?: string;
}

export interface MarketplaceUserProfile {
  canSell: boolean;
  canBuy: boolean;
  sellerType?: 'INDIVIDUAL' | 'VERIFIED_STORE' | 'DEALER';
  shopOrDisplayName?: string;
  payoutUpiId?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  sellerPickupAddress?: string;
  sellerPickupPincode?: string;
  buyerDeliveryAddress?: string;
  deliveryPincode?: string;
  preferredPayment?: 'ONLINE' | 'COD' | 'UPI' | 'CARD' | 'NETBANKING';
  kycVerified?: boolean;
}

export interface BuyerProfile {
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
  createdAt?: string;
  updatedAt?: string;
}

export interface SellerProfileSummary {
  id: string;
  userId: string;
  storeName: string;
  sellerType?: 'INDIVIDUAL' | 'BUSINESS';
  storeDescription?: string;
  businessCategory?: string;
  profilePhotoUrl?: string;
  shopLogoUrl?: string;
  businessEmail?: string;
  contactPhone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  website?: string;
  gstin?: string;
  upiId?: string;
  kycStatus: string;
  badgeType: string;
  totalSalesCount: number;
  totalRevenue: number;
  responseRate: number;
  trustScore: number;
}

export interface BusinessProfileSummary {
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
  verificationStatus?: 'NOT_SUBMITTED' | 'PENDING_REVIEW' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'EXPIRED';
  verificationNotes?: string;
  bulkPurchasingEnabled?: boolean;
  bulkSellingEnabled?: boolean;
  creditLimit: number;
  usedCredit: number;
  billingCycle: 'WEEKLY' | 'MONTHLY';
  enquiriesCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  password?: string;
  role: UserRole;
  enabledRoles?: UserRole[];
  avatar: string;
  city: string;
  isVerified: boolean;
  rating: number;
  totalDeals: number;
  userIntent?: UserIntent;
  porterProfile?: PorterUserProfile;
  marketplaceProfile?: MarketplaceUserProfile;
  buyerProfile?: BuyerProfile | null;
  sellerProfile?: SellerProfileSummary | null;
  businessProfile?: BusinessProfileSummary | null;
}

export interface Listing {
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
  packageWeightKg?: number;
  dimensions: string; // e.g., "60x40x30 cm"
  status: ListingStatus;
  verificationStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  recommendedVehicle?: DeliveryVehicleType;
  isFeatured?: boolean;
  createdAt: string;
  expiresAt?: string;
  expiryDaysRemaining?: number;
  views: number;
  likes: number;
}

export interface VehicleOption {
  type: DeliveryVehicleType;
  name: string;
  category: 'two_wheeler' | 'three_wheeler' | 'truck' | 'electric';
  tagline: string;
  maxWeightKg: number;
  dimensions: string;
  baseFare: number;
  perKmRate: number;
  etaMins: number;
  iconName: string;
  badge?: string;
  suitableFor: string;
}

export interface DeliveryBooking {
  id: string;
  trackingNumber: string;
  listingId?: string;
  listingTitle?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  driverId?: string;
  driverName?: string;
  driverPhone?: string;
  driverAvatar?: string;
  driverRating?: number;
  driverVehiclePlate?: string;
  driverVehicleModel?: string;
  driverCurrentLocation?: { lat: number; lng: number };
  vehicleType: DeliveryVehicleType;
  vehicleName: string;
  status: DeliveryStatusStage;
  pickup: {
    address: string;
    city: string;
    contactName: string;
    contactPhone: string;
    lat: number;
    lng: number;
    otp: string;
  };
  drop: {
    address: string;
    city: string;
    contactName: string;
    contactPhone: string;
    lat: number;
    lng: number;
    otp: string;
  };
  packageType: string;
  packageWeightKg: number;
  pickupOtp?: string;
  dropOtp?: string;
  vehicleNumber?: string;
  fare?: {
    total: number;
    base?: number;
    perKm?: number;
  };
  dimensions?: string;
  specialInstructions?: string;
  distanceKm: number;
  durationMins: number;
  pricing: {
    baseFare: number;
    distanceFare: number;
    weightSurcharge: number;
    gstAmount: number;
    discount: number;
    totalAmount: number;
  };
  paymentMethod: 'ONLINE_PAYMENT' | 'ONLINE_UPI' | 'CARD' | 'NETBANKING' | 'WALLET' | 'CASH_ON_DELIVERY';
  paymentStatus: 'PAID' | 'PENDING' | 'REFUNDED';
  timeline: {
    stage: DeliveryStatusStage;
    title: string;
    time: string;
    completed: boolean;
    active: boolean;
  }[];
  podImage?: string;
  podSignature?: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  listingId?: string;
  deliveryId?: string;
  content: string;
  imageUrl?: string;
  offerAmount?: number;
  isOffer?: boolean;
  offerStatus?: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'COUNTERED';
  timestamp: string;
  isRead: boolean;
}

export interface ChatConversation {
  id: string;
  contactId: string;
  contactName: string;
  contactAvatar: string;
  contactRole: string;
  lastMessage: string;
  lastTimestamp: string;
  unreadCount: number;
  listingId?: string;
  listingTitle?: string;
  listingPrice?: number;
  listingImage?: string;
  deliveryId?: string;
  isOnline: boolean;
  isAdInactive?: boolean;
  chatExpiresInDays?: number;
  adStatus?: ListingStatus;
}

export interface BusinessProfile {
  legalName: string;
  tradeName: string;
  gstin: string;
  constitution: string;
  principalAddress: string;
  jurisdiction: string;
  dateOfIssue: string;
  supportEmail: string;
  supportPhone: string;
  platformFeePercent: number;
  deliveryCommissionPercent: number;
  taxRatePercent: number;
}
