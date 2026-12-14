'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { logAdmin } from '@/lib/admin-audit';
import { sendInviteEmail } from '@/lib/email';
import {
  disableTotp,
  enableTotp,
  getUserTotp,
  invitePlatformAdmin,
  listPlatformAdmins,
  removePlatformAdmin,
  RepoError,
  getAppBaseUrl,
  setTotpPending,
  updatePlatformAdmin,
} from '@/lib/repo';
import { newRecoveryCodes, newTotpSecret, consumeRecoveryCode, verifyTotp } from '@/lib/totp';

function back(msg: string): never {
  revalidatePath('/admin-console/settings');
  redirect(`/admin-console/settings?tab=security&sec=${msg}&at=${Date.now()}`);
}

/* ------------------------------------------------ my two-step sign-in */

/** Makes a new secret to scan; two-step stays off until a code from the app is entered. */
export async function startTotpAction(): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const current = await getUserTotp(user.id);
  if (current?.enabled) back('totp_already');
  await setTotpPending(user.id, newTotpSecret());
  back('totp_scan');
}

export type TotpConfirmState = { error?: string; codes?: string[] };

/** The first code from the app switches two-step on; the recovery codes are shown once. */
export async function confirmTotpAction(_prev: TotpConfirmState, formData: FormData): Promise<TotpConfirmState> {
  const { user } = await requirePlatformAdmin();
  const current = await getUserTotp(user.id);
  if (!current?.secret) return { error: 'totp_start_again' };
  if (!verifyTotp(current.secret, String(formData.get('code') ?? ''))) return { error: 'totp_wrong' };
  const recovery = newRecoveryCodes();
  await enableTotp(user.id, recovery.stored);
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'totp_on' });
  revalidatePath('/admin-console/settings');
  return { codes: recovery.plain };
}

export async function disableTotpAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const current = await getUserTotp(user.id);
  const code = String(formData.get('code') ?? '');
  const ok = current?.secret && (verifyTotp(current.secret, code) || consumeRecoveryCode(current.recovery, code) !== null);
  if (!ok) back('totp_wrong');
  await disableTotp(user.id);
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'totp_off' });
  back('totp_off');
}

export async function newRecoveryCodesAction(_prev: TotpConfirmState, formData: FormData): Promise<TotpConfirmState> {
  const { user } = await requirePlatformAdmin();
  const current = await getUserTotp(user.id);
  if (!current?.enabled || !current.secret || !verifyTotp(current.secret, String(formData.get('code') ?? ''))) return { error: 'totp_wrong' };
  const recovery = newRecoveryCodes();
  await enableTotp(user.id, recovery.stored);
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'totp_codes' });
  return { codes: recovery.plain };
}

/* ------------------------------------------------------------- admins */

export type InviteAdminState = { error?: string; link?: string; emailed?: boolean };

export async function inviteAdminAction(_prev: InviteAdminState, formData: FormData): Promise<InviteAdminState> {
  const { user } = await requirePlatformAdmin('full');
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const fullName = String(formData.get('full_name') ?? '').trim() || null;
  const role = String(formData.get('role') ?? '') === 'support' ? 'support' : 'full';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'bad_email' };
  let token = '';
  try {
    token = await invitePlatformAdmin({ email, fullName, role });
  } catch (error) {
    if (error instanceof RepoError) return { error: error.code };
    throw error;
  }
  const link = `${(await getAppBaseUrl()).replace(/\/$/, '')}/invite/${token}`;
  const sent = await sendInviteEmail({ to: email, merchantName: 'إدارة المنصة', role: role === 'full' ? 'مشرف كامل' : 'دعم فني', inviteUrl: link, locale: await getLocale() });
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'admin_invite', detail: `${email} role=${role}` });
  revalidatePath('/admin-console/settings');
  return { link, emailed: sent.sent };
}

/** Role change, switch off/on, remove, or reset someone's two-step sign-in. Never on yourself; one full admin always stays. */
export async function manageAdminAction(formData: FormData): Promise<void> {
  const { user, staff } = await requirePlatformAdmin('full');
  const staffId = String(formData.get('staff_id') ?? '');
  const op = String(formData.get('op') ?? '');
  const admins = await listPlatformAdmins();
  const target = admins.find((admin) => admin.staff_id === staffId);
  if (!target) back('admin_missing');
  if (target.staff_id === staff.id) back('admin_self');
  const otherFull = admins.filter((admin) => admin.staff_id !== staffId && admin.admin_role === 'full' && admin.status === 'active').length;

  if (op === 'role_full' || op === 'role_support') {
    if (op === 'role_support' && otherFull === 0) back('admin_last_full');
    await updatePlatformAdmin(staffId, { role: op === 'role_full' ? 'full' : 'support' });
  } else if (op === 'disable' || op === 'enable') {
    await updatePlatformAdmin(staffId, { status: op === 'disable' ? 'disabled' : 'active' });
  } else if (op === 'remove') {
    await removePlatformAdmin(staffId);
  } else if (op === 'reset_totp') {
    if (target.user_id) await disableTotp(target.user_id);
  } else {
    back('admin_missing');
  }
  await logAdmin({ admin: { id: user.id, email: user.email }, action: `admin_${op}`, detail: target.email });
  back('admin_saved');
}
