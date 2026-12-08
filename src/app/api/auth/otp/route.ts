import { NextResponse } from 'next/server';
import { issueOtpCode, OTP_CHALLENGE_COOKIE_NAME, verifyOtpCode } from '@/lib/server/authService';
import { sha256, signSignedBlob, verifySignedBlob } from '@/lib/server/cryptoUtils';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const action = body.action || 'send'; // 'send' | 'verify'
    const identifier = String(body.identifier || body.phone || body.email || '').trim();
    const purpose = (body.purpose || 'LOGIN') as
      | 'LOGIN'
      | 'VERIFY_PHONE'
      | 'VERIFY_EMAIL'
      | 'ADMIN_2FA'
      | 'PASSWORD_RESET';

    if (!identifier) {
      return NextResponse.json({ success: false, error: 'Phone or email is required.' }, { status: 400 });
    }

    if (action === 'send') {
      const issued = issueOtpCode(identifier, purpose, purpose === 'ADMIN_2FA' ? 6 : 4);
      await flushPlatformDbToCloud();
      const res = NextResponse.json({
        success: true,
        deliveryMode: issued.deliveryMode,
        expiresAt: issued.record.expiresAt,
        // Exposed strictly in SANDBOX_MODE when no Twilio/MSG91/SMTP provider is connected
        sandboxOtpPreview: issued.deliveryMode === 'SANDBOX_MODE' ? issued.code : undefined,
        message:
          issued.deliveryMode === 'SANDBOX_MODE'
            ? `Sandbox OTP generated (${issued.code}). Configure TWILIO/MSG91/RESEND env vars for carrier delivery.`
            : 'Verification OTP dispatched.',
      });
      const signedChallenge = signSignedBlob({
        identifier: identifier.trim().toLowerCase(),
        digits: identifier.replace(/\D/g, '').slice(-10),
        purpose,
        otpHash: sha256(issued.code),
        exp: Date.now() + 5 * 60 * 1000,
      });
      res.cookies.set(OTP_CHALLENGE_COOKIE_NAME, signedChallenge, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 300,
      });
      return res;
    }

    if (action === 'verify') {
      const code = String(body.code || body.otp || '').trim();
      let check = verifyOtpCode(identifier, purpose, code);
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
          challenge.purpose === purpose &&
          (challenge.identifier === identifier.trim().toLowerCase() ||
            (challenge.digits.length >= 10 && challenge.digits === identifier.replace(/\D/g, '').slice(-10))) &&
          sha256(code) === challenge.otpHash
        ) {
          check = { valid: true };
        }
      }
      if (!check.valid) {
        return NextResponse.json({ success: false, error: check.error }, { status: 400 });
      }

      if (purpose === 'VERIFY_PHONE' || purpose === 'VERIFY_EMAIL') {
        mutatePlatformDb(db => {
          const u = db.users.find(
            x =>
              x.email.toLowerCase() === identifier.toLowerCase() ||
              x.phone.replace(/\s+/g, '') === identifier.replace(/\s+/g, '')
          );
          if (u) {
            if (purpose === 'VERIFY_PHONE') u.phoneVerified = true;
            if (purpose === 'VERIFY_EMAIL') u.emailVerified = true;
            u.isVerified = u.phoneVerified || u.emailVerified;
          }
        });
      }

      await flushPlatformDbToCloud();
      const res = NextResponse.json({ success: true, verified: true });
      res.cookies.set(OTP_CHALLENGE_COOKIE_NAME, '', { path: '/', maxAge: 0 });
      return res;
    }

    return NextResponse.json({ success: false, error: 'Invalid OTP action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
