import { NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/password';
import { createLoginChallenge, createSession, findUserByEmail, getStaffByUserId } from '@/lib/repo';
import { ADMIN_LOGIN, cookieSecure, homeForStaff, SESSION_COOKIE } from '@/lib/auth';
import { blockedFor, clearFailures, registerFailure } from '@/lib/rate-limit';
import { clientIp, safeNextPath } from '@/lib/security';

export const dynamic = 'force-dynamic';

const SESSION_DAYS = 30;
/**
 * The lockout belongs to the account, not to the network: a whole restaurant signs
 * in from one address, and one waiter's typos must never stop the owner getting in
 * during service. Five wrong guesses at one address pause that account.
 */
const ACCOUNT_FAILURE_THRESHOLD = 5;
const ACCOUNT_FAILURE_SPAN_MS = 10 * 60_000;
const ACCOUNT_BLOCK_MS = 15 * 60_000;
/**
 * A gentler throttle per address, for someone guessing at many accounts. It only
 * counts wrong passwords and never stands in front of a correct one, so it can
 * never lock the team out.
 */
const IP_FAILURE_THRESHOLD = 30;
const IP_FAILURE_SPAN_MS = 10 * 60_000;
const IP_BLOCK_MS = 2 * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Back to the sign-in page, which says how long to wait in its own layout. */
function tooMany(seconds: number, request: Request, page: string) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const response = NextResponse.redirect(new URL(`${page}?error=locked&wait=${minutes}`, request.url), 303);
  response.headers.set('retry-after', String(Math.max(1, Math.round(seconds))));
  response.headers.set('cache-control', 'no-store');
  return response;
}

/**
 * Sign-in as a plain form post. The answer is a 303 with the session cookie on
 * it, so the browser follows with the cookie already attached. The `next` value
 * only ever survives as a clean internal path.
 */
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  const ip = clientIp(request.headers);
  const form = await request.formData();
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const rawNext = String(form.get('next') ?? '');
  // the platform console signs in on its own page, and only platform admins get in there
  const adminPortal = form.get('portal') === 'admin';
  const page = adminPortal ? ADMIN_LOGIN : '/login';
  const fail = (reason: string) => NextResponse.redirect(`${origin}${page}?error=${reason}`, 303);

  const accountKey = email.toLowerCase();
  // the address lockout is checked first: it is the one that means "this account is being guessed at"
  const accountBlocked = await blockedFor('login-account', accountKey);
  if (accountBlocked > 0) return tooMany(accountBlocked, request, page);

  if (!email || !password) return fail('credentials');

  const user = await findUserByEmail(email);
  const passwordOk = Boolean(user && (await verifyPassword(password, user.password_hash)));

  if (!passwordOk) {
    // wrong password: the account moves toward its lockout, and the address gets a
    // much slower counter that only exists to slow down someone spraying accounts
    const accountOutcome = await registerFailure('login-account', accountKey, {
      threshold: ACCOUNT_FAILURE_THRESHOLD,
      spanMs: ACCOUNT_FAILURE_SPAN_MS,
      blockMs: ACCOUNT_BLOCK_MS,
    });
    const addressOutcome = await registerFailure('login-ip', ip, {
      threshold: IP_FAILURE_THRESHOLD,
      spanMs: IP_FAILURE_SPAN_MS,
      blockMs: IP_BLOCK_MS,
    });
    if (accountOutcome.blocked) return tooMany(ACCOUNT_BLOCK_MS / 1000, request, page);
    if (addressOutcome.blocked) return tooMany(IP_BLOCK_MS / 1000, request, page);
    if (addressOutcome.delayMs > 0) await sleep(addressOutcome.delayMs);
    return fail('credentials');
  }

  // passwordOk was true, so the account exists; this line is here to keep the types honest
  if (!user) return fail('credentials');

  // right password: nothing above may stand in the way, so the counters are cleared here
  await clearFailures('login-account', accountKey);
  await clearFailures('login-ip', ip);

  const staff = await getStaffByUserId(user.id);
  if (staff && staff.status === 'disabled') return fail('disabled');
  // each page lets in its own accounts: a shop account on the console page gets the same
  // answer as a wrong password, and the admin is sent to the console page
  const isAdmin = Boolean(staff?.is_platform_admin);
  if (adminPortal && !isAdmin) return fail('credentials');
  if (!adminPortal && isAdmin) return fail('use_console');

  // two-step sign-in: the password was right, now the code from the app
  if (Number((user as { totp_enabled?: number }).totp_enabled ?? 0) === 1) {
    const challenge = await createLoginChallenge(user.id, rawNext || null);
    const response = NextResponse.redirect(`${origin}/login/verify?c=${encodeURIComponent(challenge)}`, 303);
    response.headers.set('cache-control', 'no-store');
    return response;
  }

  const token = await createSession(user.id, SESSION_DAYS, {
    userAgent: request.headers.get('user-agent'),
    ip,
  });

  const fallback = staff ? homeForStaff(staff) : '/onboarding';
  const target = safeNextPath(rawNext, fallback);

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

export async function GET(request: Request) {
  return NextResponse.redirect(new URL('/login', request.url), 303);
}

