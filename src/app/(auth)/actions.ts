'use server';

import { cleanPlanId } from '@/lib/billing/plan-id';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { clearSessionCookie, currentUser, homeForRole, SESSION_COOKIE, setSessionCookie } from '@/lib/auth';
import { hashPassword } from '@/lib/password';
import { checkPassword, passwordErrorKey } from '@/lib/password-policy';
import {
  acceptInvite,
  consumePasswordReset,
  createPasswordReset,
  createSession,
  createUser,
  deleteSession,
  deleteSessionsForUser,
  findUserByEmail,
  getAppBaseUrl,
  getInviteByToken,
  getStaffByUserId,
  RepoError,
  setUserPassword,
} from '@/lib/repo';
import { deliverMail } from '@/lib/email';
import { limitPublic } from '@/lib/guard';
import type { Role } from '@/lib/types';

export type FormState = { error?: string | null; info?: string | null; ok?: boolean };
export type ResetRequestState = { ok?: boolean; link?: string | null; error?: string | null };
export type ResetState = { error?: string | null };

/**
 * Forgot password. The answer is the same whether or not the address exists.
 * When no email provider is configured, the link goes to the server log; only
 * the local dev server (`next dev`) also shows it on the page.
 */
export async function requestResetAction(_prev: ResetRequestState, formData: FormData): Promise<ResetRequestState> {
  const email = String(formData.get('email') ?? '').trim();
  if (!email) return { error: 'common.email' };

  const allowed = await limitPublic('reset', { windowMs: 60_000, max: 5, dayMax: 20 }, email.toLowerCase());
  if (!allowed.ok) return { error: allowed.message };

  const user = await findUserByEmail(email);
  if (!user) return { ok: true, link: null };

  const token = await createPasswordReset(user.id);
  const link = `${await getAppBaseUrl()}/reset-password/${token}`;

  const result = await deliverMail({
    to: user.email,
    subject: 'إعادة تعيين كلمة المرور',
    text: `افتح الرابط ده عشان تحدد كلمة مرور جديدة. الرابط صالح لمدة ساعة ولمرة واحدة:\n${link}`,
  });
  if (result.sent) return { ok: true, link: null };

  // No email went out. The link is never shown to whoever typed the address:
  // that would let anyone reset anyone's password. It is written to the server
  // log for the operator, and shown on the page only by the local dev server.
  // the link itself is never logged: anyone reading the logs could use it
  console.warn('[password-reset] email not sent; ask the platform admin for a password link');
  return { ok: true, link: process.env.NODE_ENV === 'development' ? link : null };
}

/** Sets a new password from a one-hour, single-use token, then ends every old session. */
export async function resetPasswordAction(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const token = String(formData.get('token') ?? '');
  const password = String(formData.get('password') ?? '');

  const problem = checkPassword(password);
  if (problem) return { error: passwordErrorKey(problem) };

  const userId = await consumePasswordReset(token);
  if (!userId) return { error: 'errors.reset_invalid' };

  await setUserPassword(userId, await hashPassword(password));
  await deleteSessionsForUser(userId);
  redirect('/login?reset=1');
}

export async function signupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const fullName = String(formData.get('full_name') ?? '').trim();
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  // new accounts are the door to the whole service: a few per hour from one address
  const allowed = await limitPublic('signup', { windowMs: 60 * 60_000, max: 5, dayMax: 20 });
  if (!allowed.ok) return { error: 'errors.rate_limited' };

  if (!email) return { error: 'common.email' };
  const problem = checkPassword(password, email);
  if (problem) return { error: passwordErrorKey(problem) };

  const existing = await findUserByEmail(email);
  if (existing) return { error: 'auth.emailTaken' };

  const userId = await createUser(email, await hashPassword(password), fullName || null);
  const token = await createSession(userId);
  await setSessionCookie(token);

  const plan = cleanPlanId(formData.get('plan'));
  redirect(plan ? `/onboarding?plan=${plan}` : '/onboarding');
}

export async function logoutAction() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value ?? '';
  if (token) await deleteSession(token);
  await clearSessionCookie();
  redirect('/login');
}

export async function acceptInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  const fullName = String(formData.get('full_name') ?? '').trim();

  const invite = await getInviteByToken(token);
  if (!invite) return { error: 'errors.invite_not_found' };
  if (invite.status !== 'invited') return { error: 'errors.invite_already_used' };

  let user = await currentUser();

  if (!user) {
    const email = String(formData.get('email') ?? invite.email).trim();
    const password = String(formData.get('password') ?? '');

    if (email.toLowerCase() !== invite.email.toLowerCase()) return { error: 'errors.invite_email_mismatch' };
    const problem = checkPassword(password, email);
    if (problem) return { error: passwordErrorKey(problem) };
    if (await findUserByEmail(email)) return { error: 'auth.emailTaken' };

    const userId = await createUser(email, await hashPassword(password), fullName || null);
    const sessionToken = await createSession(userId);
    await setSessionCookie(sessionToken);
    user = { id: userId, email, password_hash: '', full_name: fullName || null, created_at: '' };
  }

  try {
    await acceptInvite(token, user.id, user.email, fullName || null);
  } catch (error) {
    if (error instanceof RepoError) return { error: `errors.${error.code}` };
    throw error;
  }

  const staff = await getStaffByUserId(user.id);
  redirect(homeForRole((staff?.role ?? 'cashier') as Role));
}
