import { NextResponse } from 'next/server';
import {
  clearSessionCookies,
  getAuthContext,
  revokeUserSessions,
} from '@/lib/server/authService';
import { flushPlatformDbToCloud, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let allSessions = false;
  try {
    const body = await request.json();
    allSessions = Boolean(body?.allSessions);
  } catch {
    // empty body allowed
  }

  await syncPlatformDbFromCloud();
  const ctx = await getAuthContext(request);
  if (ctx) {
    revokeUserSessions(ctx.user.id, allSessions, ctx.session.id, ctx.session);
    await flushPlatformDbToCloud();
  }

  const res = NextResponse.json({
    success: true,
    revokedAllSessions: allSessions,
  });
  return clearSessionCookies(res);
}
