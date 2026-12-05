import { EventEmitter } from 'events';

export interface RealtimeEvent {
  type:
    | 'delivery:update'
    | 'driver:location'
    | 'dispatch:offer'
    | 'chat:message'
    | 'notification:new';
  targetUserId?: string;
  targetRole?: string;
  entityId?: string;
  payload: unknown;
  timestamp: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __portex_realtime_hub: EventEmitter | undefined;
}

export function getRealtimeHub(): EventEmitter {
  if (!globalThis.__portex_realtime_hub) {
    const hub = new EventEmitter();
    hub.setMaxListeners(200);
    globalThis.__portex_realtime_hub = hub;
  }
  return globalThis.__portex_realtime_hub;
}

export function publishRealtimeEvent(event: Omit<RealtimeEvent, 'timestamp'>): void {
  const hub = getRealtimeHub();
  hub.emit('event', {
    ...event,
    timestamp: new Date().toISOString(),
  } satisfies RealtimeEvent);
}
