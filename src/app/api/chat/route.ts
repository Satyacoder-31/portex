import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { maskPhoneNumber } from '@/lib/server/cryptoUtils';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import {
  flushPlatformDbToCloud,
  mutatePlatformDb,
  readPlatformDb,
  syncPlatformDbFromCloud,
  type PlatformDatabase,
} from '@/lib/server/platformStore';
import type {
  NegotiationActivityRecord,
  PlatformConversationRecord,
  PlatformMessageRecord,
  WalletTransactionRecord,
} from '@/lib/server/platformTypes';
import { CHAT_FREE_MESSAGES, CHAT_MESSAGE_PRICE, CHAT_UNLOCK_FEE } from '@/lib/utils/wallet';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';

export const dynamic = 'force-dynamic';

const OFFER_EXPIRY_MS = 24 * 3600 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 1000;
const RATE_LIMIT_MAX_MSGS = 6;
const DUPLICATE_WINDOW_MS = 60 * 1000;

function pushActivity(
  conv: PlatformConversationRecord,
  entry: Omit<NegotiationActivityRecord, 'id' | 'createdAt'>,
  createdAt = new Date().toISOString()
) {
  if (!Array.isArray(conv.activityLog)) conv.activityLog = [];
  conv.activityLog.push({
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt,
    ...entry,
  });
  if (conv.activityLog.length > 60) {
    conv.activityLog = conv.activityLog.slice(-60);
  }
}

function expireStaleOffers(db: PlatformDatabase, convId?: string): boolean {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let changed = false;
  const targets = convId ? db.conversations.filter(c => c.id === convId) : db.conversations;

  for (const conv of targets) {
    const msgs = db.messages[conv.id] || [];
    for (const msg of msgs) {
      if (!msg.offerAmount || msg.offerStatus !== 'PENDING') continue;
      const expiryMs = msg.offerExpiresAt
        ? Date.parse(msg.offerExpiresAt)
        : Date.parse(msg.createdAt) + OFFER_EXPIRY_MS;
      if (Number.isFinite(expiryMs) && nowMs >= expiryMs) {
        msg.offerStatus = 'EXPIRED';
        changed = true;
        pushActivity(
          conv,
          {
            actorName: 'System',
            action: 'OFFER_EXPIRED',
            detail: `Offer of ₹${Number(msg.offerAmount).toLocaleString('en-IN')} expired after 24 hours`,
          },
          nowIso
        );
      }
    }
  }
  return changed;
}

function freeUsage(db: PlatformDatabase, conversationId: string, userId: string) {
  const conv = db.conversations.find(c => c.id === conversationId);
  const sent = (db.messages[conversationId] || []).filter(
    m => m.senderId === userId && !m.isAutoReply
  ).length;
  const unlocked = Boolean(conv?.unlockedByIds?.includes(userId));
  return {
    used: sent,
    left: Math.max(0, CHAT_FREE_MESSAGES - sent),
    unlocked,
    unlockFee: CHAT_UNLOCK_FEE,
    chargeNext: !unlocked && sent >= CHAT_FREE_MESSAGES,
  };
}

function buildPartnerStatus(db: PlatformDatabase, conv: PlatformConversationRecord, viewerId: string) {
  const otherId = conv.participant1Id === viewerId ? conv.participant2Id : conv.participant1Id;
  const otherUser = db.users.find(u => u.id === otherId);
  const sellerRec = db.sellers.find(s => s.userId === otherId);
  const lastActive =
    conv.lastActiveBy?.[otherId] ||
    (db.messages[conv.id] || [])
      .filter(m => m.senderId === otherId && !m.isAutoReply)
      .slice(-1)[0]?.createdAt ||
    sellerRec?.updatedAt ||
    conv.updatedAt ||
    null;

  const diffMins = lastActive ? Math.max(0, Math.floor((Date.now() - Date.parse(lastActive)) / 60000)) : null;
  const isOnline = diffMins !== null && diffMins <= 5;
  const label =
    diffMins === null
      ? 'Offline'
      : isOnline
      ? 'Online now'
      : diffMins < 60
      ? `Active ${diffMins}m ago`
      : diffMins < 1440
      ? `Active ${Math.floor(diffMins / 60)}h ago`
      : `Active ${Math.floor(diffMins / 1440)}d ago`;

  return {
    userId: otherId,
    name: otherUser?.fullName || (conv.participant1Id === otherId ? conv.participant1Name : conv.participant2Name),
    isOnline,
    lastActiveAt: lastActive,
    label,
    isVerified: Boolean(otherUser?.isVerified || sellerRec?.kycStatus === 'APPROVED'),
  };
}

function buildOfferHistory(db: PlatformDatabase, convId: string) {
  return (db.messages[convId] || [])
    .filter(m => typeof m.offerAmount === 'number' && m.offerAmount > 0)
    .map(m => ({
      id: m.id,
      senderId: m.senderId,
      senderName: m.senderName,
      offerAmount: m.offerAmount!,
      offerStatus: m.offerStatus || 'PENDING',
      offerExpiresAt: m.offerExpiresAt || new Date(Date.parse(m.createdAt) + OFFER_EXPIRY_MS).toISOString(),
      offerExtendedCount: m.offerExtendedCount || 0,
      content: m.content,
      createdAt: m.createdAt,
    }));
}

function buildAutoReply(
  conv: PlatformConversationRecord,
  content: string,
  offerAmount?: number
): string {
  const price = conv.listingPrice || 0;
  const item = conv.listingTitle || 'this item';
  const lower = content.toLowerCase();

  if (offerAmount) {
    const counter = price ? Math.round((Number(offerAmount) + price) / 2) : Math.round(Number(offerAmount) * 1.05);
    return `Thanks for offering ₹${Number(offerAmount).toLocaleString('en-IN')}. I can consider ₹${counter.toLocaleString('en-IN')} for a quick COD deal.`;
  }
  if (lower.includes('available')) {
    return `Yes, ${item} is available and ready for inspection/pickup!`;
  }
  if (lower.includes('warranty') || lower.includes('bill') || lower.includes('invoice')) {
    return 'Original bill/invoice details can be shared during handover inspection. Feel free to make an offer.';
  }
  if (lower.includes('accessories') || lower.includes('box')) {
    return 'All listed standard accessories are included with the item.';
  }
  if (lower.includes('defect') || lower.includes('repair') || lower.includes('condition')) {
    return 'No hidden defects — condition matches the listing description and photos.';
  }
  if (lower.includes('self pickup') || lower.includes('portex delivery')) {
    return 'Both Self Pickup and PORTEX Cargo Delivery (COD) work for me once we lock the price.';
  }

  return price
    ? `Thanks for your message about ${item} (listed ₹${price.toLocaleString('en-IN')}). Submit a price offer whenever you are ready.`
    : `Thanks for your message about ${item}. Submit a price offer whenever you are ready.`;
}

function enrichListingSummary(db: PlatformDatabase, listingId?: string) {
  if (!listingId) return null;
  const lst = db.listings.find(l => l.id === listingId);
  if (!lst) return null;
  return {
    id: lst.id,
    title: lst.title,
    price: lst.price,
    originalPrice: lst.originalPrice,
    image: lst.images?.[0] || '',
    condition: lst.condition,
    weightKg: lst.weightKg,
    dimensions: lst.dimensions,
    location: lst.location,
    recommendedVehicle: lst.recommendedVehicle,
    status: lst.status,
    sellerId: lst.sellerId,
    sellerName: lst.sellerName,
    sellerAvatar: lst.sellerAvatar,
    sellerPhone: lst.sellerPhone,
  };
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  await syncPlatformDbFromCloud();
  const expiredAny = mutatePlatformDb(db => expireStaleOffers(db));
  if (expiredAny) {
    await flushPlatformDbToCloud();
  }

  const db = readPlatformDb();
  const isAdmin = auth.user.role === 'ADMIN';

  const conversations = db.conversations
    .filter(c => {
      if (isAdmin) return true;
      if (c.participant1Id === auth.user.id || c.participant2Id === auth.user.id) return true;
      if (c.listingId) {
        const lst = db.listings.find(l => l.id === c.listingId);
        if (lst?.sellerId === auth.user.id) return true;
      }
      return false;
    })
    .sort((a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || ''))
    .map(c => {
      const otherId = c.participant1Id === auth.user.id ? c.participant2Id : c.participant1Id;
      const otherUser = db.users.find(u => u.id === otherId);
      return {
        ...c,
        maskedPartnerPhone: maskPhoneNumber(otherUser?.phone),
        partnerStatus: buildPartnerStatus(db, c, auth.user.id),
        offerHistory: buildOfferHistory(db, c.id),
        listingSummary: enrichListingSummary(db, c.listingId),
      };
    });

  const messagesByConv: Record<string, PlatformMessageRecord[]> = {};
  for (const conv of conversations) {
    messagesByConv[conv.id] = db.messages[conv.id] || [];
  }

  const walletBalance = db.users.find(u => u.id === auth.user.id)?.walletBalance || 0;
  const negotiations: Record<string, ReturnType<typeof freeUsage>> = {};
  for (const conv of conversations) {
    negotiations[conv.id] = freeUsage(db, conv.id, auth.user.id);
  }

  return NextResponse.json({
    success: true,
    conversations,
    messages: messagesByConv,
    walletBalance,
    chat: {
      freeMessages: CHAT_FREE_MESSAGES,
      unlockFee: CHAT_UNLOCK_FEE,
      pricePerMessage: CHAT_MESSAGE_PRICE,
    },
    negotiations,
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const nowIso = new Date().toISOString();

    if (body.action === 'createOrGet') {
      const snapDb = readPlatformDb();
      const targetListing = body.listingId
        ? snapDb.listings.find(l => l.id === String(body.listingId))
        : undefined;
      const contactId = targetListing?.sellerId || String(body.contactId || 'usr_seller_02');

      // Block sellers from initiating negotiations on their own product listing
      if (auth.user.id === contactId || (targetListing && auth.user.id === targetListing.sellerId)) {
        return NextResponse.json(
          {
            success: false,
            code: 'SELLER_SELF_NEGOTIATION',
            error: 'Sellers cannot initiate negotiations on their own listing. Open Negotiations to reply to buyers.',
          },
          { status: 403 }
        );
      }

      const existingCheck = snapDb.conversations.find(
        c =>
          ((c.participant1Id === auth.user.id && c.participant2Id === contactId) ||
            (c.participant2Id === auth.user.id && c.participant1Id === contactId)) &&
          (!body.listingId || c.listingId === body.listingId) &&
          (!body.deliveryId || c.deliveryId === body.deliveryId)
      );
      if (existingCheck) {
        const expiredChanged = mutatePlatformDb(db => {
          const conv = db.conversations.find(c => c.id === existingCheck.id);
          if (conv) {
            if (!conv.lastActiveBy) conv.lastActiveBy = {};
            conv.lastActiveBy[auth.user.id] = nowIso;
          }
          return expireStaleOffers(db, existingCheck.id);
        });
        if (expiredChanged) await flushPlatformDbToCloud();

        const existingDb = readPlatformDb();
        const freshConv = existingDb.conversations.find(c => c.id === existingCheck.id) || existingCheck;
        return NextResponse.json({
          success: true,
          conversation: {
            ...freshConv,
            partnerStatus: buildPartnerStatus(existingDb, freshConv, auth.user.id),
            offerHistory: buildOfferHistory(existingDb, freshConv.id),
            listingSummary: enrichListingSummary(existingDb, freshConv.listingId),
          },
          messages: existingDb.messages[freshConv.id] || [],
          walletBalance: existingDb.users.find(u => u.id === auth.user.id)?.walletBalance || 0,
          chat: {
            freeMessages: CHAT_FREE_MESSAGES,
            unlockFee: CHAT_UNLOCK_FEE,
            pricePerMessage: CHAT_MESSAGE_PRICE,
          },
          negotiation: freeUsage(existingDb, freshConv.id, auth.user.id),
        });
      }

      const partner = readPlatformDb().users.find(u => u.id === contactId);
      const convId = `conv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const conv: PlatformConversationRecord = {
        id: convId,
        participant1Id: auth.user.id,
        participant2Id: contactId,
        participant1Name: auth.user.fullName,
        participant2Name: String(body.contactName || partner?.fullName || 'Portex Partner'),
        participant1Role: auth.user.role,
        participant2Role: partner?.role || body.contactRole || 'SELLER',
        participant1Avatar: auth.user.avatarUrl,
        participant2Avatar:
          String(body.contactAvatar || partner?.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80'),
        listingId: body.listingId,
        listingTitle: body.listingTitle,
        listingPrice: body.listingPrice ? Number(body.listingPrice) : undefined,
        listingImage: body.listingImage,
        deliveryId: body.deliveryId,
        blockedByIds: [],
        reportedByIds: [],
        unlockedByIds: [],
        lastActiveBy: { [auth.user.id]: nowIso },
        activityLog: [
          {
            id: `act_${Date.now()}`,
            actorId: auth.user.id,
            actorName: auth.user.fullName,
            action: 'CONVERSATION_STARTED',
            detail: `Started negotiation${body.listingTitle ? ` for "${body.listingTitle}"` : ''}`,
            createdAt: nowIso,
          },
        ],
        lastMessage: String(body.initialMessage || 'Started conversation'),
        unreadBy: { [contactId]: body.initialMessage ? 1 : 0 },
        updatedAt: nowIso,
      };

      const msgs: PlatformMessageRecord[] = [];
      if (body.initialMessage) {
        msgs.push({
          id: `msg_${Date.now()}`,
          conversationId: convId,
          senderId: auth.user.id,
          senderName: auth.user.fullName,
          content: String(body.initialMessage),
          messageCategory: 'QUESTION',
          isRead: false,
          createdAt: nowIso,
        });
      }

      mutatePlatformDb(db => {
        db.conversations.unshift(conv);
        db.messages[convId] = msgs;
      });
      await flushPlatformDbToCloud();

      // Immediately notify seller & emit realtime event so conversation appears in seller inbox
      publishRealtimeEvent({
        type: 'chat:message',
        targetUserId: contactId,
        entityId: convId,
        payload: { conversationId: convId, kind: 'conversation:created' },
      });
      sendPlatformNotification({
        userId: contactId,
        title: `New negotiation from ${auth.user.fullName}`,
        message: conv.listingTitle
          ? `${auth.user.fullName} started a negotiation for "${conv.listingTitle}".`
          : `${auth.user.fullName} started a new negotiation.`,
        type: 'CHAT',
        actionUrl: conv.listingId ? '/negotiations' : '/chat',
        channels: ['IN_APP'],
      });

      const fresh = readPlatformDb();
      return NextResponse.json(
        {
          success: true,
          conversation: {
            ...conv,
            partnerStatus: buildPartnerStatus(fresh, conv, auth.user.id),
            offerHistory: [],
            listingSummary: enrichListingSummary(fresh, conv.listingId),
          },
          messages: msgs,
          walletBalance: fresh.users.find(u => u.id === auth.user.id)?.walletBalance || 0,
          chat: {
            freeMessages: CHAT_FREE_MESSAGES,
            unlockFee: CHAT_UNLOCK_FEE,
            pricePerMessage: CHAT_MESSAGE_PRICE,
          },
          negotiation: freeUsage(fresh, convId, auth.user.id),
        },
        { status: 201 }
      );
    }

    if (body.action === 'unlockNegotiation') {
      const conversationId = String(body.conversationId || '');
      if (!conversationId) {
        return NextResponse.json({ success: false, error: 'conversationId required.' }, { status: 400 });
      }

      const res = mutatePlatformDb<{
        ok: boolean;
        status: number;
        error?: string;
        code?: string;
        walletBalance?: number;
        alreadyUnlocked?: boolean;
      }>(db => {
        const conv = db.conversations.find(c => c.id === conversationId);
        if (!conv) return { ok: false, status: 404, error: 'Conversation not found.' };
        const isParticipant =
          conv.participant1Id === auth.user.id ||
          conv.participant2Id === auth.user.id ||
          auth.user.role === 'ADMIN';
        if (!isParticipant) return { ok: false, status: 403, error: 'Forbidden.' };

        if (!Array.isArray(conv.unlockedByIds)) conv.unlockedByIds = [];
        const user = db.users.find(u => u.id === auth.user.id);
        if (!user) return { ok: false, status: 404, error: 'User not found.' };

        if (conv.unlockedByIds.includes(auth.user.id)) {
          return { ok: true, status: 200, walletBalance: user.walletBalance, alreadyUnlocked: true };
        }

        if (user.walletBalance < CHAT_UNLOCK_FEE) {
          return {
            ok: false,
            status: 402,
            code: 'INSUFFICIENT_WALLET',
            walletBalance: user.walletBalance,
            error: `Insufficient wallet balance. Add ₹${CHAT_UNLOCK_FEE - user.walletBalance} more to pay the one-time ₹${CHAT_UNLOCK_FEE} unlock fee.`,
          };
        }

        user.walletBalance = Math.round((user.walletBalance - CHAT_UNLOCK_FEE) * 100) / 100;
        conv.unlockedByIds.push(auth.user.id);
        const tx: WalletTransactionRecord = {
          id: `wtx_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          userId: user.id,
          amount: -CHAT_UNLOCK_FEE,
          type: 'CHAT',
          description: `One-time negotiation chat unlock · ${conv.listingTitle || 'chat'}`,
          balanceAfter: user.walletBalance,
          referenceId: conversationId,
          createdAt: nowIso,
        };
        db.walletTransactions.unshift(tx);
        pushActivity(
          conv,
          {
            actorId: auth.user.id,
            actorName: auth.user.fullName,
            action: 'CHAT_UNLOCKED',
            detail: `${auth.user.fullName} paid the one-time ₹${CHAT_UNLOCK_FEE} unlock fee for unlimited messages`,
          },
          nowIso
        );
        return { ok: true, status: 200, walletBalance: user.walletBalance };
      });

      if (!res.ok) {
        return NextResponse.json(
          { success: false, error: res.error, code: res.code, walletBalance: res.walletBalance },
          { status: res.status }
        );
      }

      await flushPlatformDbToCloud();
      const fresh = readPlatformDb();
      return NextResponse.json({
        success: true,
        alreadyUnlocked: Boolean(res.alreadyUnlocked),
        walletBalance: res.walletBalance,
        negotiation: freeUsage(fresh, conversationId, auth.user.id),
      });
    }

    if (body.action === 'sendMessage' || !body.action) {
      const conversationId = String(body.conversationId || '');
      const content = String(body.content || '').trim();
      const rawOffer = body.offerAmount !== undefined && body.offerAmount !== null && body.offerAmount !== ''
        ? Number(body.offerAmount)
        : undefined;

      if (!conversationId || (!content && !body.imageUrl && rawOffer === undefined)) {
        return NextResponse.json({ success: false, error: 'conversationId and content required.' }, { status: 400 });
      }
      if (rawOffer !== undefined && (!Number.isFinite(rawOffer) || rawOffer <= 0)) {
        return NextResponse.json({ success: false, error: 'Enter a valid positive numerical offer amount.' }, { status: 400 });
      }

      const res = mutatePlatformDb<{
        ok: boolean;
        status: number;
        error?: string;
        code?: string;
        price?: number;
        msg?: PlatformMessageRecord;
        autoReply?: PlatformMessageRecord;
        recipientId?: string;
        charged?: number;
        freeUsed?: number;
        freeLeft?: number;
        unlocked?: boolean;
        walletBalance?: number;
        offerHistory?: ReturnType<typeof buildOfferHistory>;
      }>(db => {
        const conv = db.conversations.find(c => c.id === conversationId);
        if (!conv) return { ok: false, status: 404, error: 'Conversation not found.' };

        expireStaleOffers(db, conversationId);

        const isParticipant =
          conv.participant1Id === auth.user.id ||
          conv.participant2Id === auth.user.id ||
          auth.user.role === 'ADMIN';
        if (!isParticipant) return { ok: false, status: 403, error: 'Forbidden.' };

        if (conv.blockedByIds.length > 0) {
          return { ok: false, status: 403, error: 'Conversation is blocked.' };
        }

        const existingMsgs = db.messages[conversationId] || [];
        const nowMs = Date.now();
        const myRecentMsgs = existingMsgs.filter(
          m => m.senderId === auth.user.id && !m.isAutoReply && nowMs - Date.parse(m.createdAt) <= RATE_LIMIT_WINDOW_MS
        );
        if (myRecentMsgs.length >= RATE_LIMIT_MAX_MSGS) {
          return {
            ok: false,
            status: 429,
            code: 'RATE_LIMITED',
            error: 'Slow down — too many messages sent in a short time. Please wait a few seconds.',
          };
        }

        const normalizedContent = content.toLowerCase().replace(/\s+/g, ' ');
        if (rawOffer === undefined && normalizedContent) {
          const isRepeated = existingMsgs.some(
            m =>
              m.senderId === auth.user.id &&
              !m.isAutoReply &&
              !m.offerAmount &&
              nowMs - Date.parse(m.createdAt) <= DUPLICATE_WINDOW_MS &&
              m.content.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedContent
          );
          if (isRepeated) {
            return {
              ok: false,
              status: 409,
              code: 'DUPLICATE_MESSAGE',
              error: 'You just sent this exact message. Please choose a different option or wait a moment.',
            };
          }
        }

        // Structured price offer validation
        let validatedOffer: number | undefined;
        if (rawOffer !== undefined) {
          validatedOffer = Math.round(rawOffer);
          if (conv.agreedPrice) {
            return {
              ok: false,
              status: 409,
              code: 'PRICE_LOCKED',
              error: `Price is already locked at ₹${conv.agreedPrice.toLocaleString('en-IN')}. Proceed to checkout.`,
            };
          }
          if (conv.listingPrice && validatedOffer > Math.round(conv.listingPrice * 1.5)) {
            return {
              ok: false,
              status: 400,
              error: `Offer cannot exceed 150% of listing price (₹${Math.round(conv.listingPrice * 1.5).toLocaleString('en-IN')}).`,
            };
          }
          const dupOffer = existingMsgs.some(
            m =>
              m.senderId === auth.user.id &&
              m.offerAmount === validatedOffer &&
              m.offerStatus === 'PENDING'
          );
          if (dupOffer) {
            return {
              ok: false,
              status: 409,
              code: 'DUPLICATE_OFFER',
              error: `You already have a pending offer of ₹${validatedOffer.toLocaleString('en-IN')}.`,
            };
          }
        }

        const recipientId =
          conv.participant1Id === auth.user.id ? conv.participant2Id : conv.participant1Id;
        const usage = freeUsage(db, conversationId, auth.user.id);
        const user = db.users.find(u => u.id === auth.user.id);

        // Enforce 5 free messages per side, followed by a one-time ₹50 unlock fee
        let charged = 0;
        let isUnlocked = usage.unlocked;
        if (usage.chargeNext) {
          if (body.confirmUnlock === true) {
            if (!user || user.walletBalance < CHAT_UNLOCK_FEE) {
              return {
                ok: false,
                status: 402,
                code: 'INSUFFICIENT_WALLET',
                price: CHAT_UNLOCK_FEE,
                walletBalance: user?.walletBalance || 0,
                error: `Your ${CHAT_FREE_MESSAGES} free messages are used. Add ₹${CHAT_UNLOCK_FEE} to your wallet to unlock unlimited chat once.`,
              };
            }
            user.walletBalance = Math.round((user.walletBalance - CHAT_UNLOCK_FEE) * 100) / 100;
            charged = CHAT_UNLOCK_FEE;
            isUnlocked = true;
            if (!Array.isArray(conv.unlockedByIds)) conv.unlockedByIds = [];
            conv.unlockedByIds.push(auth.user.id);
            const tx: WalletTransactionRecord = {
              id: `wtx_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              userId: user.id,
              amount: -CHAT_UNLOCK_FEE,
              type: 'CHAT',
              description: `One-time negotiation chat unlock · ${conv.listingTitle || 'chat'}`,
              balanceAfter: user.walletBalance,
              referenceId: conversationId,
              createdAt: nowIso,
            };
            db.walletTransactions.unshift(tx);
          } else {
            return {
              ok: false,
              status: 402,
              code: 'UNLOCK_REQUIRED',
              price: CHAT_UNLOCK_FEE,
              walletBalance: user?.walletBalance || 0,
              error: `You've used all ${CHAT_FREE_MESSAGES} free messages. Pay the one-time ₹${CHAT_UNLOCK_FEE} unlock fee to continue chatting.`,
            };
          }
        }

        const msg: PlatformMessageRecord = {
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          conversationId,
          senderId: auth.user.id,
          senderName: auth.user.fullName,
          content:
            content ||
            (validatedOffer
              ? `Submitted price offer of ₹${validatedOffer.toLocaleString('en-IN')}`
              : 'Sent an attachment'),
          imageUrl: body.imageUrl ? String(body.imageUrl) : undefined,
          offerAmount: validatedOffer,
          offerStatus: validatedOffer ? 'PENDING' : undefined,
          offerExpiresAt: validatedOffer ? new Date(nowMs + OFFER_EXPIRY_MS).toISOString() : undefined,
          offerExtendedCount: validatedOffer ? 0 : undefined,
          messageCategory:
            validatedOffer !== undefined
              ? body.isCounterOffer
                ? 'COUNTER'
                : 'OFFER'
              : body.messageCategory === 'QUESTION'
              ? 'QUESTION'
              : 'TEXT',
          isRead: false,
          createdAt: nowIso,
        };

        if (!db.messages[conversationId]) db.messages[conversationId] = [];
        db.messages[conversationId].push(msg);
        conv.lastMessage = msg.content;
        conv.updatedAt = nowIso;
        if (!conv.lastActiveBy) conv.lastActiveBy = {};
        conv.lastActiveBy[auth.user.id] = nowIso;
        conv.unreadBy[recipientId] = (conv.unreadBy[recipientId] || 0) + 1;

        if (validatedOffer !== undefined) {
          pushActivity(
            conv,
            {
              actorId: auth.user.id,
              actorName: auth.user.fullName,
              action: body.isCounterOffer ? 'COUNTEROFFER_SENT' : 'OFFER_SUBMITTED',
              detail: `${auth.user.fullName} ${body.isCounterOffer ? 'countered with' : 'offered'} ₹${validatedOffer.toLocaleString('en-IN')} (expires in 24h)`,
            },
            nowIso
          );
        }

        // Auto-reply helper only while within free allowance and not yet unlocked
        let autoReply: PlatformMessageRecord | undefined;
        if (usage.used < CHAT_FREE_MESSAGES && !isUnlocked) {
          const partner =
            conv.participant1Id === recipientId ? conv.participant1Name : conv.participant2Name;
          const partnerUser = db.users.find(u => u.id === recipientId);
          autoReply = {
            id: `msg_${Date.now()}_auto_${Math.random().toString(36).slice(2, 5)}`,
            conversationId,
            senderId: recipientId,
            senderName: partnerUser?.fullName || partner,
            content: buildAutoReply(conv, msg.content, msg.offerAmount),
            isAutoReply: true,
            isRead: true,
            createdAt: new Date(Date.now() + 500).toISOString(),
          };
          db.messages[conversationId].push(autoReply);
          conv.lastMessage = autoReply.content;
          conv.unreadBy[auth.user.id] = 0;
        }

        const freeUsed = Math.min(CHAT_FREE_MESSAGES, usage.used + 1);
        return {
          ok: true,
          status: 201,
          msg,
          autoReply,
          recipientId,
          charged,
          freeUsed,
          freeLeft: Math.max(0, CHAT_FREE_MESSAGES - freeUsed),
          unlocked: isUnlocked,
          walletBalance: user?.walletBalance ?? 0,
          offerHistory: buildOfferHistory(db, conversationId),
        };
      });

      if (!res.ok || !res.msg) {
        return NextResponse.json(
          {
            success: false,
            error: res.error,
            code: res.code,
            price: res.price,
            walletBalance: res.walletBalance,
          },
          { status: res.status }
        );
      }

      if (res.recipientId) {
        publishRealtimeEvent({
          type: 'chat:message',
          targetUserId: res.recipientId,
          entityId: conversationId,
          payload: res.msg,
        });
        sendPlatformNotification({
          userId: res.recipientId,
          title: `New message from ${auth.user.fullName}`,
          message: res.msg.content.slice(0, 120),
          type: 'CHAT',
          actionUrl: readPlatformDb().conversations.find(c => c.id === conversationId)?.listingId
            ? '/negotiations'
            : '/chat',
          channels: ['IN_APP'],
        });
      }

      await flushPlatformDbToCloud();
      return NextResponse.json(
        {
          success: true,
          message: res.msg,
          autoReply: res.autoReply,
          charged: res.charged || 0,
          freeUsed: res.freeUsed,
          freeLeft: res.freeLeft,
          unlocked: res.unlocked,
          walletBalance: res.walletBalance,
          offerHistory: res.offerHistory,
          chat: {
            freeMessages: CHAT_FREE_MESSAGES,
            unlockFee: CHAT_UNLOCK_FEE,
            pricePerMessage: CHAT_MESSAGE_PRICE,
          },
        },
        { status: 201 }
      );
    }

    if (body.action === 'respondOffer') {
      const { conversationId, messageId, status } = body;
      const res = mutatePlatformDb<{
        ok: boolean;
        status: number;
        error?: string;
        agreedPrice?: number;
        offerHistory?: ReturnType<typeof buildOfferHistory>;
      }>(db => {
        const conv = db.conversations.find(c => c.id === conversationId);
        if (!conv) return { ok: false, status: 404, error: 'Conversation not found.' };

        const isParticipant =
          conv.participant1Id === auth.user.id ||
          conv.participant2Id === auth.user.id ||
          auth.user.role === 'ADMIN';
        if (!isParticipant) return { ok: false, status: 403, error: 'Forbidden.' };

        expireStaleOffers(db, conversationId);

        const msgs = db.messages[conversationId] || [];
        const msg = msgs.find(m => m.id === messageId);
        if (!msg || !msg.offerAmount) {
          return { ok: false, status: 404, error: 'Offer message not found.' };
        }
        if (msg.senderId === auth.user.id && auth.user.role !== 'ADMIN') {
          return { ok: false, status: 403, error: 'You cannot accept or decline your own offer.' };
        }
        if (msg.offerStatus === 'EXPIRED') {
          return { ok: false, status: 409, error: 'This offer has expired. Ask the seller to extend it or submit a new offer.' };
        }
        if (msg.offerStatus === 'ACCEPTED') {
          return { ok: false, status: 409, error: 'This offer has already been accepted and locked.' };
        }
        if (status === 'ACCEPTED' && conv.agreedPrice) {
          return { ok: false, status: 409, error: `Price is already locked at ₹${conv.agreedPrice.toLocaleString('en-IN')}.` };
        }

        const nextStatus = status === 'ACCEPTED' ? 'ACCEPTED' : 'DECLINED';
        msg.offerStatus = nextStatus;
        if (!conv.lastActiveBy) conv.lastActiveBy = {};
        conv.lastActiveBy[auth.user.id] = nowIso;
        conv.updatedAt = nowIso;

        if (nextStatus === 'ACCEPTED') {
          conv.agreedPrice = msg.offerAmount;
          conv.agreedOfferMessageId = msg.id;
          conv.agreedAt = nowIso;
          // Decline other pending offers so agreed price stays locked
          for (const other of msgs) {
            if (other.id !== msg.id && other.offerAmount && other.offerStatus === 'PENDING') {
              other.offerStatus = 'DECLINED';
            }
          }
          if (conv.listingId) {
            const lst = db.listings.find(l => l.id === conv.listingId);
            if (lst) lst.status = 'RESERVED';
          }
          pushActivity(
            conv,
            {
              actorId: auth.user.id,
              actorName: auth.user.fullName,
              action: 'OFFER_ACCEPTED',
              detail: `${auth.user.fullName} accepted ₹${Number(msg.offerAmount).toLocaleString('en-IN')} — price locked`,
            },
            nowIso
          );
        } else {
          pushActivity(
            conv,
            {
              actorId: auth.user.id,
              actorName: auth.user.fullName,
              action: 'OFFER_DECLINED',
              detail: `${auth.user.fullName} declined offer of ₹${Number(msg.offerAmount).toLocaleString('en-IN')}`,
            },
            nowIso
          );
        }

        return {
          ok: true,
          status: 200,
          agreedPrice: conv.agreedPrice,
          offerHistory: buildOfferHistory(db, conversationId),
        };
      });

      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: res.status });
      await flushPlatformDbToCloud();
      const targetConv = readPlatformDb().conversations.find(c => c.id === conversationId);
      if (targetConv) {
        const partnerId =
          targetConv.participant1Id === auth.user.id ? targetConv.participant2Id : targetConv.participant1Id;
        publishRealtimeEvent({
          type: 'chat:message',
          targetUserId: partnerId,
          entityId: conversationId,
          payload: { conversationId, messageId, kind: 'offer:updated', agreedPrice: res.agreedPrice },
        });
      }
      return NextResponse.json({
        success: true,
        agreedPrice: res.agreedPrice,
        offerHistory: res.offerHistory,
      });
    }

    if (body.action === 'extendOffer') {
      const { conversationId, messageId } = body;
      const res = mutatePlatformDb<{
        ok: boolean;
        status: number;
        error?: string;
        offerExpiresAt?: string;
        offerHistory?: ReturnType<typeof buildOfferHistory>;
      }>(db => {
        const conv = db.conversations.find(c => c.id === conversationId);
        if (!conv) return { ok: false, status: 404, error: 'Conversation not found.' };
        const listing = conv.listingId ? db.listings.find(l => l.id === conv.listingId) : undefined;
        const isSeller =
          auth.user.role === 'ADMIN' ||
          listing?.sellerId === auth.user.id ||
          (conv.participant2Id === auth.user.id && conv.participant2Role === 'SELLER');
        if (!isSeller) {
          return { ok: false, status: 403, error: 'Only the seller can extend offer expiry.' };
        }
        const msg = (db.messages[conversationId] || []).find(m => m.id === messageId);
        if (!msg || !msg.offerAmount) {
          return { ok: false, status: 404, error: 'Offer not found.' };
        }
        if (msg.offerStatus === 'ACCEPTED' || msg.offerStatus === 'DECLINED') {
          return { ok: false, status: 409, error: 'Only pending or expired offers can be extended.' };
        }
        const nextExpiry = new Date(Date.now() + OFFER_EXPIRY_MS).toISOString();
        msg.offerExpiresAt = nextExpiry;
        msg.offerStatus = 'PENDING';
        msg.offerExtendedCount = (msg.offerExtendedCount || 0) + 1;
        pushActivity(
          conv,
          {
            actorId: auth.user.id,
            actorName: auth.user.fullName,
            action: 'OFFER_EXTENDED',
            detail: `${auth.user.fullName} extended expiry for ₹${Number(msg.offerAmount).toLocaleString('en-IN')} by 24 hours`,
          },
          nowIso
        );
        return {
          ok: true,
          status: 200,
          offerExpiresAt: nextExpiry,
          offerHistory: buildOfferHistory(db, conversationId),
        };
      });

      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: res.status });
      await flushPlatformDbToCloud();
      const extConv = readPlatformDb().conversations.find(c => c.id === conversationId);
      if (extConv) {
        const partnerId =
          extConv.participant1Id === auth.user.id ? extConv.participant2Id : extConv.participant1Id;
        publishRealtimeEvent({
          type: 'chat:message',
          targetUserId: partnerId,
          entityId: conversationId,
          payload: { conversationId, messageId, kind: 'offer:extended', offerExpiresAt: res.offerExpiresAt },
        });
      }
      return NextResponse.json({
        success: true,
        offerExpiresAt: res.offerExpiresAt,
        offerHistory: res.offerHistory,
      });
    }

    return NextResponse.json({ success: false, error: 'Unsupported chat action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const { conversationId, action } = body;

    const updated = mutatePlatformDb(db => {
      const conv = db.conversations.find(c => c.id === conversationId);
      if (!conv) return null;
      if (conv.participant1Id !== auth.user.id && conv.participant2Id !== auth.user.id) return null;

      if (action === 'markRead') {
        conv.unreadBy[auth.user.id] = 0;
        const msgs = db.messages[conversationId] || [];
        msgs.forEach(m => {
          if (m.senderId !== auth.user.id) m.isRead = true;
        });
      } else if (action === 'block') {
        if (!conv.blockedByIds.includes(auth.user.id)) conv.blockedByIds.push(auth.user.id);
      } else if (action === 'unblock') {
        conv.blockedByIds = conv.blockedByIds.filter(id => id !== auth.user.id);
      } else if (action === 'report') {
        if (!conv.reportedByIds.includes(auth.user.id)) conv.reportedByIds.push(auth.user.id);
        db.supportTickets.unshift({
          id: `tkt_chat_${Date.now()}`,
          userId: auth.user.id,
          name: auth.user.fullName,
          email: auth.user.email,
          category: 'SAFETY',
          subject: `Reported chat conversation (${conversationId})`,
          message: String(body.reason || 'User reported suspicious chat behavior.'),
          status: 'OPEN',
          createdAt: new Date().toISOString(),
        });
      }
      return conv;
    });

    if (!updated) {
      return NextResponse.json({ success: false, error: 'Conversation not found.' }, { status: 404 });
    }
    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true, conversation: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
