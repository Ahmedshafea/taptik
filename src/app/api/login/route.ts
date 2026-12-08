import { NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/password';
import { createSession, findUserByEmail, getStaffByUserId } from '@/lib/repo';
import { cookieSecure, homeForStaff, SESSION_COOKIE } from '@/lib/auth';
import { blockedFor, clearFailures, hit, registerFailure } from '@/lib/rate-limit';
import { clientIp, safeNextPath } from '@/lib/security';

export const dynamic = 'force-dynamic';

const SESSION_DAYS = 30;
const LOGIN_WINDOW_MS = 60_000;
const LOGIN_MAX_PER_WINDOW = 10;
const FAILURE_THRESHOLD = 5;
const FAILURE_SPAN_MS = 10 * 60_000;
const BLOCK_MS = 15 * 60_000;
/** Per-account cap that does not depend on the caller's address. */
// High on purpose: a low per-account limit lets anyone with two devices lock
// an owner out. The per-address limit above (5) does the real work.
const ACCOUNT_FAILURE_THRESHOLD = 50;
const ACCOUNT_FAILURE_SPAN_MS = 60 * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 429 with an Arabic message the person can read, plus Retry-After. */
function tooMany(seconds: number) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>محاولات كتير</title></head>
<body style="font-family:system-ui,sans-serif;padding:2rem;line-height:1.8">
<h1 style="font-size:1.25rem">استنى شوية</h1>
<p>محاولات دخول كتير على الحساب ده. حاول تاني بعد ${Math.max(1, Math.ceil(seconds / 60))} دقيقة.</p>
<p><a href="/login">رجوع لتسجيل الدخول</a></p>
</body></html>`;
  return new NextResponse(html, {
    status: 429,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'retry-after': String(Math.max(1, seconds)),
      'cache-control': 'no-store',
    },
  });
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
  const fail = (reason: string) => NextResponse.redirect(`${origin}/login?error=${reason}`, 303);

  const key = `${ip}|${email.toLowerCase()}`;
  const accountKey = email.toLowerCase();
  const blocked = Math.max(await blockedFor('login', key), await blockedFor('login-account', accountKey));
  if (blocked > 0) return tooMany(blocked);

  const burst = await hit('login', key, { windowMs: LOGIN_WINDOW_MS, max: LOGIN_MAX_PER_WINDOW, dayMax: 400 });
  if (!burst.ok) return tooMany(burst.retryAfter);

  if (!email || !password) return fail('credentials');

  const user = await findUserByEmail(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    const outcome = await registerFailure('login', key, {
      threshold: FAILURE_THRESHOLD,
      spanMs: FAILURE_SPAN_MS,
      blockMs: BLOCK_MS,
    });
    const accountOutcome = await registerFailure('login-account', accountKey, {
      threshold: ACCOUNT_FAILURE_THRESHOLD,
      spanMs: ACCOUNT_FAILURE_SPAN_MS,
      blockMs: BLOCK_MS,
    });
    if (outcome.blocked || accountOutcome.blocked) return tooMany(BLOCK_MS / 1000);
    if (outcome.delayMs > 0) await sleep(outcome.delayMs);
    return fail('credentials');
  }

  const staff = await getStaffByUserId(user.id);
  if (staff && staff.status === 'disabled') return fail('disabled');

  await clearFailures('login', key);
  await clearFailures('login-account', accountKey);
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
