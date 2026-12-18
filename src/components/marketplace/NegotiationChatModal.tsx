'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2, Send, Wallet, X, Sparkles, ShieldCheck } from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { CHAT_FREE_MESSAGES, CHAT_MESSAGE_PRICE } from '@/lib/utils/wallet';

type ListingInfo = {
  id: string;
  title: string;
  price: number;
  image?: string;
  sellerId: string;
  sellerName: string;
  sellerAvatar?: string;
};

type ServerMessage = {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  isAutoReply?: boolean;
  offerAmount?: number;
  createdAt: string;
};

type ServerConversation = {
  id: string;
  participant1Id: string;
  participant2Id: string;
  participant1Name: string;
  participant2Name: string;
  listingId?: string;
  listingTitle?: string;
  listingPrice?: number;
};

type Props = {
  open: boolean;
  onClose: () => void;
  listing?: ListingInfo | null;
  conversationId?: string | null;
};

export default function NegotiationChatModal({ open, onClose, listing, conversationId }: Props) {
  const { currentUser, showToast } = usePortex();
  const [conv, setConv] = useState<ServerConversation | null>(null);
  const [messages, setMessages] = useState<ServerMessage[]>([]);
  const [wallet, setWallet] = useState(0);
  const [freeLeft, setFreeLeft] = useState(CHAT_FREE_MESSAGES);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [topUpBusy, setTopUpBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, []);

  const loadThread = useCallback(
    async (convId: string) => {
      const res = await fetch('/api/chat', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const found = (data.conversations || []).find((c: ServerConversation) => c.id === convId);
      if (!found) return;
      setConv(found);
      setMessages(data.messages?.[convId] || []);
      setWallet(data.walletBalance || 0);
      setFreeLeft(data.negotiations?.[convId]?.left ?? CHAT_FREE_MESSAGES);
      setTimeout(scrollToBottom, 40);
    },
    [scrollToBottom]
  );

  useEffect(() => {
    if (!open) {
      initializedRef.current = false;
      return;
    }
    if (initializedRef.current) return;
    initializedRef.current = true;

    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        if (conversationId) {
          await loadThread(conversationId);
          return;
        }
        if (!listing) return;
        if (currentUser?.id && currentUser.id === listing.sellerId) {
          setError('This is your own listing. Open Negotiations to reply to buyers.');
          return;
        }

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'createOrGet',
            contactId: listing.sellerId,
            contactName: `${listing.sellerName} (Seller)`,
            contactAvatar: listing.sellerAvatar,
            contactRole: 'SELLER',
            listingId: listing.id,
            listingTitle: listing.title,
            listingPrice: listing.price,
            listingImage: listing.image,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setError(data.error || 'Could not open negotiation.');
          return;
        }
        if (!cancelled) {
          setConv(data.conversation);
          setMessages(data.messages || []);
          setWallet(data.walletBalance || 0);
          setFreeLeft(data.negotiation?.left ?? CHAT_FREE_MESSAGES);
          setTimeout(scrollToBottom, 60);
        }
      } catch {
        if (!cancelled) setError('Network error while opening chat.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, conversationId, listing, currentUser?.id, loadThread, scrollToBottom]);

  useEffect(() => {
    if (!open || !conv) return;
    const timer = setInterval(() => {
      loadThread(conv.id).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [open, conv?.id, loadThread]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conv || !input.trim() || sending) return;

    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sendMessage',
          conversationId: conv.id,
          content: input.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Message could not be sent.');
        if (typeof data.walletBalance === 'number') setWallet(data.walletBalance);
        return;
      }

      setInput('');
      setMessages(prev => {
        const next = [...prev, data.message];
        if (data.autoReply) next.push(data.autoReply);
        return next;
      });
      if (typeof data.walletBalance === 'number') setWallet(data.walletBalance);
      if (typeof data.freeLeft === 'number') setFreeLeft(data.freeLeft);
      setTimeout(scrollToBottom, 40);
    } catch {
      setError('Network error while sending.');
    } finally {
      setSending(false);
    }
  };

  const handleTopUp = async (amount = 500) => {
    setTopUpBusy(true);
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
      setWallet(data.balance);
      showToast(`₹${amount} added to your wallet.`);
    } catch {
      setError('Network error during top-up.');
    } finally {
      setTopUpBusy(false);
    }
  };

  if (!open) return null;

  const paidMode = freeLeft <= 0;
  const title = conv?.listingTitle || listing?.title || 'Negotiation';

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-sm">
      <div className="w-full sm:max-w-lg h-[88dvh] sm:h-[640px] bg-white dark:bg-[#0B1424] sm:rounded-3xl rounded-t-3xl border border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FF9800]/15 text-[#F57C00] dark:text-sky-300 border border-[#FF9800]/30">
                Negotiation Chat
              </span>
              {paidMode && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                  ₹{CHAT_MESSAGE_PRICE}/message
                </span>
              )}
            </div>
            <h3 className="font-black text-sm text-slate-900 dark:text-white truncate mt-1">{title}</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {conv?.listingPrice ? `Asking ₹${conv.listingPrice.toLocaleString('en-IN')} · ` : ''}
              First {CHAT_FREE_MESSAGES} messages are auto-negotiated
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
            aria-label="Close negotiation chat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70 dark:bg-[#0b0c10]">
          {loading && (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin mr-2" /> Opening chat…
            </div>
          )}
          {!loading && messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2">
              <Sparkles className="w-7 h-7 text-[#FF9800]" />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Start negotiating on this listing
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ask about condition, price or pickup. The other side replies automatically for the first{' '}
                {CHAT_FREE_MESSAGES} messages.
              </p>
            </div>
          )}
          {messages.map(m => {
            const mine = m.senderId === currentUser?.id;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className="max-w-[82%] space-y-1">
                  <div
                    className={`px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                      mine
                        ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] rounded-br-md'
                        : 'bg-white dark:bg-zinc-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-zinc-700 rounded-bl-md'
                    }`}
                  >
                    {m.offerAmount ? (
                      <div className="space-y-0.5">
                        <span className="block font-black">Offer ₹{Number(m.offerAmount).toLocaleString('en-IN')}</span>
                        {m.content && <span className="block text-[11px] opacity-90">{m.content}</span>}
                      </div>
                    ) : (
                      m.content
                    )}
                  </div>
                  <div className={`text-[9px] text-slate-400 flex items-center gap-1 ${mine ? 'justify-end' : ''}`}>
                    {m.isAutoReply && (
                      <span className="px-1.5 py-0.5 rounded bg-[#FF9800]/10 text-[#F57C00] dark:text-sky-300 font-bold">
                        Auto-reply
                      </span>
                    )}
                    <span>{m.senderName}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-slate-200 dark:border-zinc-800 space-y-2 bg-white dark:bg-[#0B1424]">
          {error && (
            <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-600 dark:text-rose-300 flex items-center gap-2">
              <span className="flex-1">{error}</span>
              <button
                type="button"
                disabled={topUpBusy}
                onClick={() => handleTopUp(500)}
                className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-black cursor-pointer disabled:opacity-60"
              >
                {topUpBusy ? 'Adding…' : 'Add ₹500'}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between text-[10px] font-bold">
            <span className={paidMode ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
              {paidMode
                ? `Free limit reached · ₹${CHAT_MESSAGE_PRICE}/message`
                : `${freeLeft} of ${CHAT_FREE_MESSAGES} free messages left`}
            </span>
            <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <Wallet className="w-3 h-3" /> ₹{wallet.toLocaleString('en-IN')}
              <Link href="/wallet" className="text-[#F57C00] dark:text-[#FF9800] hover:underline ml-1">
                Wallet
              </Link>
            </span>
          </div>

          <form onSubmit={handleSend} className="flex items-center gap-2">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder={paidMode ? `Type message (₹${CHAT_MESSAGE_PRICE})…` : 'Ask about price, condition or pickup…'}
              className="flex-1 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="p-2.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] disabled:opacity-50 cursor-pointer"
              aria-label="Send negotiation message"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>

          <div className="flex items-center gap-1 text-[9px] text-slate-400">
            <ShieldCheck className="w-3 h-3 text-emerald-500" />
            Wallet-paid messages are charged ₹{CHAT_MESSAGE_PRICE} each after the free limit.
          </div>
        </div>
      </div>
    </div>
  );
}
