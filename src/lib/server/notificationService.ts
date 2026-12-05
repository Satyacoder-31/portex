import { mutatePlatformDb, readPlatformDb } from './platformStore';
import type { PlatformNotificationRecord } from './platformTypes';
import { publishRealtimeEvent } from './realtimeHub';

export interface SendNotificationInput {
  userId: string;
  title: string;
  message: string;
  type: string;
  actionUrl?: string;
  channels?: Array<'IN_APP' | 'SMS' | 'EMAIL' | 'PUSH' | 'WHATSAPP'>;
}

export function sendPlatformNotification(input: SendNotificationInput): PlatformNotificationRecord[] {
  const db = readPlatformDb();
  const user = db.users.find(u => u.id === input.userId);
  const channels = input.channels || ['IN_APP'];
  const createdRecords: PlatformNotificationRecord[] = [];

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

      const isExternalDelivered =
        ch === 'IN_APP' ||
        (ch === 'SMS' && hasSmsKey) ||
        (ch === 'EMAIL' && hasEmailKey) ||
        (ch === 'WHATSAPP' && hasWhatsappKey);

      const rec: PlatformNotificationRecord = {
        id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: input.userId,
        title: input.title,
        message: input.message,
        channel: ch,
        type: input.type,
        actionUrl: input.actionUrl,
        isRead: false,
        providerStatus: isExternalDelivered ? 'DELIVERED' : 'SANDBOX_LOGGED',
        createdAt: new Date().toISOString(),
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
      payload: createdRecords[0],
    });
  }

  return createdRecords;
}
