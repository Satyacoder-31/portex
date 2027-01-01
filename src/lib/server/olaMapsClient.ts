/**
 * Centralized Ola Krutrim Maps API Client (Server-Only)
 * Handles OAuth 2.0 client_credentials token lifecycle, API key fallback,
 * LRU response caching, retry with backoff, timeouts, and usage telemetry.
 */

export const OLA_TOKEN_ENDPOINT =
  'https://account.olamaps.io/realms/olamaps/protocol/openid-connect/token';
export const OLA_API_BASE = 'https://api.olamaps.io';

export interface OlaUsageLogEntry {
  endpoint: string;
  method: string;
  status: number;
  cached: boolean;
  durationMs: number;
  timestamp: string;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const TOKEN_BUFFER_MS = 20_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_CACHE_ENTRIES = 300;

declare global {
  // eslint-disable-next-line no-var
  var __olaTokenCache: { token: string; expiresAt: number } | undefined;
  // eslint-disable-next-line no-var
  var __olaResponseCache: Map<string, CacheEntry<any>> | undefined;
  // eslint-disable-next-line no-var
  var __olaUsageLogs: OlaUsageLogEntry[] | undefined;
}

function getResponseCache(): Map<string, CacheEntry<any>> {
  if (!globalThis.__olaResponseCache) {
    globalThis.__olaResponseCache = new Map();
  }
  return globalThis.__olaResponseCache;
}

export function getOlaUsageLogs(): OlaUsageLogEntry[] {
  if (!globalThis.__olaUsageLogs) {
    globalThis.__olaUsageLogs = [];
  }
  return globalThis.__olaUsageLogs;
}

function recordUsage(entry: OlaUsageLogEntry) {
  const logs = getOlaUsageLogs();
  logs.unshift(entry);
  if (logs.length > 100) logs.length = 100;
}

export function getOlaCredentials() {
  const apiKey = process.env.OLA_MAPS_API_KEY || '';
  const clientId = process.env.OLA_MAPS_CLIENT_ID || '';
  const clientSecret = process.env.OLA_MAPS_CLIENT_SECRET || '';
  return { apiKey, clientId, clientSecret };
}

export function getOlaAppOrigin(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    'https://portex-live.portex-in.workers.dev';
  return raw.replace(/\/+$/, '');
}

/**
 * Retrieves and caches an OAuth 2.0 Bearer Token using client_id & client_secret.
 */
export async function getOlaAccessToken(options?: { forceRefresh?: boolean }): Promise<string | null> {
  if (
    !options?.forceRefresh &&
    globalThis.__olaTokenCache &&
    Date.now() < globalThis.__olaTokenCache.expiresAt - TOKEN_BUFFER_MS
  ) {
    return globalThis.__olaTokenCache.token;
  }

  if (options?.forceRefresh) {
    globalThis.__olaTokenCache = undefined;
  }

  const { clientId, clientSecret } = getOlaCredentials();
  if (!clientId || !clientSecret) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const form = new URLSearchParams();
    form.set('grant_type', 'client_credentials');
    form.set('scope', 'openid');
    form.set('client_id', clientId);
    form.set('client_secret', clientSecret);

    const res = await fetch(OLA_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) return null;
    const json = await res.json();
    if (json?.access_token) {
      const ttlMs = (Number(json.expires_in) || 300) * 1000;
      globalThis.__olaTokenCache = {
        token: json.access_token,
        expiresAt: Date.now() + ttlMs,
      };
      return json.access_token;
    }
  } catch {
    // Allow fallback to API key
  } finally {
    clearTimeout(timeout);
  }
  return null;
}

/**
 * Executes an authenticated Ola Maps API request with caching, timeouts, and rate-limit retries.
 */
export async function olaFetch<T = any>(
  pathWithQuery: string,
  options: {
    method?: 'GET' | 'POST';
    body?: any;
    cacheTtlMs?: number;
    cacheKey?: string;
    retries?: number;
  } = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string; cached?: boolean }> {
  const { method = 'GET', body, cacheTtlMs = 0, cacheKey, retries = 1 } = options;
  const fullCacheKey = cacheKey || `${method}:${pathWithQuery}`;
  const cache = getResponseCache();

  if (cacheTtlMs > 0) {
    const hit = cache.get(fullCacheKey);
    if (hit && Date.now() < hit.expiresAt) {
      recordUsage({
        endpoint: pathWithQuery.split('?')[0],
        method,
        status: 200,
        cached: true,
        durationMs: 0,
        timestamp: new Date().toISOString(),
      });
      return { ok: true, status: 200, data: hit.data as T, cached: true };
    }
  }

  const start = Date.now();
  let token = await getOlaAccessToken();
  const { apiKey } = getOlaCredentials();
  const appOrigin = getOlaAppOrigin();
  let forceApiKeyFallback = false;
  let authRetried = false;

  let lastStatus = 0;
  let lastError = 'Request failed';

  for (let attempt = 0; attempt <= retries + 1; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

    try {
      const headers: Record<string, string> = {
        'X-Request-Id': crypto.randomUUID(),
      };

      let url = `${OLA_API_BASE}${pathWithQuery.startsWith('/') ? '' : '/'}${pathWithQuery}`;
      if (token && !forceApiKeyFallback) {
        headers['Authorization'] = `Bearer ${token}`;
      } else if (apiKey) {
        url += `${url.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(apiKey)}`;
        headers['Origin'] = appOrigin;
        headers['Referer'] = `${appOrigin}/`;
      } else {
        clearTimeout(timer);
        lastStatus = 401;
        lastError = 'Ola Maps credentials are not configured.';
        break;
      }

      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      const res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
        cache: 'no-store',
      });

      clearTimeout(timer);
      lastStatus = res.status;

      // On 401, clear cached token and retry once with fresh token, then fall back to api_key
      if (res.status === 401 && !authRetried) {
        authRetried = true;
        globalThis.__olaTokenCache = undefined;
        if (token && !forceApiKeyFallback) {
          const freshToken = await getOlaAccessToken({ forceRefresh: true });
          if (freshToken && freshToken !== token) {
            token = freshToken;
            continue;
          }
          if (apiKey) {
            forceApiKeyFallback = true;
            continue;
          }
        }
      }

      // Retry on 429 or 5xx
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await new Promise(r => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }

      const text = await res.text();
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }

      recordUsage({
        endpoint: pathWithQuery.split('?')[0],
        method,
        status: res.status,
        cached: false,
        durationMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      });

      if (res.ok) {
        if (cacheTtlMs > 0) {
          if (cache.size >= MAX_CACHE_ENTRIES) {
            const firstKey = cache.keys().next().value;
            if (firstKey) cache.delete(firstKey);
          }
          cache.set(fullCacheKey, { data: parsed, expiresAt: Date.now() + cacheTtlMs });
        }
        return { ok: true, status: res.status, data: parsed as T, cached: false };
      }

      lastError = parsed?.error_message || parsed?.message || `Ola Maps HTTP ${res.status}`;
      return { ok: false, status: res.status, data: parsed, error: lastError };
    } catch (err: any) {
      clearTimeout(timer);
      lastError = err?.name === 'AbortError' ? 'Ola Maps API request timed out' : err?.message || 'Network error';
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 300));
        continue;
      }
    }
  }

  recordUsage({
    endpoint: pathWithQuery.split('?')[0],
    method,
    status: lastStatus,
    cached: false,
    durationMs: Date.now() - start,
    timestamp: new Date().toISOString(),
  });

  return { ok: false, status: lastStatus, data: null, error: lastError };
}

/**
 * Decodes Google/Ola encoded polyline5 strings into [lng, lat] GeoJSON coordinates.
 */
export function decodePolyline5(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    coords.push([lng / 1e5, lat / 1e5]);
  }
  return coords;
}

/**
 * Haversine distance in meters between two [lng, lat] coordinates.
 */
export function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}
