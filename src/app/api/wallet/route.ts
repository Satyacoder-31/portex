import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import {
  flushPlatformDbToCloud,
  mutatePlatformDb,
  syncPlatformDbFromCloud,
} from '@/lib/server/platformStore';
import type { WalletTransactionRecord } from '@/lib/server/platformTypes';
import {
  CHAT_FREE_MESSAGES,
  CHAT_MESSAGE_PRICE,
  MAX_WALLET_TOPUP,
  MIN_WALLET_TOPUP,
} from '@/lib/utils/wallet';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const user = db.users.find(u => u.id === auth.user.id);

  return NextResponse.json({
    success: true,
    balance: user?.walletBalance || 0,
    transactions: db.walletTransactions
      .filter(t => t.userId === auth.user.id)
      .slice(0, 50),
    chat: {
      freeMessages: CHAT_FREE_MESSAGES,
      pricePerMessage: CHAT_MESSAGE_PRICE,
    },
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();

    if (body.action === 'topUp') {
      const amount = Math.round(Number(body.amount));
      if (!Number.isFinite(amount) || amount < MIN_WALLET_TOPUP || amount > MAX_WALLET_TOPUP) {
        return NextResponse.json(
          {
            success: false,
            error: `Top-up must be between ₹${MIN_WALLET_TOPUP} and ₹${MAX_WALLET_TOPUP}.`,
          },
          { status: 400 }
        );
      }

      const result = mutatePlatformDb(db => {
        const user = db.users.find(u => u.id === auth.user.id);
        if (!user) return null;
        user.walletBalance = Math.round((user.walletBalance + amount) * 100) / 100;

        const tx: WalletTransactionRecord = {
          id: `wtx_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          userId: user.id,
          amount,
          type: 'TOPUP',
          description: `Wallet top-up via ${String(body.method || 'UPI')}`,
          balanceAfter: user.walletBalance,
          referenceId: `TOP${Date.now().toString().slice(-8)}`,
          createdAt: new Date().toISOString(),
        };
        db.walletTransactions.unshift(tx);
        return { balance: user.walletBalance, transaction: tx };
      });

      if (!result) {
        return NextResponse.json({ success: false, error: 'User not found.' }, { status: 404 });
      }

      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, ...result });
    }

    return NextResponse.json({ success: false, error: 'Unsupported wallet action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Wallet request failed.' }, { status: 400 });
  }
}
