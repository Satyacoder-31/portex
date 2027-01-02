import { mutatePlatformDb, readPlatformDb } from './platformStore';
import type { PlatformNotificationRecord } from './platformTypes';
import { publishRealtimeEvent } from './realtimeHub';

export interface SendNotificationInput {
  userId: string;
  title: string;
  message: string;
  type: string;
  actionUrl?: string;
  conversationId?: string;
  dedupeKey?: string;
  channels?: Array<'IN_APP' | 'SMS' | 'EMAIL' | 'PUSH' | 'WHATSAPP'>;
}

const DEDUPE_WINDOW_MS = 60 * 1000;

export function sendPlatformNotification(input: SendNotificationInput): PlatformNotificationRecord[] {
  const db = readPlatformDb();
  const user = db.users.find(u => u.id === input.userId);
  const channels = input.channels || ['IN_APP'];
  const createdRecords: PlatformNotificationRecord[] = [];
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const hasSmsKey = Boolean(process.env.TWILIO_ACCOUNT_SID || process.env.MSG91_AUTH_KEY);
  const hasEmailKey = Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
  const hasWhatsappKey = Boolean(process.env.WHATSAPP_CLOUD_TOKEN || process.env.TWILIO_WHATSAPP_FROM);

  mutatePlatformDb(mutDb => {
    for (const ch of channels) {
      // Respect user notification preferences for external channels
      if (ch === 'SMS' && user && !user.notifPrefs.sms) continue;
      if (ch === 'EMAIL' && user && !user.notifPrefs.email) continue;
      if (ch === 'PUSH' && user && !user.notifPrefs.push) continue;
      if (ch === 'WHATSAPP' && user && !user.notifPrefs.whatsapp) continue;

      // Prevent duplicate notifications for the same event or identical unread chat alert
      if (input.dedupeKey) {
        const dup = mutDb.notifications.find(
          n =>
            n.userId === input.userId &&
            n.channel === ch &&
            n.dedupeKey === input.dedupeKey
        );
        if (dup) {
          dup.title = input.title;
          dup.message = input.message;
          dup.actionUrl = input.actionUrl || dup.actionUrl;
          dup.conversationId = input.conversationId || dup.conversationId;
          dup.isRead = false;
          dup.createdAt = nowIso;
          continue;
        }
      } else if (input.type === 'CHAT' && input.conversationId) {
        const recentDup = mutDb.notifications.find(
          n =>
            n.userId === input.userId &&
            n.channel === ch &&
            n.type === 'CHAT' &&
            !n.isRead &&
            n.conversationId === input.conversationId &&
            n.title === input.title &&
            n.message === input.message &&
            nowMs - Date.parse(n.createdAt) <= DEDUPE_WINDOW_MS
        );
        if (recentDup) {
          continue;
        }
      }

      const isExternalDelivered =
        ch === 'IN_APP' ||
        (ch === 'SMS' && hasSmsKey) ||
        (ch === 'EMAIL' && hasEmailKey) ||
        (ch === 'WHATSAPP' && hasWhatsappKey);

      const rec: PlatformNotificationRecord = {
        id: `ntf_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
        userId: input.userId,
        title: input.title,
        message: input.message,
        channel: ch,
        type: input.type,
        actionUrl: input.actionUrl,
        conversationId: input.conversationId,
        dedupeKey: input.dedupeKey,
        isRead: false,
        providerStatus: isExternalDelivered ? 'DELIVERED' : 'SANDBOX_LOGGED',
        createdAt: nowIso,
      };
      mutDb.notifications.unshift(rec);
      createdRecords.push(rec);
    }
    mutDb.notifications = mutDb.notifications.slice(0, 600);
  });

  if (createdRecords.length > 0) {
    publishRealtimeEvent({
      type: 'notification:new',
      targetUserId: input.userId,
      entityId: input.conversationId,
      payload: createdRecords[0],
    });
  }

  return createdRecords;
}
