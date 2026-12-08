import { NextResponse, type NextRequest } from 'next/server';

/**
 * Screens that need a signed-in account. Only these send a visitor without a
 * session to the login page; every other path is public, and a path that
 * doesn't exist gets a real 404 instead of a login redirect.
 */
const PROTECTED_PREFIXES = [
  '/admin',
  '/alerts',
  '/billing',
  '/branches',
  '/cashier',
  '/customers',
  '/dashboard',
  '/digest',
  '/log',
  '/menu',
  '/messages',
  '/orders',
  '/programs',
  '/settings',
  '/staff',
  '/onboarding',
  '/receipt',
  '/print',
];
const SESSION_COOKIE = 'loyalty_session';

/**
 * Cheap gate: no session cookie means no dashboard. The real checks (session
 * validity, role, tenant) happen on the server in src/lib/auth.ts.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const isProtected = PROTECTED_PREFIXES.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  if (!hasSession && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
