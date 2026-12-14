import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { cookieSecure, homeForStaff, SESSION_COOKIE } from '@/lib/auth';
import { finishGoogle, GOOGLE_COOKIE, googleConfig, GoogleAuthError } from '@/lib/google-auth';
import {
  acceptInvite,
  createLoginChallenge,
  createSession,
  createUser,
  findUserByEmail,
  findUserByGoogleSub,
  getInviteByToken,
  getStaffByUserId,
  linkGoogleAccount,
  RepoError,
} from '@/lib/repo';
import { hashPassword } from '@/lib/password';
import { limitPublic } from '@/lib/guard';
import { clientIp, safeNextPath } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SESSION_DAYS = 30;

type Kept = { s: string; n: string; v: string; next: string; plan: string; invite: string };

function kept(raw: string | undefined): Kept | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Kept;
    return value.s && value.n && value.v ? value : null;
  } catch {
    return null;
  }
}

/**
 * Google sends the person back here. In order: the state must be the one this
 * browser started with; the code is traded for a verified address; then the
 * account is found by its Google id, else by that address (and linked), else
 * opened (a new shop owner, or the person an invitation was sent to). A disabled
 * account stays out, and an account with two-step sign-in still asks for its code.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const cookie = request.headers.get('cookie') ?? '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${GOOGLE_COOKIE}=([^;]+)`));
  const flow = kept(match?.[1]);

  const done = (target: string) => {
    const response = NextResponse.redirect(`${origin}${target}`, 303);
    response.cookies.set(GOOGLE_COOKIE, '', { path: '/api/auth/google', maxAge: 0 });
    response.headers.set('cache-control', 'no-store');
    return response;
  };
  const fail = (reason: string) => done(`/login?error=${reason}`);

  // the person pressed "cancel" on Google's page
  if (url.searchParams.get('error')) return fail('google_cancelled');
  const code = url.searchParams.get('code') ?? '';
  if (!flow || !code || url.searchParams.get('state') !== flow.s) return fail('google_failed');

  const config = await googleConfig();
  if (!config) return fail('google_off');

  let profile;
  try {
    profile = await finishGoogle(config, code, flow.v, flow.n);
  } catch (error) {
    console.error('[google sign-in]', error instanceof GoogleAuthError ? error.message : error);
    return fail(error instanceof GoogleAuthError && error.message === 'unverified' ? 'google_unverified' : 'google_failed');
  }

  let user = await findUserByGoogleSub(profile.sub);
  if (!user) {
    const byEmail = await findUserByEmail(profile.email);
    if (byEmail) {
      // an account already linked to another Google account is not taken over by this one
      if ((byEmail as { google_sub?: string | null }).google_sub) return fail('google_other_account');
      await linkGoogleAccount(byEmail.id, profile.sub);
      user = byEmail;
    }
  }

  const invite = flow.invite ? await getInviteByToken(flow.invite) : null;

  if (!user) {
    // a new account: the same throttle as the sign-up form
    const allowed = await limitPublic('signup', { windowMs: 60 * 60_000, max: 5, dayMax: 20 });
    if (!allowed.ok) return fail('google_rate_limited');
    if (invite && invite.email.toLowerCase() !== profile.email) return done(`/invite/${encodeURIComponent(flow.invite)}?error=google_mismatch`);
    // no password is chosen: a random one nobody knows, which "forgot password" can replace
    const userId = await createUser(profile.email, await hashPassword(randomBytes(32).toString('base64url')), profile.name);
    await linkGoogleAccount(userId, profile.sub);
    user = await findUserByGoogleSub(profile.sub);
    if (!user) return fail('google_failed');
  }

  const staff = await getStaffByUserId(user.id);
  if (staff && staff.status === 'disabled') return fail('disabled');
  // the platform admin signs in on the console's own page
  if (staff?.is_platform_admin) return fail('use_console');

  // accepting an invitation with Google: the invitation's address must be this account's
  let next = flow.next;
  if (invite && invite.status === 'invited') {
    if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
      return done(`/invite/${encodeURIComponent(flow.invite)}?error=google_mismatch`);
    }
    if (Number((user as { totp_enabled?: number }).totp_enabled ?? 0) === 1) {
      // the code first; the invitation page then accepts it for the signed-in account
      next = `/invite/${encodeURIComponent(flow.invite)}`;
    } else {
      try {
        await acceptInvite(flow.invite, user.id, user.email, profile.name);
      } catch (error) {
        if (error instanceof RepoError) return done(`/invite/${encodeURIComponent(flow.invite)}?error=${error.code}`);
        throw error;
      }
    }
  }

  // two-step sign-in still applies after Google
  if (Number((user as { totp_enabled?: number }).totp_enabled ?? 0) === 1) {
    const challenge = await createLoginChallenge(user.id, next || null);
    return done(`/login/verify?c=${encodeURIComponent(challenge)}`);
  }

  const token = await createSession(user.id, SESSION_DAYS, {
    userAgent: request.headers.get('user-agent'),
    ip: clientIp(request.headers),
  });
  const after = await getStaffByUserId(user.id);
  const fallback = after ? homeForStaff(after) : flow.plan ? `/onboarding?plan=${flow.plan}` : '/onboarding';
  const response = done(safeNextPath(next, fallback));
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    secure: cookieSecure(request.url),
  });
  return response;
}
