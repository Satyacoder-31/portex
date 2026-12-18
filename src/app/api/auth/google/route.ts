import { NextResponse } from 'next/server';
import {
  attachSessionCookies,
  createSessionForUser,
  getEffectiveRoles,
  sanitizeUser,
} from '@/lib/server/authService';
import { hashPassword } from '@/lib/server/cryptoUtils';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, reconcilePartnerProfiles, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { PlatformUserRecord } from '@/lib/server/platformTypes';
import type { UserRole } from '@/types';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    let email = String(body.email || '').trim().toLowerCase();
    let fullName = String(body.name || body.fullName || '').trim();
    let avatarUrl = String(body.avatar || '');

    // If real Google OAuth ID Token provided & GOOGLE_CLIENT_ID configured, verify token server-side
    if (body.idToken && process.env.GOOGLE_CLIENT_ID) {
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.idToken)}`
      );
      if (!verifyRes.ok) {
        return NextResponse.json({ success: false, error: 'Invalid Google ID Token.' }, { status: 401 });
      }
      const tokenInfo = await verifyRes.json();
      if (tokenInfo.aud !== process.env.GOOGLE_CLIENT_ID) {
        return NextResponse.json({ success: false, error: 'Google token audience mismatch.' }, { status: 401 });
      }
      email = String(tokenInfo.email || '').toLowerCase();
      fullName = String(tokenInfo.name || email.split('@')[0]);
      avatarUrl = String(tokenInfo.picture || avatarUrl);
    }

    if (!email) {
      return NextResponse.json({ success: false, error: 'Google account email is required.' }, { status: 400 });
    }

    await syncPlatformDbFromCloud();
    const db = readPlatformDb();
    let user = db.users.find(u => u.email.toLowerCase() === email);

    if (!user) {
      const requestedRole = (body.role === 'DRIVER' || body.role === 'SELLER' || body.role === 'ENTERPRISE'
        ? body.role
        : 'BUYER') as UserRole;
      const nowIso = new Date().toISOString();
      const createdUser: PlatformUserRecord = {
        id: `usr_g_${Date.now()}`,
        email,
        phone: String(body.phone || '+91 90000 00000'),
        fullName: fullName || email.split('@')[0],
        passwordHash: hashPassword(`g_oauth_${Date.now()}`),
        avatarUrl:
          avatarUrl ||
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
        role: requestedRole,
        enabledRoles: [requestedRole],
        city: 'Lucknow',
        isVerified: requestedRole === 'BUYER' || requestedRole === 'ENTERPRISE',
        phoneVerified: false,
        emailVerified: true,
        tokenVersion: 1,
        twoFactorEnabled: false,
        walletBalance: 0,
        loyaltyPoints: 50,
        referralCode: `PRTX${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        isSuspended: false,
        notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
        createdAt: nowIso,
      };
      mutatePlatformDb(mutDb => {
        mutDb.users.unshift(createdUser);
        if (requestedRole === 'BUYER') {
          mutDb.buyerProfiles.unshift({
            id: `byr_${createdUser.id}`,
            userId: createdUser.id,
            displayName: createdUser.fullName,
            profilePhotoUrl: createdUser.avatarUrl,
            contactEmail: createdUser.email,
            contactPhone: createdUser.phone,
            city: createdUser.city,
            preferredPayment: 'UPI',
            savedProductIds: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
        // Driver/Seller sign-ups must open a pending KYC profile for Admin approval
        reconcilePartnerProfiles(mutDb);
      });
      user = createdUser;
    }

    const latestDb = readPlatformDb();
    const buyerProfile = latestDb.buyerProfiles.find(b => b.userId === user!.id) || null;
    const sellerProfile = latestDb.sellers.find(s => s.userId === user!.id) || null;
    const businessProfile = latestDb.businessAccounts.find(b => b.ownerUserId === user!.id) || null;
    const enabledRoles = getEffectiveRoles(user, latestDb);
    const { signedToken } = createSessionForUser(user, request);
    await flushPlatformDbToCloud();
    const res = NextResponse.json({
      success: true,
      sessionToken: signedToken,
      user: sanitizeUser(user, latestDb),
      enabledRoles,
      buyerProfile,
      sellerProfile,
      businessProfile,
      googleOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID),
    });
    return attachSessionCookies(res, signedToken, user.role);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
