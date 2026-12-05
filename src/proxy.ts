import { NextResponse, type NextRequest } from 'next/server';

/**
 * Next.js 16 Proxy Guard:
 * Enforces role-based portal boundaries before protected pages render,
 * while backend API routes independently verify the signed HTTP-only `portex_session` cookie.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get('portex_session')?.value);
  const roleHint = request.cookies.get('portex_role_hint')?.value;

  if (pathname.startsWith('/admin')) {
    if (!hasSession) {
      const loginUrl = new URL(`/login?next=${encodeURIComponent(pathname)}`, request.url);
      return NextResponse.redirect(loginUrl);
    }
    if (roleHint && roleHint !== 'ADMIN') {
      return NextResponse.redirect(new URL('/?error=admin_access_required', request.url));
    }
  }

  if (pathname.startsWith('/driver')) {
    if (!hasSession) {
      const loginUrl = new URL(`/login?role=DRIVER&next=${encodeURIComponent(pathname)}`, request.url);
      return NextResponse.redirect(loginUrl);
    }
    if (roleHint && roleHint !== 'DRIVER' && roleHint !== 'ADMIN') {
      return NextResponse.redirect(new URL('/?error=driver_access_required', request.url));
    }
  }

  if (pathname.startsWith('/sell')) {
    if (!hasSession) {
      const loginUrl = new URL(`/login?role=SELLER&next=${encodeURIComponent(pathname)}`, request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/driver/:path*', '/sell/:path*'],
};
