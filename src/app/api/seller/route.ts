import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { KycDocumentRecord, SellerPartnerRecord } from '@/lib/server/platformTypes';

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
      if (!seller) {
        seller = {
          id: `sel_${Date.now()}`,
          userId: auth.user.id,
          storeName,
          badgeType: 'PENDING_KYC_SELLER',
          kycStatus: 'PENDING_REVIEW',
          address,
          profilePhotoUrl: body.profilePhotoUrl ? String(body.profilePhotoUrl) : auth.user.avatarUrl,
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
        };
        db.sellers.unshift(seller);
      } else {
        seller.storeName = storeName;
        seller.address = address;
        seller.profilePhotoUrl = body.profilePhotoUrl ? String(body.profilePhotoUrl) : seller.profilePhotoUrl;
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
