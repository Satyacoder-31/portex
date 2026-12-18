import { NextResponse } from 'next/server';
import { getEffectiveRoles, requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { KycDocumentRecord, SellerPartnerRecord } from '@/lib/server/platformTypes';
import type { UserRole } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const sellerProfile = db.sellers.find(s => s.userId === auth.user.id) || null;
  const kycDocuments = db.kycDocuments.filter(
    k => k.userId === auth.user.id && k.docType.startsWith('SELLER_')
  );
  const listings = db.listings.filter(l => l.sellerId === auth.user.id);
  const incomingOrders = db.orders
    .filter(o => o.sellerId === auth.user.id)
    .map(o => {
      const del = o.deliveryId ? db.deliveries.find(d => d.id === o.deliveryId) : undefined;
      return {
        ...o,
        delivery: del ? sanitizeDeliveryForViewer(del, auth.user) : undefined,
      };
    });
  const settlements = db.settlements.filter(s =>
    sellerProfile ? s.sellerId === sellerProfile.id || s.sellerId === auth.user.id : false
  );

  return NextResponse.json({
    success: true,
    sellerProfile,
    kycDocuments,
    listings,
    incomingOrders,
    settlements,
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const storeName = String(body.storeName || `${auth.user.fullName}'s Store`).trim();
    const panNumber = String(body.panNumber || '').trim().toUpperCase();
    const identityDocNumber = String(body.identityDocNumber || '').trim();
    const bankAccountNo = String(body.bankAccountNo || '').trim();
    const bankIfsc = String(body.bankIfsc || '').trim().toUpperCase();
    const address = String(body.address || '').trim();

    if (!panNumber || !identityDocNumber || !bankAccountNo || !address) {
      return NextResponse.json(
        {
          success: false,
          error: 'Address, Identity ID number, PAN number, and Bank Account details are required for Seller KYC.',
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    await syncPlatformDbFromCloud();
    const updated = mutatePlatformDb<{ seller: SellerPartnerRecord; docs: KycDocumentRecord[] }>(db => {
      let seller = db.sellers.find(s => s.userId === auth.user.id);
      const user = db.users.find(u => u.id === auth.user.id);
      if (user) {
        const roles = new Set<UserRole>(getEffectiveRoles(user, db));
        roles.add('SELLER');
        user.enabledRoles = Array.from(roles);
      }

      const sellerType = body.sellerType === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL';
      if (!seller) {
        seller = {
          id: `sel_${Date.now()}`,
          userId: auth.user.id,
          storeName,
          sellerType,
          storeDescription: body.storeDescription ? String(body.storeDescription).trim() : undefined,
          businessCategory: body.businessCategory ? String(body.businessCategory).trim() : undefined,
          badgeType: 'PENDING_KYC_SELLER',
          kycStatus: 'PENDING_REVIEW',
          address,
          city: body.city ? String(body.city).trim() : auth.user.city,
          state: body.state ? String(body.state).trim() : undefined,
          pincode: body.pincode ? String(body.pincode).trim() : undefined,
          businessEmail: body.businessEmail ? String(body.businessEmail).trim().toLowerCase() : auth.user.email,
          contactPhone: body.contactPhone ? String(body.contactPhone).trim() : auth.user.phone,
          website: body.website ? String(body.website).trim() : undefined,
          profilePhotoUrl: body.profilePhotoUrl ? String(body.profilePhotoUrl) : '',
          shopLogoUrl: body.shopLogoUrl ? String(body.shopLogoUrl) : '',
          identityDocType: String(body.identityDocType || 'AADHAAR'),
          identityDocNumber,
          identityDocUrl: body.identityDocUrl ? String(body.identityDocUrl) : undefined,
          businessDocUrl: body.businessDocUrl ? String(body.businessDocUrl) : undefined,
          panNumber,
          gstin: body.gstin ? String(body.gstin).toUpperCase() : undefined,
          bankAccountNo,
          bankIfsc,
          upiId: String(body.upiId || ''),
          totalSalesCount: 0,
          totalRevenue: 0,
          responseRate: 100,
          trustScore: 88,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.sellers.unshift(seller);
      } else {
        seller.storeName = storeName;
        seller.sellerType = sellerType;
        seller.storeDescription = body.storeDescription ? String(body.storeDescription).trim() : seller.storeDescription;
        seller.businessCategory = body.businessCategory ? String(body.businessCategory).trim() : seller.businessCategory;
        seller.address = address;
        seller.city = body.city ? String(body.city).trim() : seller.city;
        seller.state = body.state ? String(body.state).trim() : seller.state;
        seller.pincode = body.pincode ? String(body.pincode).trim() : seller.pincode;
        seller.businessEmail = body.businessEmail ? String(body.businessEmail).trim().toLowerCase() : seller.businessEmail;
        seller.contactPhone = body.contactPhone ? String(body.contactPhone).trim() : seller.contactPhone;
        seller.website = body.website ? String(body.website).trim() : seller.website;
        if (typeof body.profilePhotoUrl === 'string' && body.profilePhotoUrl.trim()) {
          seller.profilePhotoUrl = String(body.profilePhotoUrl).trim();
        }
        if (typeof body.shopLogoUrl === 'string' && body.shopLogoUrl.trim()) {
          seller.shopLogoUrl = String(body.shopLogoUrl).trim();
        }
        seller.identityDocType = String(body.identityDocType || seller.identityDocType || 'AADHAAR');
        seller.identityDocNumber = identityDocNumber;
        seller.identityDocUrl = body.identityDocUrl ? String(body.identityDocUrl) : seller.identityDocUrl;
        seller.businessDocUrl = body.businessDocUrl ? String(body.businessDocUrl) : seller.businessDocUrl;
        seller.panNumber = panNumber;
        seller.gstin = body.gstin ? String(body.gstin).toUpperCase() : seller.gstin;
        seller.bankAccountNo = bankAccountNo;
        seller.bankIfsc = bankIfsc;
        seller.upiId = String(body.upiId || seller.upiId || '');
        seller.kycStatus = 'PENDING_REVIEW';
        seller.reviewNotes = undefined;
        seller.updatedAt = nowIso;
      }

      const docs: KycDocumentRecord[] = [
        {
          id: `kyc_sel_id_${Date.now()}`,
          userId: auth.user.id,
          docType: `SELLER_IDENTITY_${seller.identityDocType || 'ID'}`,
          docNumber: identityDocNumber,
          fileUrl:
            seller.identityDocUrl ||
            'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=600&q=80',
          status: 'PENDING_REVIEW',
          createdAt: nowIso,
        },
        {
          id: `kyc_sel_pan_${Date.now() + 1}`,
          userId: auth.user.id,
          docType: 'SELLER_PAN_CARD',
          docNumber: panNumber,
          fileUrl:
            seller.businessDocUrl ||
            'https://images.unsplash.com/photo-1589829085413-56de8ae18c73?auto=format&fit=crop&w=600&q=80',
          status: 'PENDING_REVIEW',
          createdAt: nowIso,
        },
      ];
      db.kycDocuments.unshift(...docs);

      return { seller, docs };
    });

    sendPlatformNotification({
      userId: 'usr_admin_01',
      title: `Seller Verification Submitted: ${storeName}`,
      message: `${auth.user.fullName} submitted PAN/Identity/Bank KYC for Marketplace approval.`,
      type: 'KYC',
      actionUrl: '/admin?tab=marketplace',
      channels: ['IN_APP'],
    });

    await flushPlatformDbToCloud();
    return NextResponse.json({
      success: true,
      sellerProfile: updated.seller,
      kycDocuments: updated.docs,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request, ['SELLER', 'ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const nowIso = new Date().toISOString();

    const updatedSeller = mutatePlatformDb<SellerPartnerRecord | null>(db => {
      const seller = db.sellers.find(s => s.userId === auth.user.id);
      if (!seller) return null;

      if (typeof body.storeName === 'string' && body.storeName.trim()) {
        seller.storeName = body.storeName.trim();
      }
      if (body.sellerType === 'INDIVIDUAL' || body.sellerType === 'BUSINESS') {
        seller.sellerType = body.sellerType;
      }
      if (typeof body.storeDescription === 'string') {
        seller.storeDescription = body.storeDescription.trim();
      }
      if (typeof body.businessCategory === 'string') {
        seller.businessCategory = body.businessCategory.trim();
      }
      if (typeof body.businessEmail === 'string') {
        seller.businessEmail = body.businessEmail.trim().toLowerCase();
      }
      if (typeof body.contactPhone === 'string') {
        seller.contactPhone = body.contactPhone.trim();
      }
      if (typeof body.address === 'string') {
        seller.address = body.address.trim();
      }
      if (typeof body.city === 'string') {
        seller.city = body.city.trim();
      }
      if (typeof body.state === 'string') {
        seller.state = body.state.trim();
      }
      if (typeof body.pincode === 'string') {
        seller.pincode = body.pincode.trim();
      }
      if (typeof body.website === 'string') {
        seller.website = body.website.trim();
      }
      if (typeof body.gstin === 'string') {
        seller.gstin = body.gstin.trim().toUpperCase();
      }
      if (typeof body.upiId === 'string') {
        seller.upiId = body.upiId.trim();
      }
      if (body.removeProfilePhoto === true) {
        seller.profilePhotoUrl = '';
      } else if (typeof body.profilePhotoUrl === 'string') {
        seller.profilePhotoUrl = body.profilePhotoUrl.trim();
      }
      if (body.removeShopLogo === true) {
        seller.shopLogoUrl = '';
      } else if (typeof body.shopLogoUrl === 'string') {
        seller.shopLogoUrl = body.shopLogoUrl.trim();
      }
      seller.updatedAt = nowIso;
      return seller;
    });

    if (!updatedSeller) {
      return NextResponse.json(
        { success: false, error: 'Seller profile not found. Activate your Seller profile first.' },
        { status: 404 }
      );
    }

    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true, sellerProfile: updatedSeller });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Update failed' }, { status: 400 });
  }
}
