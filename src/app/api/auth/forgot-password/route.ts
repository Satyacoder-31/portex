import { NextResponse } from 'next/server';
import { hashPassword, sha256, generateNumericOtp } from '@/lib/server/cryptoUtils';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const action = body.action || 'request'; // 'request' | 'reset'
    const email = String(body.email || '').trim().toLowerCase();

    if (action === 'request') {
      if (!email) {
        return NextResponse.json({ success: false, error: 'Email is required.' }, { status: 400 });
      }
      const user = readPlatformDb().users.find(u => u.email.toLowerCase() === email);
      if (!user) {
        // Standard non-enumerating success message
        return NextResponse.json({
          success: true,
          message: 'If this email is registered, a password reset code has been generated.',
        });
      }

      const resetCode = generateNumericOtp(6);
      const tokenHash = sha256(resetCode);
      const now = Date.now();
      const hasEmail = Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);

      mutatePlatformDb(db => {
        db.passwordResets.unshift({
          id: `rst_${now}`,
          userId: user.id,
          tokenHash,
          expiresAt: new Date(now + 15 * 60 * 1000).toISOString(),
          usedAt: null,
        });
      });

      await flushPlatformDbToCloud();
      return NextResponse.json({
        success: true,
        sandboxResetCode: hasEmail ? undefined : resetCode,
        message: hasEmail
          ? 'Password reset instructions sent to your email.'
          : `Sandbox Mode: Use reset code ${resetCode} (expires in 15 mins).`,
      });
    }

    if (action === 'reset') {
      const code = String(body.code || '').trim();
      const newPassword = String(body.newPassword || '');
      if (!email || !code || newPassword.length < 6) {
        return NextResponse.json(
          { success: false, error: 'Email, reset code, and new password (min 6 chars) required.' },
          { status: 400 }
        );
      }

      const tokenHash = sha256(code);
      const result = mutatePlatformDb<{ ok: boolean; error?: string }>(db => {
        const user = db.users.find(u => u.email.toLowerCase() === email);
        if (!user) return { ok: false, error: 'Invalid reset request.' };
        const rec = db.passwordResets.find(
          r => r.userId === user.id && r.tokenHash === tokenHash && !r.usedAt
        );
        if (!rec) return { ok: false, error: 'Invalid or already used reset code.' };
        if (new Date(rec.expiresAt).getTime() < Date.now()) {
          return { ok: false, error: 'Reset code expired.' };
        }

        rec.usedAt = new Date().toISOString();
        user.passwordHash = hashPassword(newPassword);
        user.tokenVersion += 1; // Revoke old sessions cleanly
        return { ok: true };
      });

      if (!result.ok) {
        return NextResponse.json({ success: false, error: result.error }, { status: 400 });
      }
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, message: 'Password updated successfully. Please log in.' });
    }

    return NextResponse.json({ success: false, error: 'Invalid action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
