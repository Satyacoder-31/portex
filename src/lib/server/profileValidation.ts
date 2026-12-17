import type { PlatformDatabase } from './platformStore';
import type { PlatformUserRecord, SellerPartnerRecord } from './platformTypes';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PINCODE_RE = /^\d{6}$/;
const VALID_GENDERS = new Set(['', 'MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']);

export function validateEmailAddress(raw: unknown): string | null {
  const value = String(raw || '').trim().toLowerCase();
  if (!value || value.length > 160 || !EMAIL_RE.test(value)) return null;
  return value;
}

export function validateMobileNumber(raw: unknown): string | null {
  const value = String(raw || '').trim();
  const digits = value.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) return null;
  return value;
}

export function validatePincode(raw: unknown): string | null {
  const value = String(raw || '').trim();
  if (!PINCODE_RE.test(value)) return null;
  return value;
}

export function validateGender(raw: unknown): PlatformUserRecord['gender'] | null {
  const value = String(raw ?? '').trim().toUpperCase();
  if (!VALID_GENDERS.has(value)) return null;
  return value as PlatformUserRecord['gender'];
}

export function validateDateOfBirth(raw: unknown): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const dt = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(dt.getTime()) || dt.getTime() > Date.now()) return null;
  return value;
}

export function buildPublicSellerProfile(db: PlatformDatabase, seller: SellerPartnerRecord) {
  const owner = db.users.find(u => u.id === seller.userId);
  const publishedListings = db.listings.filter(
    l =>
      l.sellerId === seller.userId &&
      l.verificationStatus === 'APPROVED' &&
      l.status === 'ACTIVE'
  );

  // Never expose private email, personal home address, PAN, bank account, or KYC documents.
  return {
    sellerId: seller.id,
    sellerName: seller.sellerName || owner?.fullName || seller.storeName,
    storeName: seller.storeName,
    description: seller.description || '',
    sellerImage: seller.profilePhotoUrl || '',
    shopLogo: seller.shopLogoUrl || '',
    city: seller.city || owner?.city || 'Lucknow',
    state: seller.state || owner?.state || 'Uttar Pradesh',
    businessAddress: seller.address || '',
    contactNumber: seller.contactNumber || '',
    businessEmail: seller.businessEmail || '',
    verificationStatus: seller.kycStatus,
    badgeType: seller.badgeType,
    rating: owner ? 4.9 : 4.8,
    trustScore: seller.trustScore,
    responseRate: seller.responseRate,
    totalSalesCount: seller.totalSalesCount,
    totalPublishedListings: publishedListings.length,
    createdAt: seller.createdAt || owner?.createdAt || new Date().toISOString(),
    updatedAt: seller.updatedAt || seller.createdAt || owner?.createdAt || new Date().toISOString(),
  };
}

export function buildUnifiedProfilePayload(db: PlatformDatabase, userId: string) {
  const user = db.users.find(u => u.id === userId);
  if (!user) return null;

  const addresses = db.addresses.filter(a => a.userId === user.id);
  const defaultAddress = addresses.find(a => a.isDefault) || addresses[0] || null;
  const buyerProfile = db.buyerProfiles.find(bp => bp.userId === user.id) || {
    id: `buyer_${user.id}`,
    userId: user.id,
    displayName: user.fullName,
    defaultAddressId: defaultAddress?.id || null,
    preferredCity: user.city || 'Lucknow',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt || user.createdAt,
  };

  const seller = db.sellers.find(s => s.userId === user.id) || null;
  const favoriteIds = db.favorites[user.id] || [];
  const savedProducts = db.listings
    .filter(l => favoriteIds.includes(l.id))
    .map(l => ({
      id: l.id,
      title: l.title,
      price: l.price,
      category: l.category,
      image: l.images?.[0] || '',
      city: l.location?.city || 'Lucknow',
      status: l.status,
    }));

  const purchaseHistory = db.orders
    .filter(o => o.buyerId === user.id)
    .map(o => ({
      id: o.id,
      orderNumber: o.orderNumber,
      listingId: o.listingId,
      listingTitle: o.listingTitle,
      listingImage: o.listingImage,
      totalAmount: o.totalAmount,
      fulfillmentMode: o.fulfillmentMode,
      paymentStatus: o.paymentStatus,
      escrowStatus: o.escrowStatus,
      createdAt: o.createdAt,
    }));

  const publishedListings = seller
    ? db.listings.filter(
        l =>
          l.sellerId === user.id &&
          l.verificationStatus === 'APPROVED' &&
          l.status === 'ACTIVE'
      )
    : [];

  return {
    commonProfile: {
      userId: user.id,
      fullName: user.fullName,
      profilePicture: user.avatarUrl || '',
      email: user.email,
      mobile: user.phone,
      gender: user.gender || '',
      dateOfBirth: user.dateOfBirth || '',
      city: user.city || 'Lucknow',
      state: user.state || 'Uttar Pradesh',
      pincode: user.pincode || '226010',
      address: user.address || '',
      isVerified: user.isVerified,
      role: user.role,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt || user.createdAt,
    },
    buyerProfile: {
      buyerId: buyerProfile.id,
      userId: buyerProfile.userId,
      displayName: buyerProfile.displayName,
      defaultAddressId: defaultAddress?.id || buyerProfile.defaultAddressId || null,
      defaultDeliveryAddress: defaultAddress
        ? `${defaultAddress.line1}, ${defaultAddress.city}, ${defaultAddress.state} - ${defaultAddress.pincode}`
        : user.address || '',
      preferredCity: buyerProfile.preferredCity || user.city || 'Lucknow',
      createdAt: buyerProfile.createdAt,
      updatedAt: buyerProfile.updatedAt,
    },
    addresses: addresses.map(a => ({
      addressId: a.id,
      userId: a.userId,
      tag: a.tag,
      recipientName: a.recipientName || a.contactName || user.fullName,
      mobile: a.mobile || a.contactPhone || user.phone,
      addressLine: a.line1,
      city: a.city,
      state: a.state,
      pincode: a.pincode,
      isDefault: Boolean(a.isDefault),
      createdAt: a.createdAt || user.createdAt,
    })),
    sellerProfile: seller
      ? {
          sellerId: seller.id,
          userId: seller.userId,
          sellerName: seller.sellerName || user.fullName,
          shopName: seller.storeName || '',
          description: seller.description || '',
          sellerImage: seller.profilePhotoUrl || '',
          shopLogo: seller.shopLogoUrl || '',
          contactNumber: seller.contactNumber || user.phone,
          businessEmail: seller.businessEmail || '',
          businessAddress: seller.address || '',
          city: seller.city || user.city || 'Lucknow',
          state: seller.state || user.state || 'Uttar Pradesh',
          pincode: seller.pincode || user.pincode || '226010',
          verificationStatus: seller.kycStatus,
          badgeType: seller.badgeType,
          rating: 4.9,
          trustScore: seller.trustScore,
          totalSalesCount: seller.totalSalesCount,
          totalPublishedListings: publishedListings.length,
          createdAt: seller.createdAt || user.createdAt,
          updatedAt: seller.updatedAt || seller.createdAt || user.createdAt,
        }
      : null,
    buyerActivity: {
      savedProducts,
      purchaseHistory,
      reviewsSummary: {
        averageRating: 4.9,
        totalReviews: 0,
        status: 'Reviews & feedback integration ready',
      },
    },
  };
}
