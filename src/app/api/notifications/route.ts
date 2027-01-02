import { NextResponse } from 'next/server';
import { getAuthContext, requireUser } from '@/lib/server/authService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

function extractConvIdFromActionUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const match = url.match(/[?&]conv=([^&#]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth?.user) {
    return NextResponse.json({ success: true, notifications: [], unreadCount: 0, authenticated: false });
  }

  const db = await syncPlatformDbFromCloud();
  const list = db.notifications
    .filter(n => n.userId === auth.user.id)
    .map(n => {
      const convId = n.conversationId || extractConvIdFromActionUrl(n.actionUrl);
      const actionUrl =
        convId && (!n.actionUrl || n.actionUrl === '/chat' || n.actionUrl === '/negotiations')
          ? `/chat?conv=${encodeURIComponent(convId)}`
          : n.actionUrl;
      return convId ? { ...n, conversationId: convId, actionUrl } : n;
    });
  const unreadCount = list.filter(n => !n.isRead).length;

  return NextResponse.json({ success: true, notifications: list, unreadCount, authenticated: true });
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const targetConvId = body.conversationId ? String(body.conversationId).trim() : undefined;
    const targetId = body.id ? String(body.id).trim() : undefined;
    const markAll = Boolean(body.markAll);

    if (!markAll && !targetId && !targetConvId) {
      return NextResponse.json(
        { success: false, error: 'Provide id, conversationId, or markAll.' },
        { status: 400 }
      );
    }

    mutatePlatformDb(db => {
      db.notifications.forEach(n => {
        if (n.userId !== auth.user.id) return;
        const nConvId = n.conversationId || extractConvIdFromActionUrl(n.actionUrl);
        if (markAll || (targetId && n.id === targetId) || (targetConvId && nConvId === targetConvId)) {
          n.isRead = true;
        }
      });
    });

    await flushPlatformDbToCloud();

    const db = readPlatformDb();
    const list = db.notifications
      .filter(n => n.userId === auth.user.id)
      .map(n => {
        const convId = n.conversationId || extractConvIdFromActionUrl(n.actionUrl);
        const actionUrl =
          convId && (!n.actionUrl || n.actionUrl === '/chat' || n.actionUrl === '/negotiations')
            ? `/chat?conv=${encodeURIComponent(convId)}`
            : n.actionUrl;
        return convId ? { ...n, conversationId: convId, actionUrl } : n;
      });
    const unreadCount = list.filter(n => !n.isRead).length;

    return NextResponse.json({ success: true, notifications: list, unreadCount });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
