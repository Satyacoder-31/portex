import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { maskPhoneNumber } from '@/lib/server/cryptoUtils';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb } from '@/lib/server/platformStore';
import type {
  PlatformConversationRecord,
  PlatformMessageRecord,
} from '@/lib/server/platformTypes';
import { publishRealtimeEvent } from '@/lib/server/realtimeHub';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = readPlatformDb();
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

  return NextResponse.json({
    success: true,
    conversations,
    messages: messagesByConv,
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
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
        return NextResponse.json({
          success: true,
          conversation: existing,
          messages: readPlatformDb().messages[existing.id] || [],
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

      return NextResponse.json({ success: true, conversation: conv, messages: msgs }, { status: 201 });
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
        msg?: PlatformMessageRecord;
        recipientId?: string;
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

        return { ok: true, status: 201, msg, recipientId };
      });

      if (!res.ok || !res.msg) {
        return NextResponse.json({ success: false, error: res.error }, { status: res.status });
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
      return NextResponse.json({ success: true, message: res.msg }, { status: 201 });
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
