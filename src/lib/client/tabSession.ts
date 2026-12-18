'use client';

const TAB_TOKEN_KEY = 'portex-tab-session-token';
const TAB_USER_KEY = 'portex-tab-current-user';
const TAB_LOGGED_OUT_KEY = 'portex-tab-logged-out';

const AUTH_MUTATION_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/google',
  '/api/auth/otp',
  '/api/auth/forgot-password',
]);

export function getTabSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(TAB_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getTabCurrentUser<T = unknown>(): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(TAB_USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function isTabLoggedOut(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(TAB_LOGGED_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setTabSession(token?: string | null, user?: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TAB_LOGGED_OUT_KEY);
    if (token && token.trim()) {
      window.sessionStorage.setItem(TAB_TOKEN_KEY, token.trim());
    }
    if (user !== undefined) {
      window.sessionStorage.setItem(TAB_USER_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore sessionStorage quota errors
  }
}

export function updateTabCurrentUser(user: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TAB_LOGGED_OUT_KEY);
    window.sessionStorage.setItem(TAB_USER_KEY, JSON.stringify(user));
  } catch {
    // ignore
  }
}

export function markTabLoggedOut(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TAB_TOKEN_KEY);
    window.sessionStorage.removeItem(TAB_USER_KEY);
    window.sessionStorage.setItem(TAB_LOGGED_OUT_KEY, '1');
  } catch {
    // ignore
  }
}

export function installTabFetchInterceptor(): void {
  if (typeof window === 'undefined') return;
  const win = window as Window & { __portexTabFetchInstalled?: boolean };
  if (win.__portexTabFetchInstalled) return;
  win.__portexTabFetchInstalled = true;

  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let targetUrl: URL | null = null;
    try {
      const rawUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
          ? input.toString()
          : input.url;
      targetUrl = new URL(rawUrl, window.location.origin);
    } catch {
      return nativeFetch(input, init);
    }

    const isSameOriginApi =
      targetUrl.origin === window.location.origin && targetUrl.pathname.startsWith('/api/');

    if (!isSameOriginApi) {
      return nativeFetch(input, init);
    }

    const isCredentialPost = AUTH_MUTATION_PATHS.has(targetUrl.pathname);
    let nextInput: RequestInfo | URL = input;
    let nextInit: RequestInit | undefined = init;

    const tabToken = getTabSessionToken();
    if (tabToken && !isCredentialPost) {
      const mergedHeaders = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined)
      );
      if (!mergedHeaders.has('Authorization') && !mergedHeaders.has('authorization')) {
        mergedHeaders.set('Authorization', `Bearer ${tabToken}`);
      }
      if (input instanceof Request) {
        nextInput = new Request(input, { headers: mergedHeaders });
        if (init) {
          nextInit = { ...init, headers: mergedHeaders };
        }
      } else {
        nextInit = { ...(init || {}), headers: mergedHeaders };
      }
    }

    const response = await nativeFetch(nextInput, nextInit);

    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const shouldCaptureToken =
      response.ok &&
      (targetUrl.pathname === '/api/auth/login' ||
        targetUrl.pathname === '/api/auth/register' ||
        targetUrl.pathname === '/api/auth/google' ||
        (targetUrl.pathname === '/api/auth/me' && method === 'POST'));

    if (shouldCaptureToken) {
      try {
        const cloned = response.clone();
        const data = await cloned.json();
        if (data?.success && typeof data?.sessionToken === 'string' && data.sessionToken) {
          setTabSession(data.sessionToken);
        }
      } catch {
        // ignore non-JSON responses
      }
    } else if (response.ok && targetUrl.pathname === '/api/auth/logout') {
      markTabLoggedOut();
    }

    return response;
  };
}
