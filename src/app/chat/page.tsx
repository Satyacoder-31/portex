'use client';

import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Send,
  Image as ImageIcon,
  Truck,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Tag,
  Phone,
  ArrowRight,
  ArrowLeft,
  Navigation,
  Sparkles,
  ExternalLink,
  Plus,
  Loader2,
  Trash2,
  CheckSquare,
  Square,
  RotateCcw,
  AlertTriangle,
  X,
  Check,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { getTabSessionToken } from '@/lib/client/tabSession';
import RequestDeliveryModal from '@/components/marketplace/RequestDeliveryModal';
import MakeOfferModal from '@/components/marketplace/MakeOfferModal';
import { compressImageFile } from '@/lib/utils/imageUpload';

function formatShortTime(iso?: string): string {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function mapServerConversation(c: any, meId: string) {
  const isParticipant1 = c.participant1Id === meId;
  const contactId = isParticipant1 ? c.participant2Id : c.participant1Id;
  const contactName = isParticipant1 ? c.participant2Name : c.participant1Name;
  const contactAvatar =
    (isParticipant1 ? c.participant2Avatar : c.participant1Avatar) ||
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80';
  const contactRole = isParticipant1 ? c.participant2Role : c.participant1Role;
  const unreadCount = Number((c.unreadBy && c.unreadBy[meId]) || 0);
  return {
    id: c.id,
    contactId,
    contactName: contactName || 'PORTEX User',
    contactAvatar,
    contactRole: contactRole || (c.deliveryId ? 'Driver' : 'Marketplace'),
    listingId: c.listingId,
    listingTitle: c.listingTitle,
    listingPrice: c.listingPrice,
    listingImage: c.listingImage || c.listingSummary?.image,
    deliveryId: c.deliveryId,
    lastMessage: c.lastMessage || '',
    lastTimestamp: formatShortTime(c.updatedAt),
    updatedAt: c.updatedAt || '',
    unreadCount,
    isOnline: Boolean(c.partnerStatus?.isOnline),
    maskedPartnerPhone: c.maskedPartnerPhone,
    isAdInactive: c.listingSummary?.status === 'EXPIRED',
    chatExpiresInDays: undefined,
    agreedPrice: c.agreedPrice,
  };
}

function mapServerMessage(m: any) {
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    senderName: m.senderName,
    content: m.content,
    imageUrl: m.imageUrl,
    offerAmount: m.offerAmount,
    offerStatus: m.offerStatus,
    isOffer: typeof m.offerAmount === 'number' && m.offerAmount > 0,
    isAutoReply: Boolean(m.isAutoReply),
    isRead: Boolean(m.isRead),
    timestamp: formatShortTime(m.createdAt),
    createdAt: m.createdAt,
  };
}

function ChatContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const convParam = searchParams.get('conv');
  const listingParam = searchParams.get('listingId');
  const deliveryParam = searchParams.get('deliveryId');

  const {
    conversations: storeConversations,
    messages: storeMessages,
    sendMessage: storeSendMessage,
    respondToOffer: storeRespondToOffer,
    getOrCreateConversation,
    currentUser,
    isLoggedIn,
    listings,
    deliveries,
    showToast,
    deleteConversations,
    renewListing,
  } = usePortex();

  const [serverConvs, setServerConvs] = useState<any[] | null>(null);
  const [serverMsgs, setServerMsgs] = useState<Record<string, any[]>>({});
  const [serverLoaded, setServerLoaded] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string>(convParam || '');
  const [showMobileThread, setShowMobileThread] = useState<boolean>(Boolean(convParam));
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [selectedOfferPrice, setSelectedOfferPrice] = useState<number | undefined>(undefined);
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [selectedConvIds, setSelectedConvIds] = useState<string[]>([]);
  const isSelectionMode = selectedConvIds.length > 0;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pendingScrollTargetRef = useRef<{ convId: string; firstUnreadId?: string } | null>(null);
  const markedReadInFlightRef = useRef<Set<string>>(new Set());

  const isServerBacked = isLoggedIn && serverConvs !== null;
  const conversations = isServerBacked ? serverConvs! : storeConversations;
  const messages = isServerBacked ? serverMsgs : storeMessages;

  const markConversationRead = useCallback(
    async (convId: string) => {
      if (!convId || !isLoggedIn || markedReadInFlightRef.current.has(convId)) return;
      markedReadInFlightRef.current.add(convId);
      setServerConvs(prev =>
        prev ? prev.map(c => (c.id === convId ? { ...c, unreadCount: 0 } : c)) : prev
      );
      setServerMsgs(prev => ({
        ...prev,
        [convId]: (prev[convId] || []).map(m =>
          m.senderId !== currentUser.id ? { ...m, isRead: true } : m
        ),
      }));
      try {
        await fetch('/api/chat', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversationId: convId, action: 'markRead' }),
        });
        window.dispatchEvent(new CustomEvent('portex:chat-read', { detail: { conversationId: convId } }));
      } catch {
        // retry on next sync
      } finally {
        markedReadInFlightRef.current.delete(convId);
      }
    },
    [isLoggedIn, currentUser.id]
  );

  const loadServerChats = useCallback(async () => {
    if (!isLoggedIn) {
      setServerConvs(null);
      setServerMsgs({});
      setServerLoaded(true);
      return;
    }
    try {
      const res = await fetch('/api/chat', { cache: 'no-store' });
      if (res.status === 401) {
        setServerConvs(null);
        setServerLoaded(true);
        return;
      }
      if (!res.ok) {
        setServerLoaded(true);
        return;
      }
      const data = await res.json();
      if (data?.success && Array.isArray(data.conversations)) {
        const mappedConvs = data.conversations.map((c: any) =>
          mapServerConversation(c, currentUser.id)
        );
        const mappedMsgs: Record<string, any[]> = {};
        for (const [cid, list] of Object.entries(data.messages || {})) {
          mappedMsgs[cid] = Array.isArray(list) ? list.map(mapServerMessage) : [];
        }
        setServerConvs(mappedConvs);
        setServerMsgs(mappedMsgs);
      }
    } catch {
      // keep existing state
    } finally {
      setServerLoaded(true);
    }
  }, [isLoggedIn, currentUser.id]);

  // Initial load + live SSE stream + lightweight polling for incoming messages
  useEffect(() => {
    loadServerChats();
    if (!isLoggedIn) return;

    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadServerChats();
    }, 4000);

    let sse: EventSource | null = null;
    try {
      const token = getTabSessionToken();
      const url = token
        ? `/api/realtime/stream?token=${encodeURIComponent(token)}`
        : '/api/realtime/stream';
      sse = new EventSource(url);
      sse.addEventListener('chat:message', () => {
        void loadServerChats();
      });
    } catch {
      // polling remains active
    }

    return () => {
      clearInterval(pollTimer);
      sse?.close();
    };
  }, [isLoggedIn, loadServerChats]);

  const toggleSelectConversation = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setSelectedConvIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedConvIds.length === conversations.length) {
      setSelectedConvIds([]);
    } else {
      setSelectedConvIds(conversations.map(c => c.id));
    }
  };

  const handleDeleteSelected = () => {
    if (selectedConvIds.length === 0) return;
    const count = selectedConvIds.length;
    deleteConversations(selectedConvIds);
    showToast(`${count} conversation${count > 1 ? 's' : ''} deleted successfully`);
    setSelectedConvIds([]);
  };

  // Handle URL query parameters to route deterministically to the EXACT conversation
  useEffect(() => {
    if (isLoggedIn && !serverLoaded) return;

    if (convParam) {
      const found = conversations.find(c => c.id === convParam);
      if (found) {
        const threadMsgs = messages[found.id] || [];
        const firstUnread = threadMsgs.find(m => m.senderId !== currentUser.id && !m.isRead);
        pendingScrollTargetRef.current = { convId: found.id, firstUnreadId: firstUnread?.id };
        setActiveConvId(found.id);
        setShowMobileThread(true);
        if (isServerBacked && (found.unreadCount > 0 || Boolean(firstUnread))) {
          void markConversationRead(found.id);
        }
        return;
      }
      // Keep waiting without overwriting activeConvId with conversations[0] while a fresh thread may still be syncing
      setActiveConvId(convParam);
      return;
    }

    if (listingParam) {
      const existingByListing = conversations.find(c => c.listingId === listingParam);
      if (existingByListing) {
        setActiveConvId(existingByListing.id);
        setShowMobileThread(true);
        return;
      }
      const targetListing = listings.find(l => l.id === listingParam);
      if (targetListing && !isServerBacked) {
        const conv = getOrCreateConversation({
          listingId: targetListing.id,
          contactId: targetListing.sellerId,
          contactName: `${targetListing.sellerName} (Seller)`,
          contactAvatar: targetListing.sellerAvatar,
          contactRole: 'Verified Seller',
          listingTitle: targetListing.title,
          listingPrice: targetListing.price,
          listingImage: targetListing.images[0],
        });
        setActiveConvId(conv.id);
        setShowMobileThread(true);
        return;
      }
    }

    if (deliveryParam) {
      const existingByDel = conversations.find(c => c.deliveryId === deliveryParam);
      if (existingByDel) {
        setActiveConvId(existingByDel.id);
        setShowMobileThread(true);
        return;
      }
      const targetDelivery = deliveries.find(
        d => d.id === deliveryParam || d.trackingNumber === deliveryParam
      );
      if (targetDelivery && !isServerBacked) {
        const conv = getOrCreateConversation({
          deliveryId: targetDelivery.id,
          contactId: targetDelivery.driverId || 'drv-301',
          contactName: `${targetDelivery.driverName || 'Mohd. Imran Khan'} (Driver)`,
          contactAvatar:
            targetDelivery.driverAvatar ||
            'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=150&q=80',
          contactRole: 'Portex Fleet Partner',
          initialMessage: `Trip #${targetDelivery.trackingNumber}: ${targetDelivery.packageType}`,
        });
        setActiveConvId(conv.id);
        setShowMobileThread(true);
        return;
      }
    }

    if (!activeConvId && conversations.length > 0) {
      setActiveConvId(conversations[0].id);
    }
  }, [
    convParam,
    listingParam,
    deliveryParam,
    serverLoaded,
    isLoggedIn,
    isServerBacked,
    conversations.length,
    listings,
    deliveries,
    currentUser.id,
  ]);

  // If the currently open conversation receives new unread messages while focused, mark them read automatically
  useEffect(() => {
    if (!isServerBacked || !activeConvId) return;
    const activeSummary = serverConvs?.find(c => c.id === activeConvId);
    const activeThreadMsgs = serverMsgs[activeConvId] || [];
    const hasUnreadFromOther = activeThreadMsgs.some(
      m => m.senderId !== currentUser.id && !m.isRead
    );
    if ((activeSummary?.unreadCount || 0) > 0 || hasUnreadFromOther) {
      void markConversationRead(activeConvId);
    }
  }, [isServerBacked, activeConvId, serverMsgs, serverConvs, currentUser.id, markConversationRead]);

  // Scroll to the first unread message when opening a thread, otherwise scroll to latest message inside container
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    const pending = pendingScrollTargetRef.current;
    if (pending && pending.convId === activeConvId && pending.firstUnreadId) {
      const targetEl = messageRefs.current[pending.firstUnreadId];
      if (targetEl) {
        container.scrollTop = Math.max(0, targetEl.offsetTop - container.offsetTop - 24);
        pendingScrollTargetRef.current = null;
        return;
      }
    }

    container.scrollTop = container.scrollHeight;
    if (pending && pending.convId === activeConvId) {
      pendingScrollTargetRef.current = null;
    }
  }, [messages, activeConvId]);

  const activeConv =
    conversations.find(c => c.id === activeConvId) ||
    (convParam ? null : conversations[0]) || {
      id: activeConvId || 'empty',
      contactId: '',
      contactName: convParam && !serverLoaded ? 'Loading conversation...' : 'Select a conversation',
      contactAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
      contactRole: 'Verified Seller',
      lastMessage: 'Choose a thread from the list to view messages.',
      lastTimestamp: '',
      unreadCount: 0,
      isOnline: false,
    };

  const activeMessages = messages[activeConv.id] || [];
  const associatedListing = listings.find(l => l.id === activeConv?.listingId) || null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text || sending || activeConv.id === 'empty') return;

    if (isServerBacked) {
      setSending(true);
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sendMessage',
            conversationId: activeConv.id,
            content: text,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          showToast(data.error || 'Could not send message.');
          return;
        }
        setInputText('');
        await loadServerChats();
      } catch {
        showToast('Network error sending message.');
      } finally {
        setSending(false);
      }
      return;
    }

    storeSendMessage(activeConv.id, text);
    setInputText('');

    setTimeout(() => {
      if (messagesContainerRef.current) {
        messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
      }
    }, 30);
  };

  const handleQuickSend = async (text: string) => {
    if (isServerBacked) {
      if (sending || activeConv.id === 'empty') return;
      setSending(true);
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sendMessage',
            conversationId: activeConv.id,
            content: text,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          showToast(data.error || 'Could not send message.');
          return;
        }
        await loadServerChats();
      } finally {
        setSending(false);
      }
      return;
    }
    storeSendMessage(activeConv.id, text);
    setTimeout(() => {
      if (messagesContainerRef.current) {
        messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
      }
    }, 30);
  };

  const handleOfferDecision = async (conversationId: string, messageId: string, status: 'ACCEPTED' | 'DECLINED') => {
    if (isServerBacked) {
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'respondOffer', conversationId, messageId, status }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          showToast(data.error || 'Could not update offer.');
          return;
        }
        showToast(status === 'ACCEPTED' ? 'Offer accepted & price locked!' : 'Offer declined.');
        await loadServerChats();
      } catch {
        showToast('Network error updating offer.');
      }
      return;
    }
    storeRespondToOffer(conversationId, messageId, status);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingPhoto(true);
    try {
      const file = files[0];
      const compressedDataUrl = await compressImageFile(file, 900, 900, 0.82);
      if (isServerBacked && activeConv.id !== 'empty') {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sendMessage',
            conversationId: activeConv.id,
            content: '📷 Photo attachment',
            imageUrl: compressedDataUrl,
          }),
        });
        if (res.ok) {
          await loadServerChats();
          showToast('Photo uploaded and sent!');
        } else {
          const d = await res.json().catch(() => ({}));
          showToast(d.error || 'Could not send photo.');
        }
      } else {
        storeSendMessage(activeConv.id, '📷 Photo attachment', undefined, compressedDataUrl);
        showToast('Photo uploaded and sent!');
      }
    } catch {
      showToast('Could not attach image. Please try again.');
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const selectConversation = (id: string) => {
    const threadMsgs = messages[id] || [];
    const firstUnread = threadMsgs.find(m => m.senderId !== currentUser.id && !m.isRead);
    pendingScrollTargetRef.current = { convId: id, firstUnreadId: firstUnread?.id };
    setActiveConvId(id);
    setShowMobileThread(true);
    if (isServerBacked) {
      void markConversationRead(id);
      router.replace(`/chat?conv=${encodeURIComponent(id)}`, { scroll: false });
    }
  };

  const openDeliveryWithOffer = (offerAmount?: number) => {
    setSelectedOfferPrice(offerAmount);
    setShowDeliveryModal(true);
  };

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-4 lg:px-8 py-2 sm:py-3 h-[calc(100dvh-75px)] md:h-[calc(100vh-85px)] flex flex-col">
      {/* Hidden file input for chat photo attachments */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/png,image/jpeg,image/webp,image/jpg"
        onChange={handlePhotoSelect}
        className="hidden"
      />

      <div className="bg-white dark:bg-zinc-900 rounded-2xl sm:rounded-3xl border border-[#E3E8F0] dark:border-zinc-800 shadow-xl overflow-hidden flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
        {/* Left Thread List (Hidden on mobile when thread is active) */}
        <aside
          className={`md:col-span-4 border-r border-[#E3E8F0] dark:border-zinc-800 flex flex-col h-full min-h-0 bg-slate-50/50 dark:bg-zinc-900/50 ${
            showMobileThread ? 'hidden md:flex' : 'flex col-span-12'
          }`}
        >
          {/* Top Header: Standard OR Multi-Select Action Bar (Exact OLX Match - Screenshot 2) */}
          {isSelectionMode ? (
            <div className="p-3 bg-[#0755C9] text-white flex items-center justify-between shadow-md transition-all">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="p-1 hover:bg-blue-700 rounded transition-colors text-white cursor-pointer"
                  title={selectedConvIds.length === conversations.length ? 'Deselect all' : 'Select all'}
                >
                  {selectedConvIds.length === conversations.length ? (
                    <CheckSquare className="w-5 h-5 text-white" />
                  ) : (
                    <div className="w-5 h-5 border-2 border-white rounded flex items-center justify-center">
                      <span className="w-2.5 h-0.5 bg-white" />
                    </div>
                  )}
                </button>
                <div>
                  <h3 className="font-extrabold text-sm sm:text-base leading-none">
                    {selectedConvIds.length} Chats selected
                  </h3>
                  <span className="text-[11px] text-blue-100 font-medium">
                    {selectedConvIds.length} चैट्स चयनित
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="p-2 hover:bg-blue-700 rounded-lg transition-colors text-white cursor-pointer"
                  title="Delete Selected Chats (हटाएं)"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedConvIds([])}
                  className="p-2 hover:bg-blue-700 rounded-lg transition-colors text-white cursor-pointer"
                  title="Cancel selection"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3.5 sm:p-4 border-b border-[#E3E8F0] dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="font-extrabold text-base text-[#172033] dark:text-white">
                  Messages &amp; Deals
                </h2>
                <p className="text-xs text-slate-500">Live chat with sellers, buyers &amp; Porter drivers</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedConvIds(conversations.map(c => c.id))}
                  className="p-1.5 text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Select multiple chats to delete"
                >
                  <CheckSquare className="w-4 h-4" />
                  <span className="hidden sm:inline">Select</span>
                </button>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-bold">
                  {conversations.length} Active
                </span>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {conversations.map(c => {
              const isSelected = c.id === activeConv.id;
              const isChecked = selectedConvIds.includes(c.id);
              const isDriver = c.deliveryId || c.contactRole?.toLowerCase().includes('driver');

              return (
                <div
                  key={c.id}
                  onClick={() => {
                    if (isSelectionMode) {
                      setSelectedConvIds(prev =>
                        prev.includes(c.id) ? prev.filter(i => i !== c.id) : [...prev, c.id]
                      );
                    } else {
                      selectConversation(c.id);
                    }
                  }}
                  className={`p-3 sm:p-3.5 cursor-pointer transition-colors flex items-start gap-2.5 sm:gap-3 ${
                    isSelected && !isSelectionMode
                      ? 'bg-blue-50/90 dark:bg-blue-950/40 border-l-4 border-[#0755C9]'
                      : isChecked
                      ? 'bg-blue-50/50 dark:bg-blue-950/20'
                      : 'hover:bg-[#EEF5FF] dark:hover:bg-slate-800/50'
                  }`}
                >
                  {/* Selection Checkbox (Visible in Selection Mode or on Hover, OLX Screenshot 2) */}
                  <button
                    type="button"
                    onClick={(e) => toggleSelectConversation(e, c.id)}
                    className="mt-1 p-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex-shrink-0 cursor-pointer"
                    title={isChecked ? 'Deselect chat' : 'Select chat'}
                  >
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4 sm:w-5 sm:h-5 text-slate-300 dark:text-slate-600 hover:text-slate-500" />
                    )}
                  </button>

                  <div className="relative flex-shrink-0">
                    <img
                      src={c.contactAvatar}
                      alt={c.contactName}
                      className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover border border-[#E3E8F0] dark:border-slate-700"
                    />
                    {c.isOnline && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 border-2 border-white dark:border-slate-900 rounded-full" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between mb-0.5 gap-1">
                      <h4 className="font-bold text-xs sm:text-sm text-[#172033] dark:text-white truncate">
                        {c.contactName}
                      </h4>
                      <div className="flex items-center gap-1 flex-shrink-0 ml-1">
                        {c.unreadCount > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0755C9] text-white text-[10px] font-black flex items-center justify-center">
                            {c.unreadCount > 9 ? '9+' : c.unreadCount}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">{c.lastTimestamp}</span>
                      </div>
                    </div>

                    <div className="text-[10px] text-[#526075] dark:text-slate-400 flex items-center gap-1 mb-0.5 font-medium">
                      {isDriver ? (
                        <span className="text-[#0645A5] dark:text-[#4C8DF6] flex items-center gap-1">
                          <Truck className="w-3 h-3" /> Pilot Driver
                        </span>
                      ) : (
                        <span className="text-blue-600 dark:text-blue-400 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" /> {c.contactRole || 'Marketplace'}
                        </span>
                      )}
                    </div>

                    {c.listingTitle && (
                      <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {c.listingTitle}
                      </div>
                    )}

                    <p className="text-xs text-[#526075] dark:text-slate-400 truncate leading-snug">
                      {c.lastMessage}
                    </p>

                    {c.deliveryId && (
                      <span className="inline-block mt-0.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold truncate max-w-full">
                        🚚 Trip #{c.deliveryId}
                      </span>
                    )}

                    {/* OLX-Style Inactive Advertisement Warning (Exact Screenshot 2 Match) */}
                    {c.isAdInactive && (
                      <div className="mt-1 pt-1 border-t border-rose-100 dark:border-rose-950/40 space-y-0.5">
                        <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 leading-tight flex items-center gap-1">
                          <span>⚠️ Ad Inactive &bull; Chat will be removed in {c.chatExpiresInDays ?? 8} days</span>
                        </div>
                        <div className="text-[10px] text-rose-500/80 dark:text-rose-400/80 font-medium">
                          विज्ञापन निष्क्रिय। चैट को {c.chatExpiresInDays ?? 8} दिन में हटा दिया जाएगा
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Active Message Thread */}
        <main
          className={`md:col-span-8 flex flex-col h-full min-h-0 bg-white dark:bg-zinc-950 ${
            showMobileThread ? 'flex col-span-12' : 'hidden md:flex'
          }`}
        >
          {/* Thread Header with Back button on Mobile */}
          <div className="p-3 sm:p-4 border-b border-[#E3E8F0] dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50 gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {/* Mobile Back Button */}
              <button
                onClick={() => setShowMobileThread(false)}
                className="md:hidden p-1.5 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-[#526075] dark:text-slate-300"
                aria-label="Back to messages list"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="relative flex-shrink-0">
                <img
                  src={activeConv.contactAvatar}
                  alt={activeConv.contactName}
                  className="w-10 h-10 rounded-xl object-cover border border-[#E3E8F0] dark:border-slate-700"
                />
                {activeConv.isOnline && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 border-2 border-white dark:border-slate-900 rounded-full" />
                )}
              </div>

              <div className="min-w-0">
                <h3 className="font-bold text-xs sm:text-sm text-[#172033] dark:text-white flex items-center gap-1.5 truncate">
                  <span className="truncate">{activeConv.contactName}</span>
                </h3>
                <p className="text-[10px] sm:text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 truncate font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 flex-shrink-0" />
                  {activeConv.deliveryId ? 'Driver Dispatched • Live GPS Telemetry' : 'Verified • 100% Escrow Protection'}
                </p>
              </div>
            </div>

            {/* Header Right Actions */}
            <div className="flex items-center gap-2 flex-shrink-0">
              {/* Masked Call Action */}
              <button
                type="button"
                onClick={() =>
                  showToast(
                    `Masked Privacy Call: Connected via PORTEX relay (${(activeConv as any).maskedPartnerPhone || '+91 ******4999'}). Private numbers remain protected.`
                  )
                }
                className="p-2 sm:px-3 sm:py-1.5 bg-[#EEF5FF] dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1 border border-[#E3E8F0] dark:border-slate-700 transition-colors cursor-pointer"
                title="Masked Privacy Call"
              >
                <Phone className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden sm:inline">Masked Call</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const res = await fetch('/api/chat', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ conversationId: activeConv.id, action: 'block' }),
                  });
                  if (res.ok) showToast('User blocked from sending messages in this thread.');
                }}
                className="p-2 bg-[#EEF5FF] dark:bg-slate-800 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 rounded-xl text-xs border border-[#E3E8F0] dark:border-slate-700 cursor-pointer"
                title="Block User"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={async () => {
                  const res = await fetch('/api/chat', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      conversationId: activeConv.id,
                      action: 'report',
                      reason: 'Reported via in-app chat moderation control',
                    }),
                  });
                  if (res.ok) showToast('Conversation reported to Trust & Safety Compliance Desk.');
                }}
                className="p-2 bg-[#EEF5FF] dark:bg-slate-800 hover:bg-[#0755C9]/20 text-zinc-400 hover:text-sky-400 rounded-xl text-xs border border-[#E3E8F0] dark:border-slate-700 cursor-pointer"
                title="Report Abuse"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
              </button>

              {/* Action Button: Dispatch Porter OR Live Tracking */}
              {activeConv.listingTitle ? (
                <button
                  onClick={() => openDeliveryWithOffer(undefined)}
                  className="px-3 py-1.5 sm:px-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-500/20 flex items-center gap-1.5 transition-all"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Book CargoMove</span>
                  <span className="sm:hidden">Deliver</span>
                </button>
              ) : activeConv.deliveryId ? (
                <Link
                  href={`/tracking/${activeConv.deliveryId}`}
                  className="px-3 py-1.5 sm:px-3.5 bg-[#0755C9] hover:bg-[#0645A5] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-[#0755C9]/20"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Live Tracking</span>
                  <span className="sm:hidden">Track</span>
                </Link>
              ) : null}
            </div>
          </div>

          {/* Listing / Item Ribbon in Active Chat */}
          {activeConv.listingTitle && (
            <div className="px-4 py-2 bg-slate-100/90 dark:bg-slate-900 border-b border-[#E3E8F0] dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 truncate">
                {activeConv.listingImage && (
                  <img
                    src={activeConv.listingImage}
                    alt={activeConv.listingTitle}
                    className="w-8 h-8 rounded-lg object-cover flex-shrink-0 border border-[#E3E8F0] dark:border-slate-700"
                  />
                )}
                <div className="truncate">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">
                    {activeConv.listingTitle}
                  </span>
                  {activeConv.listingPrice && (
                    <span className="font-black text-blue-600 dark:text-blue-400">
                      Asking: ₹{activeConv.listingPrice.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {associatedListing && (
                  <button
                    type="button"
                    onClick={() => setShowOfferModal(true)}
                    className="px-2.5 py-1 bg-[#0755C9]/10 hover:bg-[#0755C9]/20 text-[#0645A5] dark:text-[#4C8DF6] font-bold rounded-lg text-[11px] border border-[#0755C9]/20 flex items-center gap-1"
                  >
                    <Tag className="w-3 h-3" />
                    <span>Make Offer</span>
                  </button>
                )}
                {activeConv.listingId && (
                  <Link
                    href={`/listings/${activeConv.listingId}`}
                    className="p-1 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400"
                    title="Open listing detail page"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* OLX-Style Inactive Advertisement Warning Alert in Chat */}
          {(activeConv.isAdInactive || associatedListing?.status === 'EXPIRED') && (
            <div className="px-4 py-3 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs animate-in fade-in">
              <div className="flex items-start sm:items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5 sm:mt-0" />
                <div>
                  <span className="font-bold text-rose-900 dark:text-rose-200">
                    TradeSquare Policy: Ad Inactive &bull; Chat auto-removal in {activeConv.chatExpiresInDays ?? 8} days
                  </span>
                  <p className="text-[10px] text-rose-600/80 dark:text-rose-400/80">
                    विज्ञापन निष्क्रिय। चैट को {activeConv.chatExpiresInDays ?? 8} दिन में हटा दिया जाएगा
                  </p>
                </div>
              </div>

              {activeConv.listingId && (
                <button
                  type="button"
                  onClick={() => {
                    renewListing(activeConv.listingId!);
                    showToast('Ad renewed for 30 days! Inactive notice cleared.');
                  }}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-sm flex items-center justify-center gap-1.5 flex-shrink-0 transition-transform hover:scale-105 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Renew Ad (30 Days)</span>
                </button>
              )}
            </div>
          )}

          {/* Messages Stream */}
          <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 sm:space-y-4">
            {activeMessages.map(msg => {
              const isMine = msg.senderId === currentUser.id;

              return (
                <div
                  key={msg.id}
                  ref={el => {
                    messageRefs.current[msg.id] = el;
                  }}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} space-y-1`}
                >
                  <span className="text-[10px] text-slate-400 px-1 font-medium">
                    {msg.senderName} &bull; {msg.timestamp}
                  </span>

                  {/* Standard text / image bubble */}
                  <div
                    className={`max-w-[85%] sm:max-w-md p-3 sm:p-3.5 rounded-2xl text-xs leading-relaxed shadow-sm ${
                      isMine
                        ? 'bg-[#0755C9] text-white rounded-tr-none'
                        : 'bg-[#EEF5FF] dark:bg-slate-800 text-[#172033] dark:text-white rounded-tl-none border border-[#E3E8F0] dark:border-slate-700'
                    }`}
                  >
                    {/* Render attached image if present */}
                    {msg.imageUrl && (
                      <div className="mb-2 rounded-xl overflow-hidden border border-white/20 dark:border-slate-700 shadow-sm max-w-xs">
                        <img
                          src={msg.imageUrl}
                          alt="Photo attachment"
                          className="w-full max-h-56 object-cover hover:scale-105 transition-transform"
                        />
                      </div>
                    )}

                    <p className="whitespace-pre-line">{msg.content}</p>

                    {/* Interactive Offer Action Box */}
                    {msg.isOffer && (
                      <div className="mt-2.5 p-3 rounded-xl bg-slate-900 text-white border border-slate-700 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                            <Tag className="w-3 h-3 text-sky-400" /> Buyer Offer
                          </span>
                          <span className="text-xs sm:text-sm font-black text-emerald-400">
                            ₹{msg.offerAmount?.toLocaleString('en-IN')}
                          </span>
                        </div>

                        {msg.offerStatus === 'ACCEPTED' ? (
                          <div className="space-y-2">
                            <div className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Deal Accepted by Seller!
                            </div>
                            {associatedListing && (
                              <button
                                type="button"
                                onClick={() => openDeliveryWithOffer(msg.offerAmount)}
                                className="w-full py-2 px-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-lg text-xs font-black shadow flex items-center justify-center gap-1.5 transition-all"
                              >
                                <Truck className="w-3.5 h-3.5" />
                                <span>Book CargoMove Delivery (₹{msg.offerAmount?.toLocaleString('en-IN')})</span>
                              </button>
                            )}
                          </div>
                        ) : msg.offerStatus === 'DECLINED' ? (
                          <div className="text-[11px] font-bold text-rose-400 flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5" /> Offer Declined.
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleOfferDecision(activeConv.id, msg.id, 'ACCEPTED')}
                              className="py-1.5 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-sm cursor-pointer"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOfferDecision(activeConv.id, msg.id, 'DECLINED')}
                              className="py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-bold border border-slate-700 cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Negotiation Suggestions */}
          <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/30 flex items-center gap-1.5 overflow-x-auto text-[11px]">
            <span className="text-slate-400 font-semibold flex-shrink-0 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#0755C9]" /> Quick:
            </span>
            {[
              'Is this item still available?',
              'Can you arrange same-day CargoMove pickup?',
              'What is your lowest price for immediate deal?',
              'Please share live location coordinates.',
            ].map((text, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleQuickSend(text)}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-[#E3E8F0] dark:border-slate-700 whitespace-nowrap text-[10px] font-medium transition-colors"
              >
                {text}
              </button>
            ))}
          </div>

          {/* Message Input Bar (Fixed, fully visible and styled) */}
          <form
            onSubmit={handleSend}
            className="p-2.5 sm:p-3.5 border-t border-[#E3E8F0] dark:border-zinc-800 flex items-center gap-2 bg-[#F7F9FC] dark:bg-zinc-900/95 flex-shrink-0 sticky bottom-0 z-20 shadow-lg"
          >
            {/* Real photo upload trigger */}
            <button
              type="button"
              disabled={isUploadingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="p-2 text-slate-500 hover:text-[#0755C9] dark:text-zinc-400 dark:hover:text-sky-400 rounded-xl hover:bg-slate-200 dark:hover:bg-zinc-800 transition-colors flex-shrink-0 cursor-pointer"
              title="Attach photo"
            >
              {isUploadingPhoto ? (
                <Loader2 className="w-5 h-5 animate-spin text-[#0755C9]" />
              ) : (
                <ImageIcon className="w-5 h-5" />
              )}
            </button>

            <input
              type="text"
              placeholder="Type message, negotiate deal or reply as seller..."
              value={inputText}
              onChange={e => setInputText(e.target.value)}
              className="flex-1 py-2.5 px-3.5 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm text-[#172033] dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
            />

            <button
              type="submit"
              disabled={!inputText.trim()}
              className={`p-2.5 sm:px-4 sm:py-2.5 rounded-xl transition-all flex items-center gap-1.5 flex-shrink-0 cursor-pointer ${
                inputText.trim()
                  ? 'bg-[#0755C9] hover:bg-[#0645A5] text-white font-black shadow-md shadow-[#0755C9]/20'
                  : 'bg-slate-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
              }`}
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline text-xs font-black">Send</span>
            </button>
          </form>
        </main>
      </div>

      {/* Instant Delivery Booking Modal */}
      {showDeliveryModal && associatedListing && (
        <RequestDeliveryModal
          listing={associatedListing}
          offerPrice={selectedOfferPrice}
          onClose={() => setShowDeliveryModal(false)}
        />
      )}

      {/* Make an Offer Modal from inside chat */}
      {showOfferModal && associatedListing && (
        <MakeOfferModal
          listing={associatedListing}
          onClose={() => setShowOfferModal(false)}
        />
      )}
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto py-16 text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#0755C9] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-500">Loading secure Portex chat channels...</p>
        </div>
      }
    >
      <ChatContent />
    </Suspense>
  );
}
