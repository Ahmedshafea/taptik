'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, requireUser } from '@/lib/auth';
import { deleteOtherSessions, deleteSessionForUser, deleteSession, findUserByEmail, sessionKey, setUserPassword } from '@/lib/repo';
import { hashPassword, verifyPassword } from '@/lib/password';
import { checkPassword, passwordErrorKey } from '@/lib/password-policy';

/** Ends one of the signed-in user's own sessions. Ending the current one signs out. */
export async function revokeSessionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get('id') ?? '');
  const current = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  if (!id) return;

  await deleteSessionForUser(user.id, id);
  if (current && id === sessionKey(current)) {
    await deleteSession(current);
    redirect('/login?error=signed_out');
  }
  revalidatePath('/settings/sessions');
}

export async function revokeOtherSessionsAction(): Promise<void> {
  const user = await requireUser();
  const current = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  await deleteOtherSessions(user.id, current);
  revalidatePath('/settings/sessions');
}

export type PasswordState = { ok?: boolean; error?: string | null };

/** Changes the signed-in user's password; the current one is required. Other sessions end. */
export async function changePasswordAction(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const user = await requireUser();
  const currentPassword = String(formData.get('current') ?? '');
  const next = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');

  // the hash is read here only; the signed-in user object never carries it
  const stored = await findUserByEmail(user.email);
  if (!stored || !(await verifyPassword(currentPassword, stored.password_hash))) return { error: 'password.wrongCurrent' };
  if (next !== confirm) return { error: 'password.mismatch' };
  const problem = checkPassword(next, user.email);
  if (problem) return { error: passwordErrorKey(problem) };

  await setUserPassword(user.id, await hashPassword(next));
  const current = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  await deleteOtherSessions(user.id, current);
  return { ok: true };
}
