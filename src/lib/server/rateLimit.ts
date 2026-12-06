interface RateLimitBucket {
  timestamps: number[];
}

declare global {
  // eslint-disable-next-line no-var
  var __portex_rate_limits: Map<string, RateLimitBucket> | undefined;
}

function getBucketStore(): Map<string, RateLimitBucket> {
  if (!globalThis.__portex_rate_limits) {
    globalThis.__portex_rate_limits = new Map<string, RateLimitBucket>();
  }
  return globalThis.__portex_rate_limits;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAfterSeconds: number;
}

/**
 * Sliding-window in-memory rate limiter suitable for API routes and tests.
 */
export function checkRateLimit(
  key: string,
  limit = 60,
  windowMs = 60_000
): RateLimitResult {
  const now = Date.now();
  const store = getBucketStore();
  const bucket = store.get(key) ?? { timestamps: [] };
  const cutoff = now - windowMs;
  const active = bucket.timestamps.filter((ts) => ts > cutoff);

  if (active.length >= limit) {
    const oldest = active[0] ?? now;
    const resetAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(key, { timestamps: active });
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAfterSeconds,
    };
  }

  active.push(now);
  store.set(key, { timestamps: active });
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - active.length),
    resetAfterSeconds: Math.ceil(windowMs / 1000),
  };
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return request.headers.get('x-real-ip') || '127.0.0.1';
}
