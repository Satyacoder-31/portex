'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Loader2,
  Send,
  Wallet,
  X,
  Sparkles,
  ShieldCheck,
  Tag,
  Clock,
  Lock,
  CheckCircle2,
  Truck,
  Store,
  History,
  BadgeCheck,
  HelpCircle,
  Banknote,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { CHAT_FREE_MESSAGES, CHAT_UNLOCK_FEE } from '@/lib/utils/wallet';

type ListingInfo = {
  id: string;
  title: string;
  price: number;
  image?: string;
  sellerId: string;
  sellerName: string;
  sellerAvatar?: string;
};

type ListingSummary = {
  id: string;
  title: string;
  price: number;
  originalPrice?: number;
  image?: string;
  condition?: string;
  weightKg?: number;
  dimensions?: string;
  location?: { lat: number; lng: number; city: string; address?: string };
  recommendedVehicle?: string;
  status?: string;
  sellerId: string;
  sellerName: string;
  sellerAvatar?: string;
  sellerPhone?: string;
};

type PartnerStatus = {
  userId: string;
  name: string;
  isOnline: boolean;
  lastActiveAt: string | null;
  label: string;
  isVerified: boolean;
};

type OfferHistoryItem = {
  id: string;
  senderId: string;
  senderName: string;
  offerAmount: number;
  offerStatus: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  offerExpiresAt: string;
  offerExtendedCount: number;
  content: string;
  createdAt: string;
};

type ActivityItem = {
  id: string;
  actorId?: string;
  actorName: string;
  action: string;
  detail: string;
  createdAt: string;
};

type ServerMessage = {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  isAutoReply?: boolean;
  offerAmount?: number;
  offerStatus?: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  offerExpiresAt?: string;
  offerExtendedCount?: number;
  messageCategory?: 'QUESTION' | 'OFFER' | 'COUNTER' | 'SYSTEM' | 'TEXT';
  createdAt: string;
};

type ServerConversation = {
  id: string;
  participant1Id: string;
  participant2Id: string;
  participant1Name: string;
  participant2Name: string;
  participant2Role?: string;
  listingId?: string;
  listingTitle?: string;
  listingPrice?: number;
  listingImage?: string;
  unlockedByIds?: string[];
  agreedPrice?: number;
  agreedOfferMessageId?: string;
  agreedAt?: string;
  activityLog?: ActivityItem[];
  partnerStatus?: PartnerStatus;
  offerHistory?: OfferHistoryItem[];
  listingSummary?: ListingSummary | null;
};

type ProceedPayload = {
  acceptedPrice: number;
  fulfillmentMode: 'SELF_PICKUP' | 'PORTER_DELIVERY';
  codOnly: true;
};

type Props = {
  open: boolean;
  onClose: () => void;
  listing?: ListingInfo | null;
  conversationId?: string | null;
  onProceedToCheckout?: (payload: ProceedPayload) => void;
};

type QuestionOption = {
  label: string;
  questionKey:
    | 'AVAILABILITY'
    | 'PRODUCT_DETAILS'
    | 'WARRANTY'
    | 'ORIGINAL_BILL'
    | 'CONDITION'
    | 'DEFECTS'
    | 'ACCESSORIES'
    | 'INSPECTION'
    | 'PRICE';
};

const INITIAL_OPTIONS: QuestionOption[] = [
  { label: 'Is it available?', questionKey: 'AVAILABILITY' },
  { label: 'Share product details.', questionKey: 'PRODUCT_DETAILS' },
];

const VERIFICATION_QUESTIONS: QuestionOption[] = [
  { label: 'Product condition?', questionKey: 'CONDITION' },
  { label: 'Any defects or repairs?', questionKey: 'DEFECTS' },
  { label: 'Warranty available?', questionKey: 'WARRANTY' },
  { label: 'Accessories included?', questionKey: 'ACCESSORIES' },
  { label: 'Original bill available?', questionKey: 'ORIGINAL_BILL' },
  { label: 'Inspection or pickup?', questionKey: 'INSPECTION' },
];

const PRICE_OPTIONS: QuestionOption[] = [
  { label: 'Negotiate price', questionKey: 'PRICE' },
];

function formatExpiryLabel(iso?: string, status?: string): string {
  if (status === 'ACCEPTED') return 'Accepted & locked';
  if (status === 'DECLINED') return 'Declined';
  if (!iso) return '24h expiry';
  const diffMs = Date.parse(iso) - Date.now();
  if (status === 'EXPIRED' || diffMs <= 0) return 'Expired';
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  if (hours > 0) return `Expires in ${hours}h ${mins}m`;
  return `Expires in ${Math.max(1, mins)}m`;
}

function formatInr(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export default function NegotiationChatModal({
  open,
  onClose,
  listing,
  conversationId,
  onProceedToCheckout,
}: Props) {
  const router = useRouter();
  const { currentUser, showToast } = usePortex();
  const [conv, setConv] = useState<ServerConversation | null>(null);
  const [messages, setMessages] = useState<ServerMessage[]>([]);
  const [wallet, setWallet] = useState(0);
  const [freeLeft, setFreeLeft] = useState(CHAT_FREE_MESSAGES);
  const [unlocked, setUnlocked] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<'CHAT' | 'OFFERS' | 'SUMMARY'>('CHAT');
  const [showVerifyStrip, setShowVerifyStrip] = useState(false);

  const [input, setInput] = useState('');
  const [showOfferInput, setShowOfferInput] = useState(false);
  const [isCounterMode, setIsCounterMode] = useState(false);
  const [offerValue, setOfferValue] = useState('');
  const [respondingMsgId, setRespondingMsgId] = useState<string | null>(null);
  const [extendingMsgId, setExtendingMsgId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [topUpBusy, setTopUpBusy] = useState(false);

  // Delivery quote state for Deal Summary
  const [fulfillmentMode, setFulfillmentMode] = useState<'SELF_PICKUP' | 'PORTER_DELIVERY'>('SELF_PICKUP');
  const [deliveryQuote, setDeliveryQuote] = useState<{
    fee: number;
    distanceKm: number;
    durationMins: number;
    vehicleName: string;
  } | null>(null);
  const [quotingDelivery, setQuotingDelivery] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const loadedKeyRef = useRef<string | null>(null);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, []);

  const applyNegMeta = useCallback((meta?: { left?: number; unlocked?: boolean }) => {
    if (!meta) return;
    if (typeof meta.left === 'number') setFreeLeft(meta.left);
    if (typeof meta.unlocked === 'boolean') setUnlocked(meta.unlocked);
  }, []);

  const loadThread = useCallback(
    async (convId: string, quiet = false) => {
      const res = await fetch('/api/chat', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const found = (data.conversations || []).find((c: ServerConversation) => c.id === convId);
      if (!found) return;
      setConv(found);
      setMessages(data.messages?.[convId] || []);
      setWallet(data.walletBalance || 0);
      applyNegMeta(data.negotiations?.[convId]);
      if (!quiet) setTimeout(scrollToBottom, 40);
    },
    [applyNegMeta, scrollToBottom]
  );

  useEffect(() => {
    if (!open) {
      loadedKeyRef.current = null;
      setConv(null);
      setMessages([]);
      setInput('');
      setOfferValue('');
      setActiveTab('CHAT');
      setShowOfferInput(false);
      setError(null);
      setErrorCode(null);
      return;
    }

    const loadKey = conversationId ? `conv:${conversationId}` : listing ? `listing:${listing.id}` : 'none';
    if (loadedKeyRef.current === loadKey) return;
    loadedKeyRef.current = loadKey;

    let cancelled = false;
    (async () => {
      setLoading(true);
      setConv(null);
      setMessages([]);
      setError(null);
      setErrorCode(null);
      try {
        if (conversationId) {
          await loadThread(conversationId);
          return;
        }
        if (!listing) return;
        if (currentUser?.id && currentUser.id === listing.sellerId) {
          // Sellers must not initiate negotiations from their own listing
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
          setErrorCode(data.code || null);
          return;
        }
        if (!cancelled) {
          setConv(data.conversation);
          setMessages(data.messages || []);
          setWallet(data.walletBalance || 0);
          applyNegMeta(data.negotiation);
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
  }, [open, conversationId, listing, currentUser?.id, loadThread, applyNegMeta, scrollToBottom]);

  // Real-time sync: SSE event stream + crisp 2.5s polling fallback for buyer & seller parity
  useEffect(() => {
    if (!open || !conv?.id) return;
    const activeId = conv.id;
    const timer = setInterval(() => {
      loadThread(activeId, true).catch(() => {});
    }, 2500);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/realtime/stream');
      es.addEventListener('chat:message', () => {
        loadThread(activeId, true).catch(() => {});
      });
    } catch {
      // Fallback polling remains active
    }

    return () => {
      clearInterval(timer);
      if (es) es.close();
    };
  }, [open, conv?.id, loadThread]);

  // Quote PORTEX delivery fee when Summary tab is active with PORTEX Cargo Delivery selected
  useEffect(() => {
    if (!open || !conv?.agreedPrice || fulfillmentMode !== 'PORTER_DELIVERY') return;
    const summary = conv.listingSummary;
    const lat = summary?.location?.lat ?? 26.8467;
    const lng = summary?.location?.lng ?? 80.9462;
    const city = summary?.location?.city || 'Lucknow';

    let cancelled = false;
    setQuotingDelivery(true);
    fetch('/api/pricing/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pickup: { lat, lng, city },
        drop: { lat: lat + 0.032, lng: lng + 0.028, city },
        vehicleType: summary?.recommendedVehicle || 'TWO_WHEELER',
        weightKg: summary?.weightKg || 5,
        dimensions: summary?.dimensions || '40 x 30 x 20 cm',
      }),
    })
      .then(r => r.json())
      .then(d => {
        if (cancelled || !d.success) return;
        const best =
          (d.quotes || []).find((q: any) => q.vehicle?.type === d.recommendedVehicleType) ||
          (d.quotes || []).find((q: any) => q.isCompatible) ||
          (d.quotes || [])[0];
        if (best) {
          setDeliveryQuote({
            fee: Math.round(Number(best.pricing?.totalAmount || 0)),
            distanceKm: Number(d.distanceKm || 5.2),
            durationMins: Number(d.durationMins || 22),
            vehicleName: String(best.vehicle?.name || 'PORTEX Fleet'),
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setQuotingDelivery(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, conv?.agreedPrice, conv?.listingSummary, fulfillmentMode]);

  const sellerId =
    conv?.listingSummary?.sellerId ||
    listing?.sellerId ||
    (conv?.participant2Role === 'SELLER' ? conv.participant2Id : undefined);
  const isSeller = Boolean(currentUser?.id && sellerId && currentUser.id === sellerId);
  const hasActiveConversation = Boolean(conv?.id);
  const isOwnListingNoConv = !hasActiveConversation && Boolean(listing && currentUser?.id && currentUser.id === listing.sellerId);
  const originalPrice = conv?.listingSummary?.price || conv?.listingPrice || listing?.price || 0;
  const agreedPrice = conv?.agreedPrice;
  const isPriceLocked = Boolean(agreedPrice && agreedPrice > 0);
  const productImage = conv?.listingSummary?.image || conv?.listingImage || listing?.image || '';
  const title = conv?.listingSummary?.title || conv?.listingTitle || listing?.title || 'Negotiation';
  const partnerStatus = conv?.partnerStatus;
  const offerHistory = useMemo(() => conv?.offerHistory || [], [conv?.offerHistory]);
  const activityLog = useMemo(() => [...(conv?.activityLog || [])].reverse(), [conv?.activityLog]);
  const paywallActive = !unlocked && freeLeft <= 0;
  const composerDisabled = !hasActiveConversation || paywallActive || sending;

  const latestPartnerPendingOffer = useMemo(() => {
    for (let i = offerHistory.length - 1; i >= 0; i--) {
      const o = offerHistory[i];
      if (o.offerStatus === 'PENDING' && o.senderId !== currentUser?.id) return o;
    }
    return null;
  }, [offerHistory, currentUser?.id]);

  // Determine buyer's dynamic conversation stage
  const buyerStage = useMemo(() => {
    if (isPriceLocked) return 'PURCHASE' as const;
    if (latestPartnerPendingOffer) return 'COUNTEROFFER' as const;
    const myMsgs = messages.filter(m => m.senderId === currentUser?.id && !m.isAutoReply);
    if (myMsgs.length === 0) return 'INITIAL' as const;
    const myOffers = myMsgs.filter(m => Boolean(m.offerAmount));
    if (myMsgs.length <= 2 && myOffers.length === 0) return 'ENQUIRY' as const;
    return 'PRICE' as const;
  }, [isPriceLocked, latestPartnerPendingOffer, messages, currentUser?.id]);

  const recentlySentNormalized = useMemo(() => {
    const now = Date.now();
    return new Set(
      messages
        .filter(
          m =>
            m.senderId === currentUser?.id &&
            !m.isAutoReply &&
            !m.offerAmount &&
            now - Date.parse(m.createdAt) < 60000
        )
        .map(m => m.content.trim().toLowerCase().replace(/\s+/g, ' '))
    );
  }, [messages, currentUser?.id]);

  const sendPayload = async (payload: {
    content: string;
    offerAmount?: number;
    isCounterOffer?: boolean;
    messageCategory?: 'QUESTION' | 'OFFER' | 'COUNTER' | 'TEXT';
    questionKey?: QuestionOption['questionKey'];
  }) => {
    if (!conv || sending) return false;
    setSending(true);
    setError(null);
    setErrorCode(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sendMessage',
          conversationId: conv.id,
          content: payload.content,
          offerAmount: payload.offerAmount,
          isCounterOffer: payload.isCounterOffer,
          messageCategory: payload.messageCategory,
          questionKey: payload.questionKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Message could not be sent.');
        setErrorCode(data.code || null);
        if (typeof data.walletBalance === 'number') setWallet(data.walletBalance);
        return false;
      }

      setMessages(prev => {
        const seen = new Set(prev.map(m => m.id));
        const next = [...prev];
        if (data.message && !seen.has(data.message.id)) {
          next.push(data.message);
          seen.add(data.message.id);
        }
        if (data.autoReply && !seen.has(data.autoReply.id)) {
          next.push(data.autoReply);
        }
        return next;
      });
      if (typeof data.walletBalance === 'number') setWallet(data.walletBalance);
      if (typeof data.freeLeft === 'number') setFreeLeft(data.freeLeft);
      if (typeof data.unlocked === 'boolean') setUnlocked(data.unlocked);
      if (Array.isArray(data.offerHistory)) {
        setConv(prev => (prev ? { ...prev, offerHistory: data.offerHistory } : prev));
      }
      setTimeout(scrollToBottom, 40);
      return true;
    } catch {
      setError('Network error while sending.');
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleSellerSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const ok = await sendPayload({ content: input.trim(), messageCategory: 'TEXT' });
    if (ok) setInput('');
  };

  const handleBuyerOption = async (
    option: QuestionOption,
    category: 'QUESTION' | 'TEXT' = 'QUESTION'
  ) => {
    await sendPayload({
      content: option.label,
      messageCategory: category,
      questionKey: option.questionKey,
    });
  };

  const handleSendOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericOffer = Math.round(Number(offerValue));
    if (!Number.isFinite(numericOffer) || numericOffer <= 0) {
      setError('Enter a valid positive numerical offer amount.');
      return;
    }
    const content = isCounterMode
      ? `Counteroffer: ${formatInr(numericOffer)}`
      : `Offer: ${formatInr(numericOffer)} for this item.`;
    const ok = await sendPayload({
      content,
      offerAmount: numericOffer,
      isCounterOffer: isCounterMode,
      messageCategory: isCounterMode ? 'COUNTER' : 'OFFER',
    });
    if (ok) {
      setOfferValue('');
      setShowOfferInput(false);
      setIsCounterMode(false);
      showToast(`${isCounterMode ? 'Counteroffer' : 'Offer'} of ${formatInr(numericOffer)} sent!`);
    }
  };

  const handleRespondOffer = async (messageId: string, status: 'ACCEPTED' | 'DECLINED') => {
    if (!conv || respondingMsgId) return;
    setRespondingMsgId(messageId);
    setError(null);
    setErrorCode(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'respondOffer',
          conversationId: conv.id,
          messageId,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not update offer status.');
        return;
      }
      await loadThread(conv.id, true);
      if (status === 'ACCEPTED') {
        showToast(`Deal locked at ${formatInr(data.agreedPrice || 0)}! Opening Deal Summary.`);
        setActiveTab('SUMMARY');
      } else {
        showToast('Offer declined.');
      }
    } catch {
      setError('Network error while updating offer.');
    } finally {
      setRespondingMsgId(null);
    }
  };

  const handleExtendOffer = async (messageId: string) => {
    if (!conv || extendingMsgId) return;
    setExtendingMsgId(messageId);
    setError(null);
    setErrorCode(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'extendOffer',
          conversationId: conv.id,
          messageId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not extend offer expiry.');
        return;
      }
      await loadThread(conv.id, true);
      showToast('Offer expiry extended by 24 hours.');
    } catch {
      setError('Network error while extending offer.');
    } finally {
      setExtendingMsgId(null);
    }
  };

  const handleUnlock = async () => {
    if (!conv || unlockBusy) return;
    setUnlockBusy(true);
    setError(null);
    setErrorCode(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unlockNegotiation',
          conversationId: conv.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not unlock chat.');
        setErrorCode(data.code || 'INSUFFICIENT_WALLET');
        if (typeof data.walletBalance === 'number') setWallet(data.walletBalance);
        return;
      }
      setWallet(data.walletBalance ?? wallet);
      setUnlocked(true);
      applyNegMeta(data.negotiation);
      showToast(`Unlimited negotiation unlocked for one-time ₹${CHAT_UNLOCK_FEE}!`);
    } catch {
      setError('Network error while unlocking chat.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleTopUp = async (amount = 500) => {
    setTopUpBusy(true);
    setError(null);
    setErrorCode(null);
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

  const openOfferBox = (counter = false, seedAmount?: number) => {
    setIsCounterMode(counter);
    if (seedAmount && seedAmount > 0) {
      setOfferValue(String(Math.round(seedAmount)));
    } else if (!offerValue && originalPrice > 0) {
      setOfferValue(String(Math.round(originalPrice * (counter ? 0.95 : 0.9))));
    }
    setShowOfferInput(true);
    setActiveTab('CHAT');
  };

  const handleBuyNowCod = () => {
    if (!agreedPrice) return;
    const listingId = conv?.listingSummary?.id || conv?.listingId || listing?.id;
    if (onProceedToCheckout) {
      onProceedToCheckout({
        acceptedPrice: agreedPrice,
        fulfillmentMode,
        codOnly: true,
      });
      return;
    }
    if (listingId) {
      onClose();
      router.push(
        `/listings/${listingId}?checkout=cod&mode=${fulfillmentMode}&offerPrice=${Math.round(agreedPrice)}`
      );
    }
  };

  if (!open) return null;

  const deliveryFee = fulfillmentMode === 'PORTER_DELIVERY' ? (deliveryQuote?.fee ?? 0) : 0;
  const finalPayable = agreedPrice ? Math.round(agreedPrice + deliveryFee) : 0;
  const savings = agreedPrice && originalPrice > agreedPrice ? originalPrice - agreedPrice : 0;
  const showWalletTopUpAction = errorCode === 'INSUFFICIENT_WALLET' || errorCode === 'UNLOCK_REQUIRED';

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-sm">
      <div className="w-full sm:max-w-xl h-[92dvh] sm:h-[700px] bg-white dark:bg-[#172033] sm:rounded-3xl rounded-t-3xl border border-[#E3E8F0] dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-[#E3E8F0] dark:border-zinc-800 space-y-3 bg-white dark:bg-[#172033]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {productImage ? (
                <img
                  src={productImage}
                  alt={title}
                  className="w-11 h-11 rounded-xl object-cover border border-[#E3E8F0] dark:border-zinc-700 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[#0755C9]/15 text-[#0645A5] flex items-center justify-center shrink-0">
                  <Tag className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6] border border-[#0755C9]/30">
                    {isSeller ? 'Seller Negotiation' : 'Smart Negotiation'}
                  </span>
                  {isPriceLocked && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      <Lock className="w-2.5 h-2.5" /> Locked {formatInr(agreedPrice!)}
                    </span>
                  )}
                  {unlocked && (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                      Unlocked
                    </span>
                  )}
                </div>
                <h3 className="font-black text-sm text-[#172033] dark:text-white truncate mt-1">{title}</h3>
                <div className="flex items-center gap-2 text-[11px] text-[#526075] dark:text-slate-400 flex-wrap">
                  {originalPrice > 0 && (
                    <span className={isPriceLocked ? 'line-through' : 'font-semibold text-slate-700 dark:text-slate-300'}>
                      Listed {formatInr(originalPrice)}
                    </span>
                  )}
                  {partnerStatus && (
                    <span className="inline-flex items-center gap-1">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          partnerStatus.isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                      <span className="truncate max-w-[140px]">{partnerStatus.name}</span>
                      {partnerStatus.isVerified && <BadgeCheck className="w-3 h-3 text-sky-500 shrink-0" />}
                      <span className="text-slate-400">· {partnerStatus.label}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-[#EEF5FF] dark:hover:bg-zinc-800 cursor-pointer shrink-0"
              aria-label="Close negotiation chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Inner Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#EEF5FF] dark:bg-zinc-900 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('CHAT')}
              className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                activeTab === 'CHAT'
                  ? 'bg-white dark:bg-[#172033] text-[#172033] dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('OFFERS')}
              className={`py-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                activeTab === 'OFFERS'
                  ? 'bg-white dark:bg-[#172033] text-[#172033] dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <History className="w-3 h-3" />
              Offers ({offerHistory.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('SUMMARY')}
              className={`py-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                activeTab === 'SUMMARY'
                  ? 'bg-white dark:bg-[#172033] text-emerald-700 dark:text-emerald-300 shadow-sm'
                  : isPriceLocked
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <CheckCircle2 className="w-3 h-3" />
              Summary
            </button>
          </div>
        </div>

        {/* Body */}
        {activeTab === 'CHAT' && (
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F9FC] dark:bg-[#0b0c10]">
            {loading && (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin mr-2" /> Opening negotiation…
              </div>
            )}

            {isPriceLocked && (
              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2">
                <div className="text-[11px] text-emerald-800 dark:text-emerald-200">
                  <span className="font-black flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" /> Deal price locked at {formatInr(agreedPrice!)}
                  </span>
                  <span className="opacity-85">Choose Self Pickup or PORTEX Cargo Delivery in Summary.</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('SUMMARY')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black shrink-0 cursor-pointer"
                >
                  Deal Summary
                </button>
              </div>
            )}

            {!loading && isOwnListingNoConv && (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-3">
                <Sparkles className="w-7 h-7 text-[#0755C9]" />
                <p className="text-sm font-black text-[#172033] dark:text-white">
                  No active buyer negotiation on this listing
                </p>
                <p className="text-[11px] text-[#526075] dark:text-slate-400 max-w-xs">
                  Sellers cannot start a negotiation on their own product listing. Open your negotiation inbox to view and reply to buyer inquiries.
                </p>
                <Link
                  href="/negotiations"
                  onClick={onClose}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-black shadow-sm transition-colors"
                >
                  Open Negotiations
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}

            {!loading && !isOwnListingNoConv && messages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2">
                <Sparkles className="w-7 h-7 text-[#0755C9]" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Start structured negotiation
                </p>
                <p className="text-[11px] text-[#526075] dark:text-slate-400">
                  {isSeller
                    ? 'Reply with a custom message or counteroffer.'
                    : `Tap a quick option below or submit a numerical offer. First ${CHAT_FREE_MESSAGES} messages per side are free.`}
                </p>
              </div>
            )}

            {messages.map(m => {
              const mine = m.senderId === currentUser?.id;
              const isOffer = Boolean(m.offerAmount);
              const expiryText = isOffer ? formatExpiryLabel(m.offerExpiresAt, m.offerStatus) : '';
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className="max-w-[85%] space-y-1">
                    <div
                      className={`px-3 py-2.5 rounded-2xl text-xs leading-relaxed ${
                        mine
                          ? 'bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white rounded-br-md'
                          : 'bg-white dark:bg-zinc-900 text-slate-800 dark:text-slate-100 border border-[#E3E8F0] dark:border-zinc-700 rounded-bl-md'
                      }`}
                    >
                      {isOffer ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black">
                              {m.messageCategory === 'COUNTER' ? 'Counteroffer ' : 'Offer '}
                              {formatInr(Number(m.offerAmount))}
                            </span>
                            {m.offerStatus && (
                              <span
                                className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full ${
                                  m.offerStatus === 'ACCEPTED'
                                    ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                                    : m.offerStatus === 'DECLINED'
                                    ? 'bg-rose-500/20 text-rose-800 dark:text-rose-300'
                                    : m.offerStatus === 'EXPIRED'
                                    ? 'bg-slate-500/20 text-slate-700 dark:text-slate-300'
                                    : 'bg-black/15 dark:bg-white/15'
                                }`}
                              >
                                {m.offerStatus}
                              </span>
                            )}
                          </div>
                          {m.content && <span className="block text-[11px] opacity-90">{m.content}</span>}
                          <div className="flex items-center justify-between gap-2 text-[10px] opacity-80">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> {expiryText}
                            </span>
                            {isSeller && (m.offerStatus === 'PENDING' || m.offerStatus === 'EXPIRED') && !isPriceLocked && (
                              <button
                                type="button"
                                disabled={extendingMsgId === m.id}
                                onClick={() => void handleExtendOffer(m.id)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/20 dark:bg-white/10 dark:hover:bg-white/20 text-[9px] font-black cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw className="w-2.5 h-2.5" />
                                +24h Extend
                              </button>
                            )}
                          </div>
                          {!mine && m.offerStatus === 'PENDING' && !isPriceLocked && (
                            <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                              <button
                                type="button"
                                disabled={respondingMsgId === m.id}
                                onClick={() => void handleRespondOffer(m.id, 'ACCEPTED')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                disabled={respondingMsgId === m.id}
                                onClick={() => void handleRespondOffer(m.id, 'DECLINED')}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openOfferBox(
                                    true,
                                    isSeller
                                      ? Math.round(Number(m.offerAmount) * 1.05)
                                      : Math.round(Number(m.offerAmount) * 0.95)
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-[#0755C9] text-white dark:text-white text-[10px] font-bold cursor-pointer"
                              >
                                {isSeller ? 'Counter' : 'Counter again'}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        m.content
                      )}
                    </div>
                    <div className={`text-[9px] text-slate-400 flex items-center gap-1 ${mine ? 'justify-end' : ''}`}>
                      {m.isAutoReply && (
                        <span className="px-1.5 py-0.5 rounded bg-[#0755C9]/10 text-[#0645A5] dark:text-[#4C8DF6] font-bold">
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
        )}

        {activeTab === 'OFFERS' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F7F9FC] dark:bg-[#0b0c10]">
            <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Original Listed Price</div>
                <div className="text-base font-black text-[#172033] dark:text-white">{formatInr(originalPrice)}</div>
              </div>
              {isPriceLocked && (
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                    Locked Agreed Price
                  </div>
                  <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
                    {formatInr(agreedPrice!)}
                  </div>
                </div>
              )}
            </div>

            {offerHistory.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-white dark:bg-zinc-900 border border-dashed border-slate-300 dark:border-zinc-700 text-xs text-slate-500">
                No price offers submitted yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {offerHistory.map(o => {
                  const mine = o.senderId === currentUser?.id;
                  const diff = originalPrice ? o.offerAmount - originalPrice : 0;
                  return (
                    <div
                      key={o.id}
                      className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-sm text-[#172033] dark:text-white">
                              {formatInr(o.offerAmount)}
                            </span>
                            {diff !== 0 && (
                              <span
                                className={`text-[10px] font-bold ${
                                  diff < 0 ? 'text-amber-600 dark:text-amber-400' : 'text-sky-600 dark:text-sky-400'
                                }`}
                              >
                                {diff < 0 ? `${formatInr(Math.abs(diff))} below ask` : `+${formatInr(diff)}`}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#526075] dark:text-slate-400 mt-0.5">
                            {o.senderName} · {new Date(o.createdAt).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <span
                          className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                            o.offerStatus === 'ACCEPTED'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : o.offerStatus === 'DECLINED'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : o.offerStatus === 'EXPIRED'
                              ? 'bg-slate-500/20 text-[#526075] dark:text-slate-300'
                              : 'bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6]'
                          }`}
                        >
                          {o.offerStatus}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px] text-[#526075] dark:text-slate-400 flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatExpiryLabel(o.offerExpiresAt, o.offerStatus)}
                          {o.offerExtendedCount > 0 && ` (extended ${o.offerExtendedCount}×)`}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isSeller && (o.offerStatus === 'PENDING' || o.offerStatus === 'EXPIRED') && !isPriceLocked && (
                            <button
                              type="button"
                              disabled={extendingMsgId === o.id}
                              onClick={() => void handleExtendOffer(o.id)}
                              className="px-2 py-1 rounded-lg bg-[#EEF5FF] dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer disabled:opacity-50"
                            >
                              +24h Extend
                            </button>
                          )}
                          {!mine && o.offerStatus === 'PENDING' && !isPriceLocked && (
                            <>
                              <button
                                type="button"
                                disabled={respondingMsgId === o.id}
                                onClick={() => void handleRespondOffer(o.id, 'ACCEPTED')}
                                className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                disabled={respondingMsgId === o.id}
                                onClick={() => void handleRespondOffer(o.id, 'DECLINED')}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Activity History */}
            <div className="space-y-2 pt-2 border-t border-[#E3E8F0] dark:border-zinc-800">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                Activity History ({activityLog.length})
              </div>
              {activityLog.length === 0 ? (
                <p className="text-[11px] text-slate-400">No activity recorded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {activityLog.map(act => (
                    <div
                      key={act.id}
                      className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 text-[11px] flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-700 dark:text-slate-200">{act.detail}</span>
                      <span className="text-[9px] text-slate-400 shrink-0">
                        {new Date(act.createdAt).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'SUMMARY' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F7F9FC] dark:bg-[#0b0c10]">
            {!isPriceLocked ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-3">
                <Lock className="w-8 h-8 text-slate-400" />
                <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                  No accepted offer yet
                </p>
                <p className="text-xs text-[#526075] dark:text-slate-400">
                  Original listed price is <strong>{formatInr(originalPrice)}</strong>. Submit or accept an offer to unlock the locked COD Deal Summary.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('CHAT')}
                  className="px-4 py-2 rounded-xl bg-[#0755C9] text-white text-xs font-black cursor-pointer"
                >
                  Back to Negotiation
                </button>
              </div>
            ) : (
              <>
                <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 flex items-center gap-3">
                  {productImage && (
                    <img
                      src={productImage}
                      alt={title}
                      className="w-16 h-16 rounded-xl object-cover border border-[#E3E8F0] dark:border-zinc-700 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-2.5 h-2.5" /> Deal Summary · Price Locked
                    </span>
                    <h4 className="font-black text-sm text-[#172033] dark:text-white truncate mt-1">{title}</h4>
                    <div className="text-[11px] text-[#526075] dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                      <span>Seller: {conv?.listingSummary?.sellerName || listing?.sellerName || partnerStatus?.name}</span>
                      {partnerStatus?.isVerified && <BadgeCheck className="w-3.5 h-3.5 text-sky-500" />}
                    </div>
                  </div>
                </div>

                {/* Fulfillment Option */}
                <div className="space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                    Choose Fulfillment Option
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setFulfillmentMode('SELF_PICKUP')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        fulfillmentMode === 'SELF_PICKUP'
                          ? 'border-[#0755C9] bg-[#0755C9]/10 ring-1 ring-[#0755C9]'
                          : 'border-[#E3E8F0] dark:border-zinc-800 bg-white dark:bg-zinc-900'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Store className="w-4 h-4 text-[#0645A5]" />
                        <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400">₹0</span>
                      </div>
                      <div className="font-black text-xs text-[#172033] dark:text-white mt-1.5">Self Pickup</div>
                      <div className="text-[10px] text-[#526075] dark:text-slate-400">Collect directly from seller</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFulfillmentMode('PORTER_DELIVERY')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        fulfillmentMode === 'PORTER_DELIVERY'
                          ? 'border-[#0755C9] bg-[#0755C9]/10 ring-1 ring-[#0755C9]'
                          : 'border-[#E3E8F0] dark:border-zinc-800 bg-white dark:bg-zinc-900'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Truck className="w-4 h-4 text-[#0645A5]" />
                        <span className="text-[10px] font-black text-[#0645A5]">
                          {quotingDelivery ? '…' : deliveryQuote ? formatInr(deliveryQuote.fee) : 'Calc'}
                        </span>
                      </div>
                      <div className="font-black text-xs text-[#172033] dark:text-white mt-1.5">
                        PORTEX Cargo Delivery
                      </div>
                      <div className="text-[10px] text-[#526075] dark:text-slate-400">
                        {deliveryQuote
                          ? `${deliveryQuote.vehicleName} · ${deliveryQuote.distanceKm} km`
                          : 'Doorstep fleet dispatch'}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Price Breakdown */}
                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 space-y-2 text-xs">
                  <div className="flex justify-between text-[#526075] dark:text-slate-400">
                    <span>Original Listed Price</span>
                    <span className="line-through">{formatInr(originalPrice)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-[#172033] dark:text-white">
                    <span>Accepted Negotiated Price</span>
                    <span className="text-emerald-600 dark:text-emerald-400">{formatInr(agreedPrice!)}</span>
                  </div>
                  {savings > 0 && (
                    <div className="flex justify-between text-[11px] text-emerald-600 dark:text-emerald-400">
                      <span>Negotiation Savings</span>
                      <span>−{formatInr(savings)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#526075] dark:text-slate-300">
                    <span>
                      Delivery Charges (
                      {fulfillmentMode === 'SELF_PICKUP' ? 'Self Pickup' : deliveryQuote?.vehicleName || 'PORTEX Cargo'})
                    </span>
                    <span>
                      {quotingDelivery && fulfillmentMode === 'PORTER_DELIVERY'
                        ? 'Calculating…'
                        : fulfillmentMode === 'SELF_PICKUP'
                        ? '₹0'
                        : formatInr(deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t border-[#E3E8F0] dark:border-zinc-800">
                    <span className="font-black text-sm text-[#172033] dark:text-white">Final Payable Amount</span>
                    <span className="font-black text-base text-[#0645A5] dark:text-[#4C8DF6]">
                      {formatInr(finalPayable)}
                    </span>
                  </div>
                  <div className="pt-1 flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    <Banknote className="w-3.5 h-3.5" />
                    Payment Method: Cash on Delivery (COD Only)
                  </div>
                </div>

                {!isSeller && (
                  <button
                    type="button"
                    disabled={fulfillmentMode === 'PORTER_DELIVERY' && quotingDelivery}
                    onClick={handleBuyNowCod}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] hover:from-[#0645A5] hover:to-[#053887] text-white text-xs font-black shadow-lg shadow-[#0755C9]/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    Buy Now (COD — {formatInr(finalPayable)})
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* Composer / Footer */}
        <div className="p-3 border-t border-[#E3E8F0] dark:border-zinc-800 space-y-2 bg-white dark:bg-[#172033]">
          {error && (
            <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-600 dark:text-rose-300 flex items-center gap-2">
              <span className="flex-1">{error}</span>
              {showWalletTopUpAction && (
                <button
                  type="button"
                  disabled={topUpBusy}
                  onClick={() => void handleTopUp(500)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-black cursor-pointer disabled:opacity-60 shrink-0"
                >
                  {topUpBusy ? 'Adding…' : 'Add ₹500'}
                </button>
              )}
            </div>
          )}

          {/* Free allowance / Unlock bar */}
          <div className="flex items-center justify-between text-[10px] font-bold">
            <span
              className={
                unlocked
                  ? 'text-sky-600 dark:text-sky-400'
                  : paywallActive
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }
            >
              {unlocked
                ? 'Unlimited chat unlocked (one-time fee paid)'
                : paywallActive
                ? `Free limit reached · One-time ₹${CHAT_UNLOCK_FEE} unlock`
                : `${freeLeft} of ${CHAT_FREE_MESSAGES} free messages left`}
            </span>
            <span className="flex items-center gap-1 text-[#526075] dark:text-slate-400">
              <Wallet className="w-3 h-3" /> {formatInr(wallet)}
              <Link href="/wallet" className="text-[#0645A5] dark:text-[#4C8DF6] hover:underline ml-1">
                Wallet
              </Link>
            </span>
          </div>

          {paywallActive && (
            <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex items-center justify-between gap-2">
              <div className="text-[11px] text-amber-800 dark:text-amber-200 leading-snug">
                <span className="font-black block">Continue this negotiation</span>
                One-time ₹{CHAT_UNLOCK_FEE} fee unlocks unlimited messages in this thread.
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {wallet < CHAT_UNLOCK_FEE && (
                  <button
                    type="button"
                    disabled={topUpBusy}
                    onClick={() => void handleTopUp(500)}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-500 text-black text-[10px] font-black cursor-pointer disabled:opacity-60"
                  >
                    {topUpBusy ? '…' : '+₹500'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={unlockBusy}
                  onClick={() => void handleUnlock()}
                  className="px-3 py-1.5 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white text-[10px] font-black cursor-pointer disabled:opacity-60"
                >
                  {unlockBusy ? 'Unlocking…' : `Unlock ₹${CHAT_UNLOCK_FEE}`}
                </button>
              </div>
            </div>
          )}

          {/* Numerical Offer Form */}
          {showOfferInput && !isPriceLocked && (
            <form
              onSubmit={handleSendOffer}
              className="p-2.5 rounded-2xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#0755C9]/35 space-y-2"
            >
              <div className="flex items-center justify-between text-[10px] font-bold text-[#526075] dark:text-slate-300">
                <span className="flex items-center gap-1">
                  <Tag className="w-3 h-3 text-[#0755C9]" />
                  {isCounterMode ? 'Submit Numerical Counteroffer' : 'Submit Numerical Price Offer'}
                  {originalPrice > 0 && ` (Ask ${formatInr(originalPrice)})`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowOfferInput(false)}
                  className="text-slate-400 hover:text-[#526075] dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">₹</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={offerValue}
                    onChange={e => setOfferValue(e.target.value)}
                    placeholder="Enter numerical offer"
                    className="w-full pl-7 pr-3 py-2 rounded-xl bg-white dark:bg-[#172033] border border-[#E3E8F0] dark:border-zinc-700 text-xs font-bold text-[#172033] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={composerDisabled || !Number(offerValue)}
                  className="px-4 py-2 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-black shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {isCounterMode ? 'Send Counter' : 'Submit Offer'}
                </button>
              </div>
            </form>
          )}

          {/* Buyer: Predefined contextual options ONLY (+ numerical offer trigger) */}
          {!isSeller && activeTab === 'CHAT' && (
            <div className="space-y-2">
              {buyerStage === 'COUNTEROFFER' && latestPartnerPendingOffer ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={respondingMsgId === latestPartnerPendingOffer.id}
                    onClick={() => void handleRespondOffer(latestPartnerPendingOffer.id, 'ACCEPTED')}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                  >
                    Accept {formatInr(latestPartnerPendingOffer.offerAmount)}
                  </button>
                  <button
                    type="button"
                    disabled={respondingMsgId === latestPartnerPendingOffer.id}
                    onClick={() => void handleRespondOffer(latestPartnerPendingOffer.id, 'DECLINED')}
                    className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={paywallActive}
                    onClick={() => openOfferBox(true, Math.round(latestPartnerPendingOffer.offerAmount * 0.95))}
                    className="px-3 py-1.5 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                  >
                    Counter again
                  </button>
                </div>
              ) : buyerStage === 'PURCHASE' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      setFulfillmentMode('SELF_PICKUP');
                      setActiveTab('SUMMARY');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#EEF5FF] dark:bg-zinc-800 hover:border-[#0755C9] border border-[#E3E8F0] dark:border-zinc-700 text-slate-800 dark:text-slate-100 text-[11px] font-bold cursor-pointer"
                  >
                    Self pickup
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      setFulfillmentMode('PORTER_DELIVERY');
                      setActiveTab('SUMMARY');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white text-[11px] font-black cursor-pointer"
                  >
                    PORTEX delivery
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(buyerStage === 'INITIAL'
                      ? INITIAL_OPTIONS
                      : buyerStage === 'ENQUIRY'
                      ? VERIFICATION_QUESTIONS
                      : PRICE_OPTIONS
                    ).map(opt => {
                      const alreadySent = recentlySentNormalized.has(opt.label.toLowerCase().replace(/\s+/g, ' '));
                      return (
                        <button
                          key={opt.questionKey}
                          type="button"
                          disabled={composerDisabled || alreadySent}
                          onClick={() => void handleBuyerOption(opt, 'QUESTION')}
                          className="px-2.5 py-1.5 rounded-xl bg-[#EEF5FF] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700 hover:border-[#0755C9] text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-45"
                        >
                          {opt.label}
                          {alreadySent ? ' ✓' : ''}
                        </button>
                      );
                    })}

                    {!isPriceLocked && (
                      <button
                        type="button"
                        disabled={composerDisabled}
                        onClick={() => openOfferBox(false)}
                        className="px-3 py-1.5 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white text-[11px] font-black flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Tag className="w-3 h-3" /> Make an offer
                      </button>
                    )}

                    {buyerStage !== 'ENQUIRY' && (
                      <button
                        type="button"
                        onClick={() => setShowVerifyStrip(prev => !prev)}
                        className="px-2.5 py-1.5 rounded-xl border border-[#E3E8F0] dark:border-zinc-700 text-[11px] font-bold text-[#526075] dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <HelpCircle className="w-3 h-3" /> Verify Item
                      </button>
                    )}
                  </div>

                  {showVerifyStrip && buyerStage !== 'ENQUIRY' && (
                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100 dark:border-zinc-800">
                      {VERIFICATION_QUESTIONS.map(q => {
                        const alreadySent = recentlySentNormalized.has(q.label.toLowerCase().replace(/\s+/g, ' '));
                        return (
                          <button
                            key={q.questionKey}
                            type="button"
                            disabled={composerDisabled || alreadySent}
                            onClick={() => void handleBuyerOption(q, 'QUESTION')}
                            className="px-2 py-1 rounded-lg bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700 hover:border-[#0755C9] text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-45"
                          >
                            {q.label}
                            {alreadySent ? ' ✓' : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
              <div className="flex items-center gap-1 text-[9px] text-slate-400">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                Guided buyer chat: use quick options or numerical offers. One-time ₹{CHAT_UNLOCK_FEE} unlock after {CHAT_FREE_MESSAGES} free messages.
              </div>
            </div>
          )}

          {/* Seller: Full custom message input + counteroffer toggle */}
          {isSeller && activeTab === 'CHAT' && (
            <>
              <form onSubmit={handleSellerSend} className="flex items-center gap-2">
                {!isPriceLocked && (
                  <button
                    type="button"
                    disabled={composerDisabled}
                    onClick={() => openOfferBox(true)}
                    className={`p-2.5 rounded-xl border text-xs font-bold shrink-0 cursor-pointer transition-colors disabled:opacity-50 ${
                      showOfferInput
                        ? 'bg-[#0755C9]/15 border-[#0755C9]/50 text-[#0645A5] dark:text-[#4C8DF6]'
                        : 'bg-[#EEF5FF] dark:bg-zinc-900 border-[#E3E8F0] dark:border-zinc-700 text-[#526075] dark:text-slate-300 hover:border-[#0755C9]/50'
                    }`}
                    title="Send counteroffer"
                    aria-label="Send counteroffer"
                  >
                    <Tag className="w-4 h-4" />
                  </button>
                )}
                <input
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  disabled={composerDisabled}
                  placeholder={
                    !hasActiveConversation
                      ? 'No active buyer negotiation yet…'
                      : paywallActive
                      ? `Unlock chat (one-time ₹${CHAT_UNLOCK_FEE}) to reply…`
                      : 'Reply with a custom message to the buyer…'
                  }
                  className="flex-1 px-3 py-2.5 rounded-xl bg-[#EEF5FF] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700 text-xs text-[#172033] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0755C9] disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={composerDisabled || !input.trim()}
                  className="p-2.5 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white disabled:opacity-50 cursor-pointer"
                  aria-label="Send seller message"
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </form>
              <div className="flex items-center gap-1 text-[9px] text-slate-400">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                Sellers can send custom replies, counteroffers, and extend offer expiry (+24h).
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
