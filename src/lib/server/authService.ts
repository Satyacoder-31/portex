import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  generateNumericOtp,
  sha256,
  signSessionToken,
  verifySessionToken,
} from './cryptoUtils';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from './platformStore';
import type {
  AuthOtpRecord,
  PlatformSessionRecord,
  PlatformUserRecord,
} from './platformTypes';
import type { UserRole } from '@/types';

export const SESSION_COOKIE_NAME = 'portex_session';
export const OTP_CHALLENGE_COOKIE_NAME = 'portex_otp_challenge';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function sanitizeUser(user: PlatformUserRecord) {
  const { passwordHash: _ph, twoFactorCodeDemo: _tfa, ...safe } = user;
  void _ph;
  void _tfa;
  return safe;
}

export async function getAuthContext(request?: Request): Promise<{
  user: PlatformUserRecord;
  session: PlatformSessionRecord;
} | null> {
  try {
    let rawToken: string | undefined;

    if (request) {
      const authHeader = request.headers.get('authorization');
      if (authHeader?.startsWith('Bearer ')) {
        rawToken = authHeader.slice(7).trim();
      }
      if (!rawToken) {
        const cookieHeader = request.headers.get('cookie') || '';
        const match = cookieHeader
          .split(';')
          .map(s => s.trim())
          .find(s => s.startsWith(`${SESSION_COOKIE_NAME}=`));
        if (match) rawToken = decodeURIComponent(match.split('=').slice(1).join('='));
      }
    }

    if (!rawToken) {
      const store = await cookies();
      rawToken = store.get(SESSION_COOKIE_NAME)?.value;
    }

    if (!rawToken) return null;

    const payload = verifySessionToken(rawToken);
    if (!payload) return null;

    const db = await syncPlatformDbFromCloud();
    let user = db.users.find(u => u.id === payload.uid);
    if (!user && payload.email && payload.fullName && payload.role !== 'ADMIN') {
      // Serverless cold-lambda recovery: reconstruct verified non-admin user from HMAC-signed HTTP-only cookie
      const nowIso = new Date().toISOString();
      user = {
        id: payload.uid,
        email: payload.email,
        phone: payload.phone || '+91 98000 00000',
        fullName: payload.fullName,
        passwordHash: '',
        avatarUrl:
          'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=250&q=80',
        role: (payload.role as UserRole) || 'BUYER',
        city: payload.city || 'Lucknow',
        isVerified: Boolean(payload.isVerified),
        phoneVerified: true,
        emailVerified: false,
        tokenVersion: payload.tv,
        twoFactorEnabled: false,
        walletBalance: 0,
        loyaltyPoints: 50,
        referralCode: `PRTX${payload.uid.slice(-5).toUpperCase()}`,
        isSuspended: false,
        notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
        createdAt: nowIso,
      };
      db.users.unshift(user);
    }
    if (!user || user.isSuspended) return null;
    if (user.tokenVersion !== payload.tv) return null;

    const session = db.sessions.find(s => s.id === payload.sid && s.userId === user.id);
    // Allow signed cookie to survive ephemeral serverless cold start if sid missing from memory,
    // while enforcing explicit revocation and tokenVersion when session row is present.
    if (session) {
      if (session.revokedAt || new Date(session.expiresAt).getTime() < Date.now()) {
        return null;
      }
      return { user, session };
    }

    const fallbackSession: PlatformSessionRecord = {
      id: payload.sid,
      userId: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
      userAgent: 'server-verified-token',
      ipAddress: '0.0.0.0',
      revokedAt: null,
      expiresAt: new Date(payload.exp).toISOString(),
      createdAt: new Date().toISOString(),
    };
    return { user, session: fallbackSession };
  } catch {
    return null;
  }
}

export async function requireUser(
  request?: Request,
  allowedRoles?: UserRole[]
): Promise<
  | { ok: true; user: PlatformUserRecord; session: PlatformSessionRecord }
  | { ok: false; response: NextResponse }
> {
  const ctx = await getAuthContext(request);
  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Authentication required. Please sign in.' },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(ctx.user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: `Forbidden: Role '${ctx.user.role}' cannot perform this action. Required: ${allowedRoles.join(', ')}.`,
        },
        { status: 403 }
      ),
    };
  }

  return { ok: true, user: ctx.user, session: ctx.session };
}

/**
 * Verifies same-origin / CSRF protection for state-changing requests.
 * Rejects browser cross-site requests (Sec-Fetch-Site: cross-site or mismatched Origin/Referer).
 */
export function verifySameOriginRequest(request: Request): { ok: true } | { ok: false; response: NextResponse } {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite.toLowerCase() === 'cross-site') {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Cross-site request blocked by CSRF protection.' },
        { status: 403 }
      ),
    };
  }

  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return {
          ok: false,
          response: NextResponse.json(
            { success: false, error: 'Invalid request origin.' },
            { status: 403 }
          ),
        };
      }
    } catch {
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: 'Malformed Origin header.' },
          { status: 403 }
        ),
      };
    }
  } else if (!origin && referer && host) {
    try {
      const refHost = new URL(referer).host;
      if (refHost !== host) {
        return {
          ok: false,
          response: NextResponse.json(
            { success: false, error: 'Invalid request referer.' },
            { status: 403 }
          ),
        };
      }
    } catch {
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: 'Malformed Referer header.' },
          { status: 403 }
        ),
      };
    }
  }

  return { ok: true };
}

export function createSessionForUser(
  user: PlatformUserRecord,
  request?: Request
): { session: PlatformSessionRecord; signedToken: string } {
  const now = Date.now();
  const sid = `sess_${now}_${Math.random().toString(36).slice(2, 10)}`;
  const expMs = now + SESSION_TTL_MS;
  const userAgent = request?.headers.get('user-agent') || 'PORTEX Web Client';
  const ipAddress = request?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';

  const session: PlatformSessionRecord = {
    id: sid,
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    userAgent,
    ipAddress,
    revokedAt: null,
    expiresAt: new Date(expMs).toISOString(),
    createdAt: new Date(now).toISOString(),
  };

  mutatePlatformDb(db => {
    db.sessions.unshift(session);
    db.sessions = db.sessions.slice(0, 500);
  });

  const signedToken = signSessionToken({
    sid,
    uid: user.id,
    role: user.role,
    tv: user.tokenVersion,
    exp: expMs,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    city: user.city,
    isVerified: user.isVerified,
  });

  return { session, signedToken };
}

export function attachSessionCookies(
  response: NextResponse,
  signedToken: string,
  role: UserRole
): NextResponse {
  const isProd = process.env.NODE_ENV === 'production';
  response.cookies.set(SESSION_COOKIE_NAME, signedToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });
  // Non-sensitive hint cookie used strictly by Next.js proxy.ts for UX redirects; backend routes still verify signed HTTP-only cookie
  response.cookies.set('portex_role_hint', role, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });
  return response;
}

export function clearSessionCookies(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, '', { path: '/', maxAge: 0 });
  response.cookies.set('portex_role_hint', '', { path: '/', maxAge: 0 });
  return response;
}

export function revokeUserSessions(userId: string, allSessions = false, currentSid?: string): void {
  const nowIso = new Date().toISOString();
  mutatePlatformDb(db => {
    const user = db.users.find(u => u.id === userId);
    if (allSessions && user) {
      user.tokenVersion += 1;
    }
    db.sessions.forEach(s => {
      if (s.userId === userId && (allSessions || s.id === currentSid)) {
        s.revokedAt = nowIso;
      }
    });
  });
}

export function issueOtpCode(
  identifier: string,
  purpose: AuthOtpRecord['purpose'],
  digits = 4
): { record: AuthOtpRecord; code: string; deliveryMode: 'LIVE_SMS_OR_EMAIL' | 'SANDBOX_MODE' } {
  const normId = identifier.trim().toLowerCase();
  const code = generateNumericOtp(digits);
  const now = Date.now();
  const hasSms = Boolean(process.env.TWILIO_ACCOUNT_SID || process.env.MSG91_AUTH_KEY);
  const hasEmail = Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
  const deliveryMode: 'LIVE_SMS_OR_EMAIL' | 'SANDBOX_MODE' =
    (normId.includes('@') && hasEmail) || (!normId.includes('@') && hasSms)
      ? 'LIVE_SMS_OR_EMAIL'
      : 'SANDBOX_MODE';

  const record: AuthOtpRecord = {
    id: `otp_${now}_${Math.random().toString(36).slice(2, 7)}`,
    identifier: normId,
    purpose,
    otpHash: sha256(code),
    sandboxCodePreview: deliveryMode === 'SANDBOX_MODE' ? code : undefined,
    attempts: 0,
    maxAttempts: 5,
    expiresAt: new Date(now + 5 * 60 * 1000).toISOString(),
    usedAt: null,
    createdAt: new Date(now).toISOString(),
  };

  mutatePlatformDb(db => {
    // Invalidate earlier unused OTPs for same identifier & purpose
    db.authOtps.forEach(o => {
      if (o.identifier === normId && o.purpose === purpose && !o.usedAt) {
        o.usedAt = new Date(now).toISOString();
      }
    });
    db.authOtps.unshift(record);
    db.authOtps = db.authOtps.slice(0, 300);
  });

  return { record, code, deliveryMode };
}

export function verifyOtpCode(
  identifier: string,
  purpose: AuthOtpRecord['purpose'],
  submittedCode: string
): { valid: true } | { valid: false; error: string } {
  const normId = identifier.trim().toLowerCase();
  const cleanCode = submittedCode.trim();
  if (!cleanCode) return { valid: false, error: 'OTP code is required.' };

  return mutatePlatformDb(db => {
    const rec = db.authOtps.find(
      o => o.identifier === normId && o.purpose === purpose && !o.usedAt
    );
    if (!rec) {
      return { valid: false, error: 'No active OTP found. Please request a new OTP.' };
    }
    if (new Date(rec.expiresAt).getTime() < Date.now()) {
      rec.usedAt = new Date().toISOString();
      return { valid: false, error: 'OTP expired. Please request a new OTP.' };
    }
    if (rec.attempts >= rec.maxAttempts) {
      return { valid: false, error: 'Maximum OTP attempts exceeded. Please request a fresh OTP.' };
    }

    rec.attempts += 1;
    if (sha256(cleanCode) !== rec.otpHash) {
      const remaining = Math.max(0, rec.maxAttempts - rec.attempts);
      return {
        valid: false,
        error: remaining > 0 ? `Invalid OTP. ${remaining} attempts remaining.` : 'OTP locked after 5 failed attempts.',
      };
    }

    rec.usedAt = new Date().toISOString();
    return { valid: true };
  });
}
