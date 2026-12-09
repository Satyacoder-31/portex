import { NextResponse } from 'next/server';
import {
  attachSessionCookies,
  clearSessionCookies,
  createSessionForUser,
  getAuthContext,
  requireUser,
  sanitizeUser,
} from '@/lib/server/authService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, reconcilePartnerProfiles, writePlatformDb } from '@/lib/server/platformStore';
import { hashPassword, verifyPassword } from '@/lib/server/cryptoUtils';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const ctx = await getAuthContext(request);
  if (!ctx) {
    return NextResponse.json({ success: true, authenticated: false, user: null });
  }

  const db = readPlatformDb();
  // Legacy/Google sign-ups may lack a partner profile; create the pending KYC row on the fly
  const repair = reconcilePartnerProfiles(db);
  if (repair.createdDrivers || repair.createdSellers || repair.createdDocs || repair.updatedDocs) {
    writePlatformDb(db);
    await flushPlatformDbToCloud(db);
  }
  const driverProfile = db.drivers.find(d => d.userId === ctx.user.id) || null;
  const sellerProfile = db.sellers.find(s => s.userId === ctx.user.id) || null;
  const addresses = db.addresses.filter(a => a.userId === ctx.user.id);
  const paymentMethods = db.paymentMethods.filter(p => p.userId === ctx.user.id);
  const subscription =
    db.userSubscriptions.find(s => s.userId === ctx.user.id && s.status === 'ACTIVE') || null;
  const unreadNotifications = db.notifications.filter(
    n => n.userId === ctx.user.id && !n.isRead
  ).length;
  const activeSessions = db.sessions.filter(s => s.userId === ctx.user.id && !s.revokedAt).length;
  const referralTransactions = db.referralTransactions.filter(r => r.referrerUserId === ctx.user.id);

  return NextResponse.json({
    success: true,
    authenticated: true,
    user: sanitizeUser(ctx.user),
    driverProfile,
    sellerProfile,
    addresses,
    paymentMethods,
    subscription,
    unreadNotifications,
    activeSessions,
    referralTransactions,
    pricingVersion: db.settings.pricingVersion,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const updatedUser = mutatePlatformDb(db => {
      const user = db.users.find(u => u.id === auth.user.id);
      if (!user) return null;

      if (typeof body.fullName === 'string' && body.fullName.trim()) {
        user.fullName = body.fullName.trim();
      }
      if (typeof body.city === 'string' && body.city.trim()) {
        user.city = body.city.trim();
      }
      if (typeof body.avatarUrl === 'string' && body.avatarUrl.trim()) {
        user.avatarUrl = body.avatarUrl.trim();
      }
      if (typeof body.businessName === 'string') {
        user.businessName = body.businessName.trim();
      }
      if (typeof body.gstin === 'string') {
        user.gstin = body.gstin.trim().toUpperCase();
      }
      if (body.notifPrefs && typeof body.notifPrefs === 'object') {
        user.notifPrefs = {
          sms: Boolean(body.notifPrefs.sms),
          email: Boolean(body.notifPrefs.email),
          push: Boolean(body.notifPrefs.push),
          whatsapp: Boolean(body.notifPrefs.whatsapp),
        };
      }
      if (typeof body.newPassword === 'string' && body.newPassword.length >= 6) {
        if (typeof body.currentPassword === 'string' && !verifyPassword(body.currentPassword, user.passwordHash)) {
          throw new Error('Current password is incorrect.');
        }
        user.passwordHash = hashPassword(body.newPassword);
      }

      return user;
    });

    if (!updatedUser) {
      return NextResponse.json({ success: false, error: 'User not found.' }, { status: 404 });
    }

    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true, user: sanitizeUser(updatedUser) });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Update failed' }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const action = body.action;

    if (action === 'addAddress') {
      const address = mutatePlatformDb(db => {
        if (body.isDefault) {
          db.addresses.forEach(a => {
            if (a.userId === auth.user.id) a.isDefault = false;
          });
        }
        const rec = {
          id: `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: auth.user.id,
          tag: String(body.tag || 'Home'),
          line1: String(body.line1 || '').trim(),
          city: String(body.city || 'Lucknow').trim(),
          state: String(body.state || 'Uttar Pradesh').trim(),
          pincode: String(body.pincode || '226001').trim(),
          lat: Number(body.lat) || 26.8467,
          lng: Number(body.lng) || 80.9462,
          contactName: String(body.contactName || auth.user.fullName),
          contactPhone: String(body.contactPhone || auth.user.phone),
          isDefault: Boolean(body.isDefault),
        };
        db.addresses.unshift(rec);
        return rec;
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, address });
    }

    if (action === 'deleteAddress' && body.addressId) {
      mutatePlatformDb(db => {
        db.addresses = db.addresses.filter(
          a => !(a.id === body.addressId && a.userId === auth.user.id)
        );
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true });
    }

    if (action === 'addPaymentMethod') {
      const pm = mutatePlatformDb(db => {
        const rec = {
          id: `pm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: auth.user.id,
          type: (body.type || 'UPI') as 'UPI' | 'CARD' | 'NETBANKING',
          label: String(body.label || 'Saved Method'),
          maskedValue: String(body.maskedValue || '****'),
          providerTokenRef: `tok_${Date.now()}`,
          isDefault: Boolean(body.isDefault),
        };
        db.paymentMethods.unshift(rec);
        return rec;
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, paymentMethod: pm });
    }

    if (action === 'deletePaymentMethod' && body.paymentMethodId) {
      mutatePlatformDb(db => {
        db.paymentMethods = db.paymentMethods.filter(
          p => !(p.id === body.paymentMethodId && p.userId === auth.user.id)
        );
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true });
    }

    if (action === 'refreshSession') {
      const { session, signedToken } = createSessionForUser(auth.user, request);
      const res = NextResponse.json({ success: true, sessionId: session.id, user: sanitizeUser(auth.user) });
      return attachSessionCookies(res, signedToken, auth.user.role);
    }

    return NextResponse.json({ success: false, error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = readPlatformDb();
  const hasActiveTrip = db.deliveries.some(
    d =>
      (d.customerId === auth.user.id || d.driverId === auth.user.id) &&
      ['DRIVER_ASSIGNED', 'DRIVER_ARRIVING_PICKUP', 'DRIVER_ARRIVED_PICKUP', 'ITEM_PICKED_UP', 'IN_TRANSIT'].includes(d.status)
  );
  if (hasActiveTrip) {
    return NextResponse.json(
      { success: false, error: 'Complete or cancel active trips before deleting your account.' },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  mutatePlatformDb(store => {
    const target = store.users.find(u => u.id === auth.user.id);
    if (target) {
      target.deletedAt = nowIso;
      target.isSuspended = true;
      target.fullName = `Deleted User (${target.id.slice(-4)})`;
      target.email = `deleted_${target.id}@anonymized.portex.local`;
      target.phone = `DELETED_${target.id.slice(-6)}`;
      target.tokenVersion += 1;
    }
    store.sessions.forEach(s => {
      if (s.userId === auth.user.id) s.revokedAt = nowIso;
    });
  });

  await flushPlatformDbToCloud();
  const res = NextResponse.json({
    success: true,
    message: 'Account anonymized and all active sessions revoked.',
  });
  return clearSessionCookies(res);
}
