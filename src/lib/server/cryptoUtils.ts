import crypto from 'crypto';

function getSigningSecret(): string {
  return (
    process.env.PORTEX_AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.OLA_MAPS_CLIENT_SECRET ||
    'portex-local-dev-signing-key-configure-in-production'
  );
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateNumericOtp(digits = 4): string {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return String(crypto.randomInt(min, max + 1));
}

export interface SessionTokenPayload {
  sid: string;
  uid: string;
  role: string;
  tv: number;
  exp: number;
  email?: string;
  fullName?: string;
  phone?: string;
  city?: string;
  isVerified?: boolean;
}

export function signSignedBlob<T>(payload: T): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifySignedBlob<T>(token: string): T | null {
  try {
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = crypto
      .createHmac('sha256', getSigningSecret())
      .update(body)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as T & { exp?: number };
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signSessionToken(payload: SessionTokenPayload): string {
  return signSignedBlob(payload);
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  const parsed = verifySignedBlob<SessionTokenPayload>(token);
  if (!parsed || !parsed.exp || Date.now() > parsed.exp) return null;
  return parsed;
}

export function verifyHmacSha256(payload: string, signature: string, secret: string): boolean {
  try {
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function maskPhoneNumber(phone?: string): string {
  if (!phone) return 'Protected';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '******';
  return `+91 ******${digits.slice(-4)}`;
}
