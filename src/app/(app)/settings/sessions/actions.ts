'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, requireUser } from '@/lib/auth';
import { deleteOtherSessions, deleteSessionForUser, deleteSession } from '@/lib/repo';

/** Ends one of the signed-in user's own sessions. Ending the current one signs out. */
export async function revokeSessionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get('id') ?? '');
  const current = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  if (!id) return;

  await deleteSessionForUser(user.id, id);
  if (id === current) {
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
