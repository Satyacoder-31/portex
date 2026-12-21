import { NextResponse } from 'next/server';
import { requireUser, sanitizeUser } from '@/lib/server/authService';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import { checkRateLimit } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const user = db.users.find(u => u.id === auth.user.id) || auth.user;
  const transactions = db.referralTransactions.filter(
    r => r.referrerUserId === user.id || r.referredUserId === user.id
  );

  return NextResponse.json({
    success: true,
    referralCode: user.referralCode,
    referredBy: user.referredBy || null,
    loyaltyPoints: user.loyaltyPoints || 0,
    walletBalance: user.walletBalance || 0,
    rewardConfig: {
      referralBonusPoints: db.settings.referralBonusPoints || 100,
      referralRewardInr: db.settings.referralRewardInr || 75,
      pointValueInr: 0.5,
      minRedeemPoints: 100,
    },
    transactions,
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`referral:${auth.user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: `Too many requests. Try again in ${rl.resetAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const action = body.action;
    const nowIso = new Date().toISOString();

    if (action === 'applyReferralCode') {
      const code = String(body.code || '').trim().toUpperCase();
      if (!code) {
        return NextResponse.json({ success: false, error: 'Referral code is required.' }, { status: 400 });
      }

      const result = mutatePlatformDb<{
        ok: boolean;
        error?: string;
        referrerId?: string;
        rewardInr?: number;
        points?: number;
        user?: any;
      }>(db => {
        const me = db.users.find(u => u.id === auth.user.id);
        if (!me) return { ok: false, error: 'User not found.' };
        if (me.referredBy) {
          return { ok: false, error: `Referral already applied (${me.referredBy}).` };
        }
        const referrer = db.users.find(
          u => u.referralCode.toUpperCase() === code && u.id !== me.id && !u.isSuspended
        );
        if (!referrer) {
          return { ok: false, error: 'Invalid or self-owned referral code.' };
        }

        const rewardInr = db.settings.referralRewardInr || 75;
        const points = db.settings.referralBonusPoints || 100;
        const welcomeBonusInr = 50;
        const welcomePoints = 50;

        me.referredBy = referrer.referralCode;
        me.walletBalance = Math.round((me.walletBalance + welcomeBonusInr) * 100) / 100;
        me.loyaltyPoints = (me.loyaltyPoints || 0) + welcomePoints;

        referrer.walletBalance = Math.round((referrer.walletBalance + rewardInr) * 100) / 100;
        referrer.loyaltyPoints = (referrer.loyaltyPoints || 0) + points;

        db.referralTransactions.unshift({
          id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          referrerUserId: referrer.id,
          referredUserId: me.id,
          referredUserName: me.fullName,
          referralCode: referrer.referralCode,
          rewardInr,
          pointsAwarded: points,
          status: 'CREDITED',
          createdAt: nowIso,
        });

        return { ok: true, referrerId: referrer.id, rewardInr, points, user: me };
      });

      if (!result.ok) {
        return NextResponse.json({ success: false, error: result.error }, { status: 400 });
      }

      if (result.referrerId) {
        sendPlatformNotification({
          userId: result.referrerId,
          title: `Referral Reward Credited (+₹${result.rewardInr})`,
          message: `${auth.user.fullName} joined using your referral code. ₹${result.rewardInr} & ${result.points} pts credited.`,
          type: 'ACCOUNT',
          actionUrl: '/dashboard',
          channels: ['IN_APP', 'SMS'],
        });
      }

      await flushPlatformDbToCloud();
      return NextResponse.json({
        success: true,
        message: 'Referral applied! ₹50 wallet bonus and 50 loyalty points added.',
        user: sanitizeUser(result.user),
      });
    }

    if (action === 'redeemPoints') {
      const pointsToRedeem = Math.floor(Number(body.points) || 0);
      if (pointsToRedeem < 100) {
        return NextResponse.json(
          { success: false, error: 'Minimum 100 loyalty points required to redeem.' },
          { status: 400 }
        );
      }

      const result = mutatePlatformDb<{ ok: boolean; error?: string; creditedInr?: number; user?: any }>(db => {
        const me = db.users.find(u => u.id === auth.user.id);
        if (!me) return { ok: false, error: 'User not found.' };
        if ((me.loyaltyPoints || 0) < pointsToRedeem) {
          return { ok: false, error: `Insufficient loyalty points (available: ${me.loyaltyPoints || 0}).` };
        }
        const creditedInr = Math.round(pointsToRedeem * 0.5 * 100) / 100;
        me.loyaltyPoints -= pointsToRedeem;
        me.walletBalance = Math.round((me.walletBalance + creditedInr) * 100) / 100;
        return { ok: true, creditedInr, user: me };
      });

      if (!result.ok) {
        return NextResponse.json({ success: false, error: result.error }, { status: 400 });
      }

      await flushPlatformDbToCloud();
      return NextResponse.json({
        success: true,
        creditedInr: result.creditedInr,
        user: sanitizeUser(result.user),
      });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
