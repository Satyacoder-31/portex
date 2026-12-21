import { NextResponse } from 'next/server';
import { getAuthContext, requireUser } from '@/lib/server/authService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth?.user) {
    return NextResponse.json({ success: true, notifications: [], unreadCount: 0, authenticated: false });
  }

  const db = await syncPlatformDbFromCloud();
  const list = db.notifications.filter(n => n.userId === auth.user.id);
  const unreadCount = list.filter(n => !n.isRead).length;

  return NextResponse.json({ success: true, notifications: list, unreadCount, authenticated: true });
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    mutatePlatformDb(db => {
      db.notifications.forEach(n => {
        if (n.userId !== auth.user.id) return;
        if (body.markAll || n.id === body.id) {
          n.isRead = true;
        }
      });
    });

    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
