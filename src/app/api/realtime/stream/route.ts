import { getAuthContext } from '@/lib/server/authService';
import { getRealtimeHub, type RealtimeEvent } from '@/lib/server/realtimeHub';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const deliveryId = searchParams.get('deliveryId') || undefined;
  const queryToken = searchParams.get('token')?.trim();
  const effectiveRequest =
    queryToken && !request.headers.get('authorization')
      ? new Request(request.url, {
          headers: {
            ...Object.fromEntries(request.headers.entries()),
            Authorization: `Bearer ${queryToken}`,
          },
        })
      : request;
  const auth = await getAuthContext(effectiveRequest);
  const viewerId = auth?.user.id;
  const viewerRole = auth?.user.role;

  const encoder = new TextEncoder();
  let cleanup: (() => void) | undefined;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // stream closed
        }
      };

      try {
        controller.enqueue(encoder.encode('retry: 2500\n\n'));
      } catch {}

      send('connected', {
        ok: true,
        userId: viewerId || null,
        role: viewerRole || null,
        deliveryId: deliveryId || null,
        timestamp: new Date().toISOString(),
      });

      const hub = getRealtimeHub();
      const onEvent = (evt: RealtimeEvent) => {
        if (deliveryId && evt.entityId === deliveryId) {
          send(evt.type, evt);
          return;
        }
        if (viewerId && evt.targetUserId === viewerId) {
          send(evt.type, evt);
          return;
        }
        if (viewerRole === 'DRIVER' && (evt.type === 'delivery:update' || evt.type === 'dispatch:offer')) {
          send(evt.type, evt);
          return;
        }
        if (viewerRole === 'ADMIN') {
          send(evt.type, evt);
        }
      };

      hub.on('event', onEvent);

      const heartbeat = setInterval(() => {
        send('ping', { ts: Date.now() });
      }, 20000);

      const closeTimer = setTimeout(() => {
        cleanup?.();
        try {
          controller.close();
        } catch {}
      }, 45000);

      cleanup = () => {
        clearInterval(heartbeat);
        clearTimeout(closeTimer);
        hub.off('event', onEvent);
      };
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
