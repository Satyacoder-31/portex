import { NextResponse, type NextRequest } from 'next/server';

/**
 * Next.js 16 Proxy:
 * Allows independent multi-window per-tab sessions (carried via Authorization Bearer
 * token in sessionStorage) without cross-window cookie redirects, while every backend
 * API route strictly enforces requireUser(request, allowedRoles) and pages render
 * role/auth gates whenever the window session is unauthenticated.
 */
export function proxy(_request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/driver/:path*', '/sell/:path*'],
};
