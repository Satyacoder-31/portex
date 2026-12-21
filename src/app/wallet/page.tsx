'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Wallet, Loader2, MessageSquare, Plus, ArrowDownLeft, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { CHAT_FREE_MESSAGES, CHAT_UNLOCK_FEE } from '@/lib/utils/wallet';

type Tx = {
  id: string;
  amount: number;
  type: string;
  description: string;
  balanceAfter: number;
  createdAt: string;
};

export default function WalletPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [amount, setAmount] = useState(500);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await fetch('/api/wallet', { cache: 'no-store' });
    if (res.status === 401) {
      setError('Please sign in to open your wallet.');
      return;
    }
    const data = await res.json();
    if (!res.ok || !data.success) {
      setError(data.error || 'Could not load wallet.');
      return;
    }
    setBalance(data.balance || 0);
    setTransactions(data.transactions || []);
  };

  useEffect(() => {
    (async () => {
      try {
        await load();
      } catch {
        setError('Network error while loading wallet.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const topUp = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'topUp', amount }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Top-up failed.');
        return;
      }
      setBalance(data.balance);
      await load();
    } catch {
      setError('Network error during top-up.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">PORTEX Wallet</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Used for the one-time ₹{CHAT_UNLOCK_FEE} negotiation unlock fee after {CHAT_FREE_MESSAGES} free messages per side.
          </p>
        </div>
        <Link
          href="/negotiations"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-bold text-slate-800 dark:text-slate-100"
        >
          <MessageSquare className="w-4 h-4 text-[#FF9800]" /> Negotiations
        </Link>
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> Loading wallet…
        </div>
      ) : error && transactions.length === 0 && balance === 0 ? (
        <div className="p-8 rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-center space-y-3">
          <Wallet className="w-8 h-8 mx-auto text-emerald-500" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{error}</p>
          <Link
            href="/login"
            className="inline-flex px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] text-xs font-black"
          >
            Sign in
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-5 rounded-3xl bg-gradient-to-br from-[#0B1424] via-[#101D32] to-[#17263B] text-white border border-[#FF9800]/30 shadow-lg shadow-[#0B1424]/25">
              <span className="text-[10px] font-black uppercase tracking-wider text-white/70">Available Balance</span>
              <div className="text-3xl font-black mt-1">₹{balance.toLocaleString('en-IN')}</div>
              <p className="text-[10px] text-white/70 mt-1">
                Covers {Math.floor(balance / CHAT_UNLOCK_FEE)} one-time ₹{CHAT_UNLOCK_FEE} negotiation unlocks
              </p>
            </div>

            <div className="p-5 rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-3">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Add Money</span>
              <div className="flex flex-wrap gap-2">
                {[100, 500, 1000, 2000].map(v => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmount(v)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-colors cursor-pointer ${
                      amount === v
                        ? 'bg-[#FF9800] text-[#0B1424] border-[#FF9800]/40'
                        : 'bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-zinc-700'
                    }`}
                  >
                    ₹{v}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={amount}
                  onChange={e => setAmount(Number(e.target.value) || 0)}
                  className="w-28 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={topUp}
                  disabled={busy || amount < 50}
                  className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  {busy ? 'Adding…' : `Add ₹${amount}`}
                </button>
              </div>
              {error && <p className="text-[10px] text-rose-500 font-semibold">{error}</p>}
              <p className="flex items-center gap-1 text-[10px] text-slate-400">
                <ShieldCheck className="w-3 h-3 text-emerald-500" /> Demo UPI top-up. No real money is charged.
              </p>
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <span className="text-xs font-black text-slate-800 dark:text-slate-100">Transactions</span>
              <span className="text-[10px] text-slate-400">{transactions.length} entries</span>
            </div>
            {transactions.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">No wallet activity yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                {transactions.map(tx => {
                  const credit = tx.amount > 0;
                  return (
                    <div key={tx.id} className="px-5 py-3 flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                          credit
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-500/10 text-rose-500'
                        }`}
                      >
                        {credit ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {tx.description}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {new Date(tx.createdAt).toLocaleString('en-IN')} · balance ₹
                          {Number(tx.balanceAfter).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-black ${
                          credit ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                        }`}
                      >
                        {credit ? '+' : ''}₹{Math.abs(tx.amount).toLocaleString('en-IN')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
