import { NextResponse } from 'next/server';
import {
  bumpLoginChallenge,
  createSession,
  deleteLoginChallenge,
  getLoginChallenge,
  getStaffByUserId,
  getUserTotp,
  setTotpRecovery,
} from '@/lib/repo';
import { cookieSecure, homeForStaff, SESSION_COOKIE } from '@/lib/auth';
import { clientIp, safeNextPath } from '@/lib/security';
import { consumeRecoveryCode, verifyTotp } from '@/lib/totp';
import { hit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const SESSION_DAYS = 30;
const MAX_ATTEMPTS = 5;

/** Second step of sign-in: a 6-digit code from the app, or a one-time recovery code. */
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  const ip = clientIp(request.headers);
  const form = await request.formData();
  const challengeId = String(form.get('c') ?? '');
  const code = String(form.get('code') ?? '').trim();
  const back = (error: string) => NextResponse.redirect(`${origin}/login/verify?c=${encodeURIComponent(challengeId)}&error=${error}`, 303);

  const burst = await hit('login-2fa', ip, { windowMs: 60_000, max: 20, dayMax: 300 });
  if (!burst.ok) return back('slow');

  const challenge = await getLoginChallenge(challengeId);
  if (!challenge) return NextResponse.redirect(`${origin}/login?error=expired`, 303);
  const totp = await getUserTotp(challenge.user_id);
  if (!totp?.enabled || !totp.secret) {
    await deleteLoginChallenge(challenge.id);
    return NextResponse.redirect(`${origin}/login`, 303);
  }

  let ok = verifyTotp(totp.secret, code);
  if (!ok && code.replace(/\s/g, '').length > 6) {
    const left = consumeRecoveryCode(totp.recovery, code);
    if (left !== null) {
      await setTotpRecovery(challenge.user_id, left);
      ok = true;
    }
  }
  if (!ok) {
    const attempts = await bumpLoginChallenge(challenge.id);
    if (attempts >= MAX_ATTEMPTS) {
      await deleteLoginChallenge(challenge.id);
      return NextResponse.redirect(`${origin}/login?error=expired`, 303);
    }
    return back('code');
  }

  await deleteLoginChallenge(challenge.id);
  const staff = await getStaffByUserId(challenge.user_id);
  if (staff && staff.status === 'disabled') return NextResponse.redirect(`${origin}/login?error=disabled`, 303);
  const token = await createSession(challenge.user_id, SESSION_DAYS, { userAgent: request.headers.get('user-agent'), ip });
  const target = safeNextPath(challenge.next_path ?? '', staff ? homeForStaff(staff) : '/onboarding');
  const response = NextResponse.redirect(`${origin}${target}`, 303);
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    secure: cookieSecure(request.url),
  });
  return response;
}
