'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { clearSessionCookie, currentUser, homeForRole, homeForStaff, SESSION_COOKIE, setSessionCookie } from '@/lib/auth';
import { hashPassword, verifyPassword } from '@/lib/password';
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
  findUserById,
  getAppBaseUrl,
  getInviteByToken,
  getPlatformSetting,
  getStaffByUserId,
  RepoError,
  setUserPassword,
} from '@/lib/repo';
import { sendEmail } from '@/lib/email';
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

  const apiKey = (await getPlatformSetting('resend_api_key')) || process.env.RESEND_API_KEY || null;
  if (apiKey) {
    const fromEmail =
      (await getPlatformSetting('resend_from_email')) || process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
    const result = await sendEmail({
      to: user.email,
      from: fromEmail,
      subject: 'إعادة تعيين كلمة المرور',
      text: `افتح الرابط ده عشان تحدد كلمة مرور جديدة. الرابط صالح لمدة ساعة ولمرة واحدة:\n${link}`,
      apiKey,
    });
    if (result.sent) return { ok: true, link: null };
  }

  // No email went out. The link is never shown to whoever typed the address:
  // that would let anyone reset anyone's password. It is written to the server
  // log for the operator, and shown on the page only by the local dev server.
  console.warn(`[password-reset] no email provider configured; reset link for ${user.email}: ${link}`);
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

  await setUserPassword(userId, hashPassword(password));
  await deleteSessionsForUser(userId);
  redirect('/login?reset=1');
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) return { error: 'auth.invalidCredentials' };

  const user = await findUserByEmail(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return { error: 'auth.invalidCredentials' };
  }

  const staff = await getStaffByUserId(user.id);
  if (staff && staff.status === 'disabled') return { error: 'errors.account_disabled' };

  const token = await createSession(user.id);
  await setSessionCookie(token);

  if (!staff) redirect('/onboarding');
  redirect(homeForStaff(staff));
}

export async function signupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const fullName = String(formData.get('full_name') ?? '').trim();
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!email) return { error: 'common.email' };
  const problem = checkPassword(password, email);
  if (problem) return { error: passwordErrorKey(problem) };

  const existing = await findUserByEmail(email);
  if (existing) return { error: 'auth.emailTaken' };

  const userId = await createUser(email, hashPassword(password), fullName || null);
  const token = await createSession(userId);
  await setSessionCookie(token);

  redirect('/onboarding');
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

    const userId = await createUser(email, hashPassword(password), fullName || null);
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
