import { NextResponse, type NextRequest } from 'next/server';

/**
 * Screens that need a signed-in account. Only these send a visitor without a
 * session to the login page; every other path is public, and a path that
 * doesn't exist gets a real 404 instead of a login redirect.
 */
const PROTECTED_PREFIXES = [
  '/admin-console',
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
const ADMIN_HOME = '/admin-console';
const ADMIN_LOGIN = '/admin-console/login';

/**
 * Content-Security-Policy with a nonce made for this request. Next.js puts the
 * nonce on every script it writes into the page, so 'unsafe-inline' is no longer
 * needed for scripts: an injected <script> without the nonce does not run.
 * 'strict-dynamic' lets those scripts load the app's chunks; 'self' and
 * 'unsafe-inline' after it are only for old browsers that ignore nonces (modern
 * ones drop them once a nonce is present). Styles keep 'unsafe-inline' for style
 * attributes. Only the production build sends it: the dev server needs eval.
 * Every page must be rendered per request for this (see the root layout).
 */
function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "media-src 'self' data:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    // the subscription payment redirect posts to Paymob
    "form-action 'self' https://*.paymob.com",
    "frame-ancestors 'none'",
  ].join('; ');
}

function withPolicy(request: NextRequest): NextResponse {
  if (process.env.NODE_ENV !== 'production') return NextResponse.next();
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce);
  // Next reads the nonce from the request's policy header while rendering
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('content-security-policy', policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

/**
 * Cheap gate: no session cookie means no dashboard. The real checks (session
 * validity, role, tenant) happen on the server in src/lib/auth.ts.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const isProtected = PROTECTED_PREFIXES.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  if (!hasSession && isProtected && pathname !== ADMIN_LOGIN) {
    const url = request.nextUrl.clone();
    // the platform console has its own sign-in page
    url.pathname = pathname === ADMIN_HOME || pathname.startsWith(`${ADMIN_HOME}/`) ? ADMIN_LOGIN : '/login';
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  return withPolicy(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
