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
  PlatformListingRecord,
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

type NegotiationQuestionKey =
  | 'AVAILABILITY'
  | 'PRODUCT_DETAILS'
  | 'WARRANTY'
  | 'ORIGINAL_BILL'
  | 'CONDITION'
  | 'DEFECTS'
  | 'ACCESSORIES'
  | 'INSPECTION'
  | 'PRICE'
  | 'FULFILLMENT';

function extractMatchingSentence(text: string | undefined, pattern: RegExp): string | null {
  if (!text) return null;
  const sentences = text
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map(s => s.trim())
    .filter(Boolean);
  for (const s of sentences) {
    if (pattern.test(s)) return s.length > 220 ? `${s.slice(0, 217)}…` : s;
  }
  return null;
}

function formatListingCondition(condition?: string): string {
  switch (condition) {
    case 'BRAND_NEW':
      return 'Brand New';
    case 'LIKE_NEW':
      return 'Like New';
    case 'EXCELLENT':
      return 'Excellent';
    case 'GOOD':
      return 'Good';
    case 'FAIR':
      return 'Fair';
    default:
      return condition ? condition.replace(/_/g, ' ') : '';
  }
}

function formatVehicleLabel(vehicle?: string): string {
  switch (vehicle) {
    case 'TWO_WHEELER':
      return '2-Wheeler Express';
    case 'THREE_WHEELER_AUTO':
      return '3-Wheeler Cargo';
    case 'ELECTRIC_CARGO':
      return 'Electric Cargo';
    case 'TATA_ACE_MINI_TRUCK':
      return 'Tata Ace Mini Truck';
    case 'PICKUP_8FT':
      return '8ft Pickup';
    case 'TEMPO_CLOSED':
      return 'Closed Tempo';
    case 'EICHER_14FT':
      return 'Eicher 14ft Truck';
    default:
      return 'PORTEX Cargo';
  }
}

function detectQuestionKey(content: string, explicitKey?: string): NegotiationQuestionKey | null {
  const validKeys: NegotiationQuestionKey[] = [
    'AVAILABILITY',
    'PRODUCT_DETAILS',
    'WARRANTY',
    'ORIGINAL_BILL',
    'CONDITION',
    'DEFECTS',
    'ACCESSORIES',
    'INSPECTION',
    'PRICE',
    'FULFILLMENT',
  ];
  if (explicitKey && validKeys.includes(explicitKey as NegotiationQuestionKey)) {
    return explicitKey as NegotiationQuestionKey;
  }

  const lower = content.toLowerCase();
  // Match SPECIFIC intents before generic "available" so "Warranty available?" / "Original bill available?" never hit AVAILABILITY
  if (/\bwarrant(y|ies)\b|\bguarantee\b|\bapplecare\b/.test(lower)) return 'WARRANTY';
  if (/\b(original\s+)?bill\b|\binvoice\b|\breceipt\b/.test(lower)) return 'ORIGINAL_BILL';
  if (/\bdefect|\brepair|\bdamage|\bscratch|\bdent|\bcrack|\bissue|\bfault/.test(lower)) return 'DEFECTS';
  if (/\baccessor|\bbox\b|\bcharger|\bcable|\bmanual|\bincluded/.test(lower)) return 'ACCESSORIES';
  if (/\bcondition\b/.test(lower)) return 'CONDITION';
  if (/\binspect|\bpickup\s+arrangement|\bpick\s*up\s+details|\bvisit|\bsee\s+it/.test(lower)) return 'INSPECTION';
  if (/\bproduct\s+details\b|\bshare\s+details\b|\bspec|\bmore\s+details/.test(lower)) return 'PRODUCT_DETAILS';
  if (/\bnegotiate\b|\bprice\b|\bdiscount\b|\bbest\s+rate|\bfinal\s+price|\bcost\b/.test(lower)) return 'PRICE';
  if (/\bself\s+pickup\b|\bportex\s+delivery\b|\bcargo\s+delivery\b/.test(lower)) return 'FULFILLMENT';
  if (/\bavailable\b|\bstill\s+for\s+sale\b|\bin\s+stock\b/.test(lower)) return 'AVAILABILITY';
  return null;
}

function buildAutoReply(
  conv: PlatformConversationRecord,
  listing: PlatformListingRecord | undefined,
  content: string,
  offerAmount?: number,
  explicitQuestionKey?: string
): string {
  const item = listing?.title || conv.listingTitle || 'this item';
  const price = listing?.price ?? conv.listingPrice ?? 0;

  if (offerAmount) {
    return price
      ? `Your offer of ₹${Number(offerAmount).toLocaleString('en-IN')} for ${item} (listed ₹${price.toLocaleString('en-IN')}) has been sent to the seller. Please wait for the seller to accept, reject, or send a counteroffer.`
      : `Your offer of ₹${Number(offerAmount).toLocaleString('en-IN')} for ${item} has been sent to the seller. Please wait for the seller to respond.`;
  }

  const key = detectQuestionKey(content, explicitQuestionKey);
  const desc = (listing?.description || '').trim();

  switch (key) {
    case 'AVAILABILITY': {
      if (!listing) {
        return `Availability for ${item} needs to be confirmed by the seller.`;
      }
      if (listing.status === 'ACTIVE') {
        const city = listing.location?.city ? ` in ${listing.location.city}` : '';
        return `Yes, ${item} is currently listed as available${city}. Please wait for the seller to confirm final handover timing.`;
      }
      if (listing.status === 'RESERVED') {
        return `${item} is currently marked as reserved. Please wait for the seller to confirm if it becomes available again.`;
      }
      if (listing.status === 'SOLD') {
        return `${item} is currently marked as sold and is no longer available.`;
      }
      return `${item} is not currently listed as active (${listing.status.replace(/_/g, ' ').toLowerCase()}). The seller needs to confirm availability.`;
    }

    case 'WARRANTY': {
      const warrantyInfo = extractMatchingSentence(
        desc,
        /\bwarrant(y|ies)\b|\bguarantee\b|\bapplecare\b/i
      );
      if (warrantyInfo) {
        return `According to the listing description: "${warrantyInfo}" Please confirm any remaining warranty terms directly with the seller.`;
      }
      return 'Warranty information has not been provided by the seller.';
    }

    case 'ORIGINAL_BILL': {
      const billInfo = extractMatchingSentence(
        desc,
        /\b(original\s+)?(bill|invoice|receipt|tax\s+invoice)\b/i
      );
      if (billInfo) {
        return `According to the listing description: "${billInfo}" Please verify the document with the seller during inspection.`;
      }
      return 'Original bill/invoice details have not been provided by the seller. The seller needs to confirm whether an original bill is available.';
    }

    case 'CONDITION': {
      if (!listing) {
        return `Condition details for ${item} are not available right now. The seller needs to confirm them.`;
      }
      const condLabel = formatListingCondition(listing.condition);
      const snippet = desc ? (desc.length > 180 ? `${desc.slice(0, 177)}…` : desc) : '';
      return snippet
        ? `${item} is listed as ${condLabel}. Seller description: "${snippet}"`
        : `${item} is listed as ${condLabel}. No extra condition notes were added; please ask the seller to confirm any finer details.`;
    }

    case 'DEFECTS': {
      const defectInfo = extractMatchingSentence(
        desc,
        /\b(defect|repair|scratch|dent|crack|damage|broken|fault|issue|replace|battery\s+health)\b/i
      );
      if (defectInfo) {
        return `From the listing description: "${defectInfo}" Please ask the seller to confirm if there are any other defects or repairs.`;
      }
      return 'Defect and repair details have not been provided by the seller. The seller needs to confirm this before purchase.';
    }

    case 'ACCESSORIES': {
      const accInfo = extractMatchingSentence(
        desc,
        /\b(accessor(y|ies)|charger|cable|adapter|box|manual|case|strap|remote|stand|bag|cover|earphones|controller)\b/i
      );
      if (accInfo) {
        return `From the listing description: "${accInfo}" Please confirm the full list of included items with the seller.`;
      }
      return 'Included accessories have not been listed by the seller. The seller needs to confirm what comes with the item.';
    }

    case 'INSPECTION': {
      if (!listing) {
        return `Inspection and pickup arrangements for ${item} need to be confirmed by the seller.`;
      }
      const locParts = [listing.location?.address, listing.location?.city].filter(Boolean);
      const locText = locParts.length > 0 ? locParts.join(', ') : 'the seller’s listed location';
      const deliveryText = listing.eligibleForDelivery
        ? `PORTEX Cargo Delivery (${formatVehicleLabel(listing.recommendedVehicle)}) is also enabled after the price is locked.`
        : 'Delivery eligibility needs to be confirmed by the seller.';
      return `Self Pickup and handover inspection can be coordinated at ${locText} once the seller confirms a slot. ${deliveryText}`;
    }

    case 'PRODUCT_DETAILS': {
      if (!listing) {
        return `Listing details for ${item} are currently unavailable. Please wait for the seller to share them.`;
      }
      const details: string[] = [
        `${listing.title}`,
        `Condition: ${formatListingCondition(listing.condition)}`,
        `Listed Price: ₹${listing.price.toLocaleString('en-IN')}`,
      ];
      if (listing.weightKg) details.push(`Weight: ${listing.weightKg} kg`);
      if (listing.dimensions) details.push(`Dimensions: ${listing.dimensions}`);
      if (listing.location?.city) details.push(`Location: ${listing.location.city}`);
      const snippet = desc ? (desc.length > 140 ? ` — "${desc.slice(0, 137)}…"` : ` — "${desc}"`) : '';
      return `Listing summary: ${details.join(' · ')}${snippet}. For warranty, bill, or accessory details, select a verification question or wait for the seller.`;
    }

    case 'PRICE': {
      return price
        ? `${item} is currently listed at ₹${price.toLocaleString('en-IN')}. Please use the "Make an offer" option below to submit your numerical price offer for the seller to review.`
        : `Please use the "Make an offer" option below to submit your numerical price offer for the seller to review.`;
    }

    case 'FULFILLMENT': {
      const deliveryText =
        listing?.eligibleForDelivery === false
          ? 'PORTEX delivery eligibility needs seller confirmation.'
          : 'You can compare Self Pickup (₹0) and PORTEX Cargo Delivery charges in the Summary tab.';
      return `Handover preference noted for ${item}. ${deliveryText} The seller will confirm the final arrangement.`;
    }

    default:
      return `Thanks for your message about ${item}. That detail is not listed, so the seller needs to confirm it directly.`;
  }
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
        conversationId: convId,
        dedupeKey: `chat_conv_${convId}_start`,
        actionUrl: `/chat?conv=${encodeURIComponent(convId)}`,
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

        // Auto-reply helper ONLY for buyer messages while within free allowance and not yet unlocked
        let autoReply: PlatformMessageRecord | undefined;
        const convListing = conv.listingId
          ? db.listings.find(l => l.id === conv.listingId)
          : undefined;
        const senderIsSeller = Boolean(
          (convListing && auth.user.id === convListing.sellerId) ||
            (conv.participant2Id === auth.user.id && conv.participant2Role === 'SELLER')
        );
        if (!senderIsSeller && usage.used < CHAT_FREE_MESSAGES && !isUnlocked) {
          const partner =
            conv.participant1Id === recipientId ? conv.participant1Name : conv.participant2Name;
          const partnerUser = db.users.find(u => u.id === recipientId);
          autoReply = {
            id: `msg_${Date.now()}_auto_${Math.random().toString(36).slice(2, 5)}`,
            conversationId,
            senderId: recipientId,
            senderName: partnerUser?.fullName || partner,
            content: buildAutoReply(
              conv,
              convListing,
              msg.content,
              msg.offerAmount,
              body.questionKey ? String(body.questionKey) : undefined
            ),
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

      if (res.recipientId && res.recipientId !== auth.user.id) {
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
          conversationId,
          dedupeKey: `chat_msg_${res.msg.id}`,
          actionUrl: `/chat?conv=${encodeURIComponent(conversationId)}`,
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
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const { conversationId, action } = body;

    const updated = mutatePlatformDb(db => {
      const conv = db.conversations.find(c => c.id === conversationId);
      if (!conv) return null;
      const lst = conv.listingId ? db.listings.find(l => l.id === conv.listingId) : undefined;
      const isParticipant =
        conv.participant1Id === auth.user.id ||
        conv.participant2Id === auth.user.id ||
        lst?.sellerId === auth.user.id ||
        auth.user.role === 'ADMIN';
      if (!isParticipant) return null;

      if (action === 'markRead') {
        if (!conv.unreadBy) conv.unreadBy = {};
        conv.unreadBy[auth.user.id] = 0;
        const msgs = db.messages[conversationId] || [];
        msgs.forEach(m => {
          if (m.senderId !== auth.user.id) m.isRead = true;
        });
        // Mark matching chat notifications for this exact conversation as read
        db.notifications.forEach(n => {
          if (n.userId !== auth.user.id || n.isRead) return;
          const matchesConv =
            n.conversationId === conversationId ||
            (n.actionUrl && n.actionUrl.includes(`conv=${encodeURIComponent(conversationId)}`)) ||
            (n.actionUrl && n.actionUrl.includes(`conv=${conversationId}`));
          if (matchesConv) {
            n.isRead = true;
          }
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
    if (action === 'markRead') {
      publishRealtimeEvent({
        type: 'notification:new',
        targetUserId: auth.user.id,
        entityId: conversationId,
        payload: { conversationId, kind: 'notifications:read' },
      });
    }
    return NextResponse.json({ success: true, conversation: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
