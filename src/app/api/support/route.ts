import { NextResponse } from 'next/server';
import { getAuthContext, requireUser } from '@/lib/server/authService';
import { processRefund, releaseOrderEscrowSettlement } from '@/lib/server/paymentService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = readPlatformDb();
  const isAdmin = auth.user.role === 'ADMIN';

  const tickets = isAdmin
    ? db.supportTickets
    : db.supportTickets.filter(t => t.userId === auth.user.id);
  const disputes = isAdmin
    ? db.disputes
    : db.disputes.filter(d => d.raisedById === auth.user.id);

  return NextResponse.json({ success: true, tickets, disputes });
}

export async function POST(request: Request) {
  try {
    await syncPlatformDbFromCloud();
    const auth = await getAuthContext(request);
    const body = await request.json();

    const name = String(body.name || auth?.user.fullName || '').trim();
    const email = String(body.email || auth?.user.email || '').trim();
    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim();

    if (!name || !email || !subject || !message) {
      return NextResponse.json(
        { success: false, error: 'Name, email, subject, and message are required.' },
        { status: 400 }
      );
    }

    const ticket = mutatePlatformDb(db => {
      const rec = {
        id: `TKT-${Math.floor(10000 + Math.random() * 89999)}`,
        userId: auth?.user.id,
        name,
        email,
        phone: body.phone ? String(body.phone) : auth?.user.phone,
        category: (body.category || 'LOGISTICS') as
          | 'LOGISTICS'
          | 'PAYMENT'
          | 'MARKETPLACE'
          | 'GRIEVANCE'
          | 'SAFETY',
        subject,
        message,
        refCode: body.refCode ? String(body.refCode) : undefined,
        status: 'OPEN' as const,
        createdAt: new Date().toISOString(),
      };
      db.supportTickets.unshift(rec);
      return rec;
    });

    await flushPlatformDbToCloud();
    return NextResponse.json({ success: true, ticket }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request, ['ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();

    if (body.disputeId) {
      const res = mutatePlatformDb<{ ok: boolean; error?: string; dispute?: any }>(db => {
        const dsp = db.disputes.find(d => d.id === body.disputeId);
        if (!dsp) return { ok: false, error: 'Dispute not found.' };

        dsp.status = body.status || 'RESOLVED_RELEASE';
        dsp.resolution = String(body.resolution || 'Reviewed by Operations Compliance Team.');
        dsp.updatedAt = new Date().toISOString();
        return { ok: true, dispute: dsp };
      });

      if (!res.ok || !res.dispute) {
        return NextResponse.json({ success: false, error: res.error }, { status: 404 });
      }

      if (body.status === 'RESOLVED_REFUND' && res.dispute.orderId) {
        const ord = readPlatformDb().orders.find(o => o.id === res.dispute.orderId);
        if (ord?.paymentId) {
          processRefund({ paymentId: ord.paymentId, reason: res.dispute.resolution || 'Dispute refund' });
        }
      } else if (body.status === 'RESOLVED_RELEASE' && res.dispute.orderId) {
        releaseOrderEscrowSettlement(res.dispute.orderId);
      }

      return NextResponse.json({ success: true, dispute: res.dispute });
    }

    if (body.ticketId) {
      const updated = mutatePlatformDb(db => {
        const t = db.supportTickets.find(x => x.id === body.ticketId);
        if (!t) return null;
        if (body.status) t.status = body.status;
        if (body.adminReply) t.adminReply = String(body.adminReply);
        return t;
      });
      if (!updated) return NextResponse.json({ success: false, error: 'Ticket not found.' }, { status: 404 });
      return NextResponse.json({ success: true, ticket: updated });
    }

    return NextResponse.json({ success: false, error: 'disputeId or ticketId required.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
