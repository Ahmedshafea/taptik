import { cache } from 'react';
import { cookies } from 'next/headers';
import { isPlatformConsole } from '@/lib/platform';
import { redirect } from 'next/navigation';
import { enterShopScope } from './db';
import { getSessionContext, type SessionContext } from './repo';
import type { Merchant, Role, Staff, UserRecord } from './types';

export const SESSION_COOKIE = 'loyalty_session';
const SESSION_DAYS = 30;

/**
 * App-owned sessions: a random token in an httpOnly cookie, matched against the
 * sessions table in the local database. No external auth service.
 */
export async function currentUser(): Promise<UserRecord | null> {
  return (await sessionContext())?.user ?? null;
}

/*
 * User, staff row and shop for this request's cookie, read in one query. Inside
 * one server render the layout and the page share the result; server actions run
 * outside a render, so React's cache() reads fresh there.
 */
const contextForToken = cache((token: string) => getSessionContext(token));

async function sessionContext(): Promise<SessionContext | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value ?? '';
  if (!token) return null;
  return contextForToken(token);
}

const LOCAL_HOST = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/;

/**
 * Session cookies are always Secure in production. The one exception is a
 * production build served on http://localhost, where a Secure cookie would never
 * come back and nobody could sign in while testing locally.
 */
export function cookieSecure(requestUrl?: string): boolean {
  const appUrl = (process.env.APP_URL ?? '').trim();
  if (process.env.NODE_ENV === 'production') {
    if (appUrl) return !LOCAL_HOST.test(appUrl);
    if (requestUrl) return !LOCAL_HOST.test(requestUrl);
    return true;
  }
  return appUrl.startsWith('https://') || (requestUrl ?? '').startsWith('https://');
}

export async function setSessionCookie(token: string) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    secure: cookieSecure(),
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export function homeForRole(role: Role) {
  return role === 'cashier' ? '/cashier' : '/dashboard';
}

/** The platform console and its own sign-in page (the shops sign in at /login). */
export const ADMIN_HOME = '/admin-console';
export const ADMIN_LOGIN = '/admin-console/login';

/** Where a signed-in person lands: platform admins open the admin console. */
export function homeForStaff(staff: { role: Role; is_platform_admin: boolean }) {
  return staff.is_platform_admin ? '/admin-console' : homeForRole(staff.role);
}

export async function requireUser(): Promise<UserRecord> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}

export async function requireApp() {
  const context = await sessionContext();
  if (!context) redirect('/login');
  const { user, staff, merchant } = context;
  if (!staff) redirect('/onboarding');
  if (staff.status !== 'active') redirect('/login?error=disabled');
  if (!merchant) redirect('/onboarding');

  // the rest of this request reads and writes this shop's rows only (see db.ts)
  enterShopScope(merchant.id);
  return { user, staff, merchant };
}

export async function requireRole(roles: Role[]) {
  const context = await requireApp();
  // The admin-only account has no restaurant screens.
  if (isPlatformConsole(context.merchant)) redirect('/admin-console');
  if (!roles.includes(context.staff.role)) redirect(homeForRole(context.staff.role));
  return context;
}

/**
 * A platform admin. `full` is needed for money, plans, settings, admins and
 * deleting; support admins are sent back to the admin home with a notice.
 */
export async function requirePlatformAdmin(level: 'any' | 'full' = 'any') {
  const context = await sessionContext();
  if (!context) redirect(ADMIN_LOGIN);
  const { user, staff } = context;
  if (!staff) redirect('/onboarding');
  if (!staff.is_platform_admin || staff.status !== 'active') redirect(homeForRole(staff.role));
  if (level === 'full' && staff.admin_role !== 'full') redirect('/admin-console?denied=1');
  // the platform console works across shops
  enterShopScope(null);
  return { user, staff };
}

export function isFullAdmin(staff: Pick<Staff, 'is_platform_admin' | 'admin_role'>): boolean {
  return staff.is_platform_admin && staff.admin_role === 'full';
}

export type AppContext = { user: UserRecord; staff: Staff; merchant: Merchant };

/** Same checks as requireApp, but returns null instead of redirecting (route handlers). */
export async function appContextOrNull(): Promise<AppContext | null> {
  const context = await sessionContext();
  if (!context) return null;
  const { user, staff, merchant } = context;
  if (!staff || staff.status !== 'active' || !merchant) return null;

  enterShopScope(merchant.id);
  return { user, staff, merchant };
}
