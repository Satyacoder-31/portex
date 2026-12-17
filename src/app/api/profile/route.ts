import { NextResponse } from 'next/server';
import { requireUser, verifySameOriginRequest } from '@/lib/server/authService';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import {
  buildUnifiedProfilePayload,
  validateDateOfBirth,
  validateEmailAddress,
  validateGender,
  validateMobileNumber,
  validatePincode,
} from '@/lib/server/profileValidation';

export const dynamic = 'force-dynamic';

/**
 * GET /api/profile
 * Returns unified Common, Buyer, Delivery Addresses, and Seller (if activated) profile data.
 */
export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const payload = buildUnifiedProfilePayload(db, auth.user.id);
  if (!payload) {
    return NextResponse.json({ success: false, error: 'Profile not found.' }, { status: 404 });
  }

  return NextResponse.json({ success: true, ...payload });
}

/**
 * PATCH /api/profile
 * Updates Common User Profile or Buyer Profile for the authenticated user only.
 */
export async function PATCH(request: Request) {
  const csrf = verifySameOriginRequest(request);
  if (!csrf.ok) return csrf.response;

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const section = body.section === 'buyer' ? 'buyer' : 'common';
    await syncPlatformDbFromCloud();
    const nowIso = new Date().toISOString();

    if (section === 'buyer') {
      const displayName = String(body.displayName ?? '').trim();
      const preferredCity = String(body.preferredCity ?? '').trim();
      const defaultAddressId =
        body.defaultAddressId === null || body.defaultAddressId === ''
          ? null
          : body.defaultAddressId
          ? String(body.defaultAddressId)
          : undefined;

      if (!displayName || displayName.length < 2 || displayName.length > 80) {
        return NextResponse.json(
          { success: false, error: 'Buyer display name must be between 2 and 80 characters.' },
          { status: 400 }
        );
      }
      if (!preferredCity || preferredCity.length < 2 || preferredCity.length > 80) {
        return NextResponse.json(
          { success: false, error: 'Preferred city is required.' },
          { status: 400 }
        );
      }

      const result = mutatePlatformDb<{ ok: boolean; error?: string; status?: number }>(db => {
        const bp = db.buyerProfiles.find(b => b.userId === auth.user.id);
        if (!bp) return { ok: false, status: 404, error: 'Buyer profile not found.' };

        if (defaultAddressId !== undefined && defaultAddressId !== null) {
          const ownedAddr = db.addresses.find(
            a => a.id === defaultAddressId && a.userId === auth.user.id
          );
          if (!ownedAddr) {
            return { ok: false, status: 403, error: 'Selected default address does not belong to your account.' };
          }
          db.addresses.forEach(a => {
            if (a.userId === auth.user.id) a.isDefault = a.id === defaultAddressId;
          });
          bp.defaultAddressId = defaultAddressId;
        } else if (defaultAddressId === null) {
          bp.defaultAddressId = null;
        }

        bp.displayName = displayName;
        bp.preferredCity = preferredCity;
        bp.updatedAt = nowIso;
        return { ok: true };
      });

      if (!result.ok) {
        return NextResponse.json({ success: false, error: result.error }, { status: result.status || 400 });
      }

      await flushPlatformDbToCloud();
      const updatedDb = await syncPlatformDbFromCloud();
      return NextResponse.json({
        success: true,
        ...buildUnifiedProfilePayload(updatedDb, auth.user.id),
      });
    }

    // Common User Profile validation
    const fullName = String(body.fullName ?? '').trim();
    const email = validateEmailAddress(body.email);
    const mobile = validateMobileNumber(body.mobile);
    const city = String(body.city ?? '').trim();
    const state = String(body.state ?? '').trim();
    const pincode = body.pincode ? validatePincode(body.pincode) : '';
    const address = String(body.address ?? '').trim();
    const gender = body.gender !== undefined ? validateGender(body.gender) : undefined;
    const dateOfBirth = body.dateOfBirth !== undefined ? validateDateOfBirth(body.dateOfBirth) : undefined;

    if (!fullName || fullName.length < 2 || fullName.length > 100) {
      return NextResponse.json(
        { success: false, error: 'Full name must be between 2 and 100 characters.' },
        { status: 400 }
      );
    }
    if (!email) {
      return NextResponse.json({ success: false, error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (!mobile) {
      return NextResponse.json({ success: false, error: 'Please enter a valid 10-digit mobile number.' }, { status: 400 });
    }
    if (!city || city.length < 2) {
      return NextResponse.json({ success: false, error: 'City is required.' }, { status: 400 });
    }
    if (!state || state.length < 2) {
      return NextResponse.json({ success: false, error: 'State is required.' }, { status: 400 });
    }
    if (body.pincode && pincode === null) {
      return NextResponse.json({ success: false, error: 'PIN code must be a valid 6-digit number.' }, { status: 400 });
    }
    if (gender === null) {
      return NextResponse.json({ success: false, error: 'Invalid gender selection.' }, { status: 400 });
    }
    if (dateOfBirth === null) {
      return NextResponse.json(
        { success: false, error: 'Date of birth must be a valid past date (YYYY-MM-DD).' },
        { status: 400 }
      );
    }

    const updateRes = mutatePlatformDb<{ ok: boolean; error?: string; status?: number }>(db => {
      const emailTaken = db.users.some(
        u => u.id !== auth.user.id && u.email.toLowerCase() === email
      );
      if (emailTaken) {
        return { ok: false, status: 409, error: 'Email address is already registered to another account.' };
      }

      const target = db.users.find(u => u.id === auth.user.id);
      if (!target) return { ok: false, status: 404, error: 'User account not found.' };

      target.fullName = fullName;
      target.email = email;
      target.phone = mobile;
      target.city = city;
      target.state = state;
      if (pincode) target.pincode = pincode;
      target.address = address;
      if (gender !== undefined) target.gender = gender;
      if (dateOfBirth !== undefined) target.dateOfBirth = dateOfBirth;
      target.updatedAt = nowIso;

      return { ok: true };
    });

    if (!updateRes.ok) {
      return NextResponse.json({ success: false, error: updateRes.error }, { status: updateRes.status || 400 });
    }

    await flushPlatformDbToCloud();
    const updatedDb = await syncPlatformDbFromCloud();
    return NextResponse.json({
      success: true,
      ...buildUnifiedProfilePayload(updatedDb, auth.user.id),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update profile.' },
      { status: 400 }
    );
  }
}
