import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/authService';
import { sanitizeDeliveryForViewer } from '@/lib/server/deliverySecurity';
import { findEligibleVehicleForDriver } from '@/lib/server/dispatchEngine';
import { syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import { CLAIMABLE_DELIVERY_STATUSES } from '@/lib/utils/deliveryStatus';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const db = await syncPlatformDbFromCloud();
  const del = db.deliveries.find(d => d.id === id || d.trackingNumber === id);

  if (!del) {
    return NextResponse.json({ success: false, error: 'Delivery booking not found.' }, { status: 404 });
  }

  const viewer = auth.user;
  const isAdmin = viewer.role === 'ADMIN';
  const isCustomer = del.customerId === viewer.id;
  const isAssignedDriver = del.driverId === viewer.id;
  const isLinkedSeller = Boolean(
    del.linkedOrderId && db.orders.some(o => o.id === del.linkedOrderId && o.sellerId === viewer.id)
  );
  const isEligibleDriverForClaim = (() => {
    if (viewer.role !== 'DRIVER' || del.driverId || !CLAIMABLE_DELIVERY_STATUSES.has(del.status)) {
      return false;
    }
    const drv = db.drivers.find(d => d.userId === viewer.id);
    return Boolean(
      drv && drv.kycStatus === 'APPROVED' && drv.isOnline && drv.isOnDuty && findEligibleVehicleForDriver(drv, del)
    );
  })();

  if (!isAdmin && !isCustomer && !isAssignedDriver && !isLinkedSeller && !isEligibleDriverForClaim) {
    return NextResponse.json(
      { success: false, error: 'You do not have permission to view this delivery.' },
      { status: 403 }
    );
  }

  return NextResponse.json({
    success: true,
    delivery: sanitizeDeliveryForViewer(del, viewer),
  });
}
