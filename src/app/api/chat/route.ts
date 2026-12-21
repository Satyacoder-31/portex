import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { maskPhoneNumber } from '@/lib/server/cryptoUtils';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud, type PlatformDatabase } from '@/lib/server/platformStore';
import type {
  PlatformConversationRecord,
  PlatformMessageRecord,
  WalletTransactionRecord,
} from '@/lib/server/platformTypes';
import { CHAT_FREE_MESSAGES, CHAT_MESSAGE_PRICE } from '@/lib/utils/wallet';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';

export const dynamic = 'force-dynamic';

function freeUsage(db: PlatformDatabase, conversationId: string, userId: string) {
  const sent = (db.messages[conversationId] || []).filter(
    m => m.senderId === userId && !m.isAutoReply
  ).length;
  return {
    used: sent,
    left: Math.max(0, CHAT_FREE_MESSAGES - sent),
    chargeNext: sent >= CHAT_FREE_MESSAGES,
  };
}

function buildAutoReply(
  conv: PlatformConversationRecord,
  content: string,
  offerAmount?: number
): string {
  const price = conv.listingPrice || 0;
  const item = conv.listingTitle || 'this item';

  if (offerAmount) {
    const counter = price ? Math.round((Number(offerAmount) + price) / 2) : Math.round(Number(offerAmount) * 1.05);
    return `Thanks for offering ₹${Number(offerAmount).toLocaleString('en-IN')}. I can do ₹${counter.toLocaleString('en-IN')} if you can close today.`;
  }

  const replies = [
    `Hi! ${item} is still available. What price are you thinking?`,
    price
      ? `For a quick deal I can do ₹${Math.round(price * 0.95).toLocaleString('en-IN')}. Let me know.`
      : 'I can offer a small discount for a quick deal.',
    'The item is exactly in the condition listed. Would you prefer self-pickup or courier?',
    'I am open to a reasonable offer — share your best price.',
    'If you collect it yourself today, I can include a small discount.',
    'I can hold it for you today if we agree on the price.',
  ];
  const seed = content.length + (conv.listingTitle?.length || 0);
  return replies[seed % replies.length];
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  const isAdmin = auth.user.role === 'ADMIN';

  const conversations = db.conversations
    .filter(
      c =>
        isAdmin ||
        c.participant1Id === auth.user.id ||
        c.participant2Id === auth.user.id
    )
    .map(c => {
      const otherId = c.participant1Id === auth.user.id ? c.participant2Id : c.participant1Id;
      const otherUser = db.users.find(u => u.id === otherId);
      return {
        ...c,
        maskedPartnerPhone: maskPhoneNumber(otherUser?.phone),
      };
    });

  const messagesByConv: Record<string, PlatformMessageRecord[]> = {};
  for (const conv of conversations) {
    messagesByConv[conv.id] = db.messages[conv.id] || [];
  }

  const walletBalance = db.users.find(u => u.id === auth.user.id)?.walletBalance || 0;
  const negotiations: Record<string, { used: number; left: number; chargeNext: boolean }> = {};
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
      const contactId = String(body.contactId || 'usr_seller_02');
      const existing = readPlatformDb().conversations.find(
        c =>
          ((c.participant1Id === auth.user.id && c.participant2Id === contactId) ||
            (c.participant2Id === auth.user.id && c.participant1Id === contactId)) &&
          (!body.listingId || c.listingId === body.listingId) &&
          (!body.deliveryId || c.deliveryId === body.deliveryId)
      );
      if (existing) {
        const existingDb = readPlatformDb();
        return NextResponse.json({
          success: true,
          conversation: existing,
          messages: existingDb.messages[existing.id] || [],
          walletBalance: existingDb.users.find(u => u.id === auth.user.id)?.walletBalance || 0,
          chat: {
            freeMessages: CHAT_FREE_MESSAGES,
            pricePerMessage: CHAT_MESSAGE_PRICE,
          },
          negotiation: freeUsage(existingDb, existing.id, auth.user.id),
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
          isRead: false,
          createdAt: nowIso,
        });
      }

      mutatePlatformDb(db => {
        db.conversations.unshift(conv);
        db.messages[convId] = msgs;
      });
      await flushPlatformDbToCloud();

      const fresh = readPlatformDb();
      return NextResponse.json(
        {
          success: true,
          conversation: conv,
          messages: msgs,
          walletBalance: fresh.users.find(u => u.id === auth.user.id)?.walletBalance || 0,
          chat: {
            freeMessages: CHAT_FREE_MESSAGES,
            pricePerMessage: CHAT_MESSAGE_PRICE,
          },
          negotiation: freeUsage(fresh, convId, auth.user.id),
        },
        { status: 201 }
      );
    }

    if (body.action === 'sendMessage' || !body.action) {
      const conversationId = String(body.conversationId || '');
      const content = String(body.content || '').trim();
      if (!conversationId || (!content && !body.imageUrl)) {
        return NextResponse.json({ success: false, error: 'conversationId and content required.' }, { status: 400 });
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
        walletBalance?: number;
      }>(db => {
        const conv = db.conversations.find(c => c.id === conversationId);
        if (!conv) return { ok: false, status: 404, error: 'Conversation not found.' };

        const isParticipant =
          conv.participant1Id === auth.user.id ||
          conv.participant2Id === auth.user.id ||
          auth.user.role === 'ADMIN';
        if (!isParticipant) return { ok: false, status: 403, error: 'Forbidden.' };

        if (conv.blockedByIds.length > 0) {
          return { ok: false, status: 403, error: 'Conversation is blocked.' };
        }

        const recipientId =
          conv.participant1Id === auth.user.id ? conv.participant2Id : conv.participant1Id;
        const usage = freeUsage(db, conversationId, auth.user.id);
        const user = db.users.find(u => u.id === auth.user.id);

        let charged = 0;
        if (usage.chargeNext) {
          if (!user || user.walletBalance < CHAT_MESSAGE_PRICE) {
            return {
              ok: false,
              status: 402,
              code: 'INSUFFICIENT_WALLET',
              price: CHAT_MESSAGE_PRICE,
              walletBalance: user?.walletBalance || 0,
              error: `Your ${CHAT_FREE_MESSAGES} free negotiation messages are used. Add ₹${CHAT_MESSAGE_PRICE} to your wallet to continue chatting.`,
            };
          }
          user.walletBalance = Math.round((user.walletBalance - CHAT_MESSAGE_PRICE) * 100) / 100;
          charged = CHAT_MESSAGE_PRICE;
          const tx: WalletTransactionRecord = {
            id: `wtx_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            userId: user.id,
            amount: -CHAT_MESSAGE_PRICE,
            type: 'CHAT',
            description: `Paid negotiation message · ${conv.listingTitle || 'chat'}`,
            balanceAfter: user.walletBalance,
            referenceId: conversationId,
            createdAt: nowIso,
          };
          db.walletTransactions.unshift(tx);
        }

        const msg: PlatformMessageRecord = {
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          conversationId,
          senderId: auth.user.id,
          senderName: auth.user.fullName,
          content: content || 'Sent an attachment',
          imageUrl: body.imageUrl ? String(body.imageUrl) : undefined,
          offerAmount: body.offerAmount ? Number(body.offerAmount) : undefined,
          offerStatus: body.offerAmount ? 'PENDING' : undefined,
          isRead: false,
          createdAt: nowIso,
        };

        if (!db.messages[conversationId]) db.messages[conversationId] = [];
        db.messages[conversationId].push(msg);
        conv.lastMessage = msg.content;
        conv.updatedAt = nowIso;
        conv.unreadBy[recipientId] = (conv.unreadBy[recipientId] || 0) + 1;

        // The first 10 messages per side are answered automatically so buyers and
        // sellers can negotiate without both being online.
        let autoReply: PlatformMessageRecord | undefined;
        if (!usage.chargeNext) {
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
          walletBalance: user?.walletBalance ?? 0,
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
          actionUrl: '/chat',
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
          walletBalance: res.walletBalance,
          chat: {
            freeMessages: CHAT_FREE_MESSAGES,
            pricePerMessage: CHAT_MESSAGE_PRICE,
          },
        },
        { status: 201 }
      );
    }

    if (body.action === 'respondOffer') {
      const { conversationId, messageId, status } = body;
      const res = mutatePlatformDb<{ ok: boolean; status: number; error?: string }>(db => {
        const conv = db.conversations.find(c => c.id === conversationId);
        if (!conv) return { ok: false, status: 404, error: 'Conversation not found.' };
        const msgs = db.messages[conversationId] || [];
        const msg = msgs.find(m => m.id === messageId);
        if (!msg) return { ok: false, status: 404, error: 'Offer message not found.' };

        msg.offerStatus = status === 'ACCEPTED' ? 'ACCEPTED' : 'DECLINED';
        if (status === 'ACCEPTED' && conv.listingId) {
          const lst = db.listings.find(l => l.id === conv.listingId);
          if (lst) lst.status = 'RESERVED';
        }
        return { ok: true, status: 200 };
      });

      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: res.status });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true });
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
