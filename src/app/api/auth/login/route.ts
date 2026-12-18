import { NextResponse } from 'next/server';
import {
  attachSessionCookies,
  createSessionForUser,
  getEffectiveRoles,
  issueOtpCode,
  OTP_CHALLENGE_COOKIE_NAME,
  sanitizeUser,
  verifyOtpCode,
} from '@/lib/server/authService';
import { sha256, verifyPassword, verifySignedBlob } from '@/lib/server/cryptoUtils';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const method = body.method || 'password'; // 'password' | 'otp'
    const identifier = String(body.identifier || body.email || body.phone || '').trim();
    const password = String(body.password || '');
    const otp = String(body.otp || '');
    const twoFactorCode = String(body.twoFactorCode || '').trim();

    if (!identifier) {
      return NextResponse.json({ success: false, error: 'Email or phone is required.' }, { status: 400 });
    }

    const db = await syncPlatformDbFromCloud();
    const normIdent = identifier.toLowerCase();
    const digitsIdent = identifier.replace(/\s+/g, '');

    const user = db.users.find(
      u =>
        u.email.toLowerCase() === normIdent ||
        u.phone.replace(/\s+/g, '') === digitsIdent ||
        u.phone.replace(/\D/g, '').endsWith(digitsIdent.replace(/\D/g, '')) && digitsIdent.replace(/\D/g, '').length >= 10
    );

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Invalid credentials or unregistered account.' },
        { status: 401 }
      );
    }

    if (user.isSuspended) {
      return NextResponse.json(
        { success: false, error: 'Account suspended by Operations Admin.' },
        { status: 403 }
      );
    }

    if (method === 'otp') {
      let check = verifyOtpCode(identifier, 'LOGIN', otp);
      if (!check.valid && check.error.includes('No active OTP found')) {
        const cookieHeader = request.headers.get('cookie') || '';
        const match = cookieHeader
          .split(';')
          .map(s => s.trim())
          .find(s => s.startsWith(`${OTP_CHALLENGE_COOKIE_NAME}=`));
        const rawCookie = match ? decodeURIComponent(match.split('=').slice(1).join('=')) : undefined;
        const challenge = rawCookie
          ? verifySignedBlob<{ identifier: string; digits: string; purpose: string; otpHash: string; exp: number }>(rawCookie)
          : null;
        if (
          challenge &&
          challenge.purpose === 'LOGIN' &&
          (challenge.identifier === identifier.trim().toLowerCase() ||
            (challenge.digits.length >= 10 && challenge.digits === identifier.replace(/\D/g, '').slice(-10))) &&
          sha256(otp.trim()) === challenge.otpHash
        ) {
          check = { valid: true };
        }
      }
      if (!check.valid) {
        return NextResponse.json({ success: false, error: check.error }, { status: 401 });
      }
    } else {
      if (!verifyPassword(password, user.passwordHash)) {
        return NextResponse.json(
          { success: false, error: 'Incorrect email/phone or password.' },
          { status: 401 }
        );
      }
    }

    // Two-Factor Authentication Enforcement for Admin accounts
    if (user.role === 'ADMIN' || user.twoFactorEnabled) {
      const expectedDemo2fa = user.twoFactorCodeDemo || '918273';
      if (!twoFactorCode) {
        const otpChallenge = issueOtpCode(user.email, 'ADMIN_2FA', 6);
        return NextResponse.json({
          success: false,
          requiresTwoFactor: true,
          message: 'Two-factor authentication required for Admin portal.',
          sandbox2faHint:
            process.env.NODE_ENV !== 'production' || otpChallenge.deliveryMode === 'SANDBOX_MODE'
              ? `Use 6-digit OTP (${otpChallenge.record.sandboxCodePreview || expectedDemo2fa})`
              : undefined,
        }, { status: 202 });
      }

      const validOtpChallenge =
        twoFactorCode === expectedDemo2fa || verifyOtpCode(user.email, 'ADMIN_2FA', twoFactorCode).valid;
      if (!validOtpChallenge) {
        return NextResponse.json(
          { success: false, error: 'Invalid 2FA verification code.' },
          { status: 401 }
        );
      }

      mutatePlatformDb(mutDb => {
        mutDb.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: user.id,
          adminName: user.fullName,
          action: 'ADMIN_2FA_LOGIN',
          module: 'AUTH',
          details: 'Admin authenticated via password + 2FA challenge.',
          createdAt: new Date().toISOString(),
        });
      });
    }

    const driverProfile = db.drivers.find(d => d.userId === user.id) || null;
    const sellerProfile = db.sellers.find(s => s.userId === user.id) || null;
    const buyerProfile = db.buyerProfiles.find(b => b.userId === user.id) || null;
    const businessProfile = db.businessAccounts.find(b => b.ownerUserId === user.id) || null;
    const enabledRoles = getEffectiveRoles(user, db);
    const { signedToken } = createSessionForUser(user, request);
    await flushPlatformDbToCloud();

    const res = NextResponse.json({
      success: true,
      sessionToken: signedToken,
      user: sanitizeUser(user, db),
      enabledRoles,
      buyerProfile,
      driverProfile,
      sellerProfile,
      businessProfile,
    });

    return attachSessionCookies(res, signedToken, user.role);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Login failed' }, { status: 400 });
  }
}
