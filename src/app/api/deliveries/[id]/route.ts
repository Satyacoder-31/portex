import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = await syncPlatformDbFromCloud();
  const del = db.deliveries.find(d => d.id === id || d.trackingNumber === id);

  if (!del) {
    return NextResponse.json({ success: false, error: 'Delivery booking not found.' }, { status: 404 });
  }

  const auth = await getAuthContext(request);
  return NextResponse.json({
    success: true,
    delivery: sanitizeDeliveryForViewer(del, auth?.user || null),
  });
}
