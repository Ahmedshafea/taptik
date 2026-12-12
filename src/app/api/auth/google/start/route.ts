import { NextResponse } from 'next/server';
import { cookieSecure } from '@/lib/auth';
import { GOOGLE_COOKIE, googleConfig, startGoogle } from '@/lib/google-auth';
import { safeNextPath } from '@/lib/security';
import { cleanPlanId } from '@/lib/billing/plan-id';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Sends the browser to Google. What comes back must match what is kept here for
 * ten minutes: the state (this browser started it), the PKCE verifier and the
 * nonce, plus where to go after (a clean internal path), a plan from the pricing
 * page and a staff invitation being accepted.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const config = await googleConfig();
  if (!config) return NextResponse.redirect(new URL('/login?error=google_off', request.url), 303);

  const flow = startGoogle(config);
  const invite = (url.searchParams.get('invite') ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128);
  const payload = JSON.stringify({
    s: flow.state,
    n: flow.nonce,
    v: flow.verifier,
    next: safeNextPath(url.searchParams.get('next'), ''),
    plan: cleanPlanId(url.searchParams.get('plan')) ?? '',
    invite,
  });

  const response = NextResponse.redirect(flow.url, 303);
  response.cookies.set(GOOGLE_COOKIE, Buffer.from(payload).toString('base64url'), {
    httpOnly: true,
    // lax: the cookie comes back on Google's top-level redirect to the callback
    sameSite: 'lax',
    path: '/api/auth/google',
    maxAge: 10 * 60,
    secure: cookieSecure(request.url),
  });
  response.headers.set('cache-control', 'no-store');
  return response;
}
