'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MessageSquare, Wallet, Loader2, ArrowRight, ShieldCheck } from 'lucide-react';
import NegotiationChatModal from '@/components/marketplace/NegotiationChatModal';
import { CHAT_FREE_MESSAGES, CHAT_UNLOCK_FEE } from '@/lib/utils/wallet';

type Conv = {
  id: string;
  participant1Id: string;
  participant2Id: string;
  participant1Name: string;
  participant2Name: string;
  listingId?: string;
  listingTitle?: string;
  listingPrice?: number;
  listingSummary?: { sellerId?: string } | null;
  lastMessage: string;
  updatedAt: string;
};

function NegotiationsContent() {
  const searchParams = useSearchParams();
  const convParam = searchParams.get('conv');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conv[]>([]);
  const [wallet, setWallet] = useState(0);
  const [freeLeft, setFreeLeft] = useState<Record<string, { left: number; unlocked: boolean }>>({});
  const [activeConvId, setActiveConvId] = useState<string | null>(convParam);
  const [meId, setMeId] = useState<string | null>(null);

  useEffect(() => {
    if (convParam) {
      setActiveConvId(convParam);
    }
  }, [convParam]);

  const loadInbox = useCallback(async (quiet = false) => {
    try {
      const chatRes = await fetch('/api/chat', { cache: 'no-store' });
      if (chatRes.status === 401) {
        setError('Please sign in to see your negotiations.');
        return;
      }
      const data = await chatRes.json();
      if (!chatRes.ok || !data.success) {
        if (!quiet) setError(data.error || 'Could not load negotiations.');
        return;
      }
      setError(null);
      setConversations(
        [...(data.conversations || [])].sort(
          (a: Conv, b: Conv) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        )
      );
      setWallet(data.walletBalance || 0);
      setFreeLeft(
        Object.fromEntries(
          Object.entries(data.negotiations || {}).map(([id, meta]: [string, any]) => [
            id,
            { left: meta.left ?? CHAT_FREE_MESSAGES, unlocked: Boolean(meta.unlocked) },
          ])
        )
      );
    } catch {
      if (!quiet) setError('Network error while loading negotiations.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const [, meRes] = await Promise.all([
        loadInbox(false),
        fetch('/api/auth/me', { cache: 'no-store' }).catch(() => null),
      ]);
      if (meRes && meRes.ok) {
        const me = await meRes.json();
        setMeId(me.user?.id || null);
      }
    })();

    const timer = setInterval(() => {
      loadInbox(true).catch(() => {});
    }, 2500);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/realtime/stream');
      es.addEventListener('chat:message', () => {
        loadInbox(true).catch(() => {});
      });
    } catch {
      // Fallback polling remains active
    }

    return () => {
      clearInterval(timer);
      if (es) es.close();
    };
  }, [loadInbox]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#172033] dark:text-white">Negotiations</h1>
          <p className="text-xs text-[#526075] dark:text-slate-400">
            Buyer ↔ seller chats. First {CHAT_FREE_MESSAGES} messages per side are free; then a one-time ₹
            {CHAT_UNLOCK_FEE} wallet unlock fee for unlimited negotiation.
          </p>
        </div>
        <Link
          href="/wallet"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 text-xs font-bold text-slate-800 dark:text-slate-100"
        >
          <Wallet className="w-4 h-4 text-emerald-500" />
          Wallet ₹{wallet.toLocaleString('en-IN')}
        </Link>
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> Loading negotiations…
        </div>
      ) : error ? (
        <div className="p-8 rounded-3xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 text-center space-y-3">
          <MessageSquare className="w-8 h-8 mx-auto text-[#0755C9]" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{error}</p>
          <Link
            href="/login"
            className="inline-flex px-4 py-2 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white text-xs font-black"
          >
            Sign in
          </Link>
        </div>
      ) : conversations.length === 0 ? (
        <div className="p-10 rounded-3xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 text-center space-y-2">
          <MessageSquare className="w-8 h-8 mx-auto text-[#0755C9]" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">No negotiations yet</p>
          <p className="text-xs text-[#526075] dark:text-slate-400">
            Open any marketplace listing and tap <strong>Negotiate / Chat Seller</strong> to start.
          </p>
          <Link
            href="/marketplace"
            className="inline-flex px-4 py-2 rounded-xl bg-[#0755C9] text-white text-xs font-black"
          >
            Browse TradeSquare
          </Link>
        </div>
      ) : (
        <div className="space-y-2.5">
          {conversations.map(conv => {
            const isSeller = Boolean(
              meId && (conv.listingSummary?.sellerId === meId || conv.participant2Id === meId)
            );
            const partnerName = isSeller ? conv.participant1Name : conv.participant2Name;
            const meta = freeLeft[conv.id] || { left: CHAT_FREE_MESSAGES, unlocked: false };
            const left = meta.left;
            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => setActiveConvId(conv.id)}
                className="w-full text-left p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 hover:border-[#0755C9]/60 transition-colors cursor-pointer flex items-center gap-3"
              >
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#0755C9] to-[#0645A5] text-white flex items-center justify-center font-black shrink-0">
                  {partnerName.slice(0, 1).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-xs text-[#172033] dark:text-white truncate">
                      {partnerName}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-[#0755C9]/10 text-[#0645A5] dark:text-sky-300 font-bold">
                      {isSeller ? 'Buyer' : 'Seller'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#526075] dark:text-slate-400 truncate">
                    {conv.listingTitle || 'Marketplace negotiation'}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">{conv.lastMessage}</p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <span
                    className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                      meta.unlocked
                        ? 'bg-sky-500/10 text-sky-600 dark:text-sky-300'
                        : left > 0
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {meta.unlocked ? 'Unlocked' : left > 0 ? `${left} free left` : `₹${CHAT_UNLOCK_FEE} unlock`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 ml-auto" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      <p className="flex items-center gap-1.5 text-[10px] text-slate-400">
        <ShieldCheck className="w-3 h-3 text-emerald-500" />
        One-time ₹{CHAT_UNLOCK_FEE} unlock charges are deducted from your PORTEX wallet; top up anytime.
      </p>

      <NegotiationChatModal
        open={Boolean(activeConvId)}
        conversationId={activeConvId}
        onClose={() => {
          setActiveConvId(null);
          void loadInbox(true);
        }}
      />
    </div>
  );
}

export default function NegotiationsPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-4xl mx-auto px-4 py-12 text-center text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> Loading negotiations…
        </div>
      }
    >
      <NegotiationsContent />
    </Suspense>
  );
}
