import { NextResponse } from 'next/server';
import { requireUser, verifySameOriginRequest } from '@/lib/server/authService';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import {
  buildUnifiedProfilePayload,
  validateMobileNumber,
  validatePincode,
} from '@/lib/server/profileValidation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const payload = buildUnifiedProfilePayload(db, auth.user.id);
  return NextResponse.json({ success: true, addresses: payload?.addresses || [] });
}

export async function POST(request: Request) {
  const csrf = verifySameOriginRequest(request);
  if (!csrf.ok) return csrf.response;

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const recipientName = String(body.recipientName || auth.user.fullName).trim();
    const mobile = validateMobileNumber(body.mobile || auth.user.phone);
    const addressLine = String(body.addressLine || body.line1 || '').trim();
    const city = String(body.city || '').trim();
    const state = String(body.state || '').trim();
    const pincode = validatePincode(body.pincode);
    const tag = String(body.tag || 'Home').trim() || 'Home';
    const isDefault = Boolean(body.isDefault);

    if (!recipientName || recipientName.length < 2) {
      return NextResponse.json({ success: false, error: 'Recipient name is required.' }, { status: 400 });
    }
    if (!mobile) {
      return NextResponse.json({ success: false, error: 'Valid 10-digit mobile number is required.' }, { status: 400 });
    }
    if (!addressLine || addressLine.length < 4) {
      return NextResponse.json({ success: false, error: 'Delivery address line is required.' }, { status: 400 });
    }
    if (!city || !state) {
      return NextResponse.json({ success: false, error: 'City and State are required.' }, { status: 400 });
    }
    if (!pincode) {
      return NextResponse.json({ success: false, error: 'Valid 6-digit PIN code is required.' }, { status: 400 });
    }

    await syncPlatformDbFromCloud();
    const nowIso = new Date().toISOString();

    const created = mutatePlatformDb(db => {
      const existingCount = db.addresses.filter(a => a.userId === auth.user.id).length;
      const shouldBeDefault = isDefault || existingCount === 0;
      if (shouldBeDefault) {
        db.addresses.forEach(a => {
          if (a.userId === auth.user.id) a.isDefault = false;
        });
      }

      const rec = {
        id: `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: auth.user.id,
        tag,
        recipientName,
        mobile,
        contactName: recipientName,
        contactPhone: mobile,
        line1: addressLine,
        city,
        state,
        pincode,
        lat: Number(body.lat) || 26.8467,
        lng: Number(body.lng) || 80.9462,
        isDefault: shouldBeDefault,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.addresses.unshift(rec);

      const bp = db.buyerProfiles.find(b => b.userId === auth.user.id);
      if (bp && shouldBeDefault) {
        bp.defaultAddressId = rec.id;
        bp.updatedAt = nowIso;
      }
      return rec;
    });

    await flushPlatformDbToCloud();
    const updatedDb = await syncPlatformDbFromCloud();
    return NextResponse.json(
      {
        success: true,
        addressId: created.id,
        ...buildUnifiedProfilePayload(updatedDb, auth.user.id),
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to add address.' }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const csrf = verifySameOriginRequest(request);
  if (!csrf.ok) return csrf.response;

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const addressId = String(body.addressId || body.id || '').trim();
    if (!addressId) {
      return NextResponse.json({ success: false, error: 'addressId is required.' }, { status: 400 });
    }

    await syncPlatformDbFromCloud();
    const nowIso = new Date().toISOString();

    if (body.action === 'setDefault') {
      const res = mutatePlatformDb<{ ok: boolean; status?: number; error?: string }>(db => {
        const target = db.addresses.find(a => a.id === addressId);
        if (!target) return { ok: false, status: 404, error: 'Address not found.' };
        if (target.userId !== auth.user.id) {
          return { ok: false, status: 403, error: 'Forbidden: cannot modify another user\'s address.' };
        }
        db.addresses.forEach(a => {
          if (a.userId === auth.user.id) {
            a.isDefault = a.id === addressId;
            a.updatedAt = nowIso;
          }
        });
        const bp = db.buyerProfiles.find(b => b.userId === auth.user.id);
        if (bp) {
          bp.defaultAddressId = addressId;
          bp.updatedAt = nowIso;
        }
        return { ok: true };
      });
      if (!res.ok) {
        return NextResponse.json({ success: false, error: res.error }, { status: res.status || 400 });
      }
      await flushPlatformDbToCloud();
      const updatedDb = await syncPlatformDbFromCloud();
      return NextResponse.json({ success: true, ...buildUnifiedProfilePayload(updatedDb, auth.user.id) });
    }

    const recipientName = String(body.recipientName || '').trim();
    const mobile = validateMobileNumber(body.mobile);
    const addressLine = String(body.addressLine || body.line1 || '').trim();
    const city = String(body.city || '').trim();
    const state = String(body.state || '').trim();
    const pincode = validatePincode(body.pincode);

    if (!recipientName || !mobile || !addressLine || !city || !state || !pincode) {
      return NextResponse.json(
        { success: false, error: 'Recipient name, valid mobile, address line, city, state, and 6-digit PIN code are required.' },
        { status: 400 }
      );
    }

    const res = mutatePlatformDb<{ ok: boolean; status?: number; error?: string }>(db => {
      const target = db.addresses.find(a => a.id === addressId);
      if (!target) return { ok: false, status: 404, error: 'Address not found.' };
      if (target.userId !== auth.user.id) {
        return { ok: false, status: 403, error: 'Forbidden: cannot modify another user\'s address.' };
      }

      if (body.isDefault) {
        db.addresses.forEach(a => {
          if (a.userId === auth.user.id) a.isDefault = false;
        });
        target.isDefault = true;
        const bp = db.buyerProfiles.find(b => b.userId === auth.user.id);
        if (bp) {
          bp.defaultAddressId = target.id;
          bp.updatedAt = nowIso;
        }
      }

      target.recipientName = recipientName;
      target.contactName = recipientName;
      target.mobile = mobile;
      target.contactPhone = mobile;
      target.line1 = addressLine;
      target.city = city;
      target.state = state;
      target.pincode = pincode;
      if (typeof body.tag === 'string' && body.tag.trim()) target.tag = body.tag.trim();
      target.updatedAt = nowIso;
      return { ok: true };
    });

    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: res.status || 400 });
    }

    await flushPlatformDbToCloud();
    const updatedDb = await syncPlatformDbFromCloud();
    return NextResponse.json({ success: true, ...buildUnifiedProfilePayload(updatedDb, auth.user.id) });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to update address.' }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const csrf = verifySameOriginRequest(request);
  if (!csrf.ok) return csrf.response;

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  let addressId = searchParams.get('id') || '';
  if (!addressId) {
    try {
      const body = await request.json();
      addressId = String(body?.addressId || body?.id || '');
    } catch {
      // ignore empty body
    }
  }

  if (!addressId) {
    return NextResponse.json({ success: false, error: 'addressId is required.' }, { status: 400 });
  }

  await syncPlatformDbFromCloud();
  const nowIso = new Date().toISOString();

  const res = mutatePlatformDb<{ ok: boolean; status?: number; error?: string }>(db => {
    const target = db.addresses.find(a => a.id === addressId);
    if (!target) return { ok: false, status: 404, error: 'Address not found.' };
    if (target.userId !== auth.user.id) {
      return { ok: false, status: 403, error: 'Forbidden: cannot delete another user\'s address.' };
    }

    const wasDefault = Boolean(target.isDefault);
    db.addresses = db.addresses.filter(a => a.id !== addressId);

    if (wasDefault) {
      const replacement = db.addresses.find(a => a.userId === auth.user.id) || null;
      if (replacement) replacement.isDefault = true;
      const bp = db.buyerProfiles.find(b => b.userId === auth.user.id);
      if (bp) {
        bp.defaultAddressId = replacement?.id || null;
        bp.updatedAt = nowIso;
      }
    }
    return { ok: true };
  });

  if (!res.ok) {
    return NextResponse.json({ success: false, error: res.error }, { status: res.status || 400 });
  }

  await flushPlatformDbToCloud();
  const updatedDb = await syncPlatformDbFromCloud();
  return NextResponse.json({ success: true, ...buildUnifiedProfilePayload(updatedDb, auth.user.id) });
}
