import { NextResponse } from 'next/server';
import { requireUser, verifySameOriginRequest } from '@/lib/server/authService';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { SellerPartnerRecord } from '@/lib/server/platformTypes';
import {
  buildPublicSellerProfile,
  buildUnifiedProfilePayload,
  validateEmailAddress,
  validateMobileNumber,
  validatePincode,
} from '@/lib/server/profileValidation';

export const dynamic = 'force-dynamic';

/**
 * GET /api/profile/seller
 * - With ?sellerId=... returns strictly sanitized PUBLIC seller profile (no private PII).
 * - Without ?sellerId returns the authenticated user's own seller profile.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const publicSellerId = searchParams.get('sellerId');

  const db = await syncPlatformDbFromCloud();

  if (publicSellerId) {
    const target = db.sellers.find(
      s => s.id === publicSellerId || s.userId === publicSellerId
    );
    if (!target) {
      return NextResponse.json({ success: false, error: 'Seller profile not found.' }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      publicSellerProfile: buildPublicSellerProfile(db, target),
    });
  }

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const payload = buildUnifiedProfilePayload(db, auth.user.id);
  return NextResponse.json({
    success: true,
    sellerProfile: payload?.sellerProfile || null,
  });
}

/**
 * POST /api/profile/seller
 * Activates Seller Profile for the existing authenticated user account without creating a duplicate user.
 */
export async function POST(request: Request) {
  const csrf = verifySameOriginRequest(request);
  if (!csrf.ok) return csrf.response;

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const sellerName = String(body.sellerName || auth.user.fullName).trim();
    const shopName = String(body.shopName || body.storeName || `${sellerName}'s Store`).trim();
    const description = String(body.description || '').trim();
    const contactNumber = body.contactNumber
      ? validateMobileNumber(body.contactNumber)
      : auth.user.phone;
    const businessEmail = body.businessEmail
      ? validateEmailAddress(body.businessEmail)
      : '';
    const city = String(body.city || auth.user.city || 'Lucknow').trim();
    const state = String(body.state || auth.user.state || 'Uttar Pradesh').trim();
    const pincode = body.pincode
      ? validatePincode(body.pincode)
      : auth.user.pincode || '226010';
    const businessAddress = String(body.businessAddress || auth.user.address || '').trim();

    if (!sellerName || sellerName.length < 2) {
      return NextResponse.json({ success: false, error: 'Seller display name is required.' }, { status: 400 });
    }
    if (!contactNumber) {
      return NextResponse.json({ success: false, error: 'Valid contact number is required.' }, { status: 400 });
    }
    if (body.businessEmail && !businessEmail) {
      return NextResponse.json({ success: false, error: 'Please enter a valid business email.' }, { status: 400 });
    }
    if (body.pincode && !pincode) {
      return NextResponse.json({ success: false, error: 'PIN code must be 6 digits.' }, { status: 400 });
    }

    await syncPlatformDbFromCloud();
    const nowIso = new Date().toISOString();

    const activated = mutatePlatformDb<{ seller: SellerPartnerRecord; alreadyExisted: boolean }>(db => {
      const existing = db.sellers.find(s => s.userId === auth.user.id);
      if (existing) {
        return { seller: existing, alreadyExisted: true };
      }

      const rec: SellerPartnerRecord = {
        id: `sel_${auth.user.id}`,
        userId: auth.user.id,
        sellerName,
        storeName: shopName || `${sellerName}'s Store`,
        description,
        badgeType: 'NEW_SELLER',
        kycStatus: 'NOT_SUBMITTED',
        address: businessAddress,
        city,
        state,
        pincode: pincode || '226010',
        contactNumber,
        businessEmail: businessEmail || '',
        profilePhotoUrl: '',
        shopLogoUrl: '',
        panNumber: '',
        bankAccountNo: '',
        bankIfsc: '',
        upiId: '',
        totalSalesCount: 0,
        totalRevenue: 0,
        responseRate: 100,
        trustScore: 90,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.sellers.unshift(rec);
      return { seller: rec, alreadyExisted: false };
    });

    await flushPlatformDbToCloud();
    const updatedDb = await syncPlatformDbFromCloud();

    return NextResponse.json(
      {
        success: true,
        alreadyActivated: activated.alreadyExisted,
        ...buildUnifiedProfilePayload(updatedDb, auth.user.id),
      },
      { status: activated.alreadyExisted ? 200 : 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to activate seller profile.' },
      { status: 400 }
    );
  }
}

/**
 * PATCH /api/profile/seller
 * Updates the authenticated owner's Seller Profile information.
 */
export async function PATCH(request: Request) {
  const csrf = verifySameOriginRequest(request);
  if (!csrf.ok) return csrf.response;

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const sellerName = String(body.sellerName || '').trim();
    const shopName = String(body.shopName || body.storeName || '').trim();
    const description = String(body.description ?? '').trim();
    const contactNumber = validateMobileNumber(body.contactNumber);
    const businessEmail = body.businessEmail ? validateEmailAddress(body.businessEmail) : '';
    const city = String(body.city || '').trim();
    const state = String(body.state || '').trim();
    const pincode = body.pincode ? validatePincode(body.pincode) : '';
    const businessAddress = String(body.businessAddress ?? '').trim();

    if (!sellerName || sellerName.length < 2 || sellerName.length > 100) {
      return NextResponse.json(
        { success: false, error: 'Seller display name must be between 2 and 100 characters.' },
        { status: 400 }
      );
    }
    if (!contactNumber) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid seller contact number.' },
        { status: 400 }
      );
    }
    if (body.businessEmail && !businessEmail) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid business email address.' },
        { status: 400 }
      );
    }
    if (!city || !state) {
      return NextResponse.json({ success: false, error: 'Seller city and state are required.' }, { status: 400 });
    }
    if (body.pincode && !pincode) {
      return NextResponse.json({ success: false, error: 'PIN code must be a valid 6-digit number.' }, { status: 400 });
    }

    await syncPlatformDbFromCloud();
    const nowIso = new Date().toISOString();

    const res = mutatePlatformDb<{ ok: boolean; status?: number; error?: string }>(db => {
      const target = db.sellers.find(s => s.userId === auth.user.id);
      if (!target) {
        return { ok: false, status: 404, error: 'Seller profile is not activated yet.' };
      }
      target.sellerName = sellerName;
      target.storeName = shopName || `${sellerName}'s Store`;
      target.description = description;
      target.contactNumber = contactNumber;
      target.businessEmail = businessEmail || '';
      target.address = businessAddress;
      target.city = city;
      target.state = state;
      if (pincode) target.pincode = pincode;
      target.updatedAt = nowIso;
      return { ok: true };
    });

    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: res.status || 400 });
    }

    await flushPlatformDbToCloud();
    const updatedDb = await syncPlatformDbFromCloud();
    return NextResponse.json({
      success: true,
      ...buildUnifiedProfilePayload(updatedDb, auth.user.id),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update seller profile.' },
      { status: 400 }
    );
  }
}
