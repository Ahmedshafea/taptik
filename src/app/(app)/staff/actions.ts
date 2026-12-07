'use server';

import { vercelBaseUrl } from '@/lib/app-url';
import { revalidatePath } from 'next/cache';
import { getLocale } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { sendInviteEmail } from '@/lib/email';
import {
  createInvite,
  deleteStaff,
  getPlatformSetting,
  getStaffById,
  RepoError,
  rotateInviteToken,
  setStaffStatus,
  updateStaffRole,
} from '@/lib/repo';
import { limitPublic } from '@/lib/guard';
import type { Role } from '@/lib/types';

export type InviteState = { ok?: boolean; error?: string | null; inviteUrl?: string | null; sent?: boolean };

async function resolveAppUrl() {
  const configured = await getPlatformSetting('app_url');
  return (configured || process.env.NEXT_PUBLIC_APP_URL || vercelBaseUrl() || 'http://localhost:3000').replace(/\/$/, '');
}

/**
 * Only the owner may change another owner: a manager cannot demote an owner,
 * disable them, or hand someone the owner role.
 */
async function canTouchTarget(
  actor: { role: Role; merchant_id: string },
  targetId: string
): Promise<boolean> {
  if (!targetId) return false;
  const target = await getStaffById(actor.merchant_id, targetId);
  if (!target) return false;
  if (target.role === 'owner' && actor.role !== 'owner') return false;
  return true;
}

export async function inviteStaffAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const { staff, merchant } = await requireRole(['owner', 'manager']);

  const allowed = await limitPublic('invite', { windowMs: 60 * 60_000, max: 10, dayMax: 50 }, staff.merchant_id);
  if (!allowed.ok) return { error: allowed.message };

  const email = String(formData.get('email') ?? '').trim();
  const fullName = String(formData.get('full_name') ?? '').trim();
  const role = String(formData.get('role') ?? 'cashier') as Role;
  const branchId = String(formData.get('branch_id') ?? '');

  if (!email) return { error: 'common.email' };
  if (!['owner', 'manager', 'cashier'].includes(role)) return { error: 'errors.unknown' };
  if (role === 'owner' && staff.role !== 'owner') return { error: 'errors.not_allowed' };
  if (role === 'cashier' && !branchId) return { error: 'staff.branchHint' };

  let invite: { id: string; token: string };
  try {
    invite = await createInvite({
      merchantId: staff.merchant_id,
      email,
      fullName: fullName || null,
      role,
      branchId,
    });
  } catch (error) {
    if (error instanceof RepoError) return { error: `errors.${error.code}` };
    if (String(error).includes('UNIQUE')) return { error: 'auth.emailTaken' };
    throw error;
  }

  const inviteUrl = `${await resolveAppUrl()}/invite/${invite.token}`;

  // Resend is optional: without a key the owner simply copies the link.
  const apiKey = (await getPlatformSetting('resend_api_key')) || process.env.RESEND_API_KEY || null;
  const fromEmail =
    (await getPlatformSetting('resend_from_email')) || process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  const locale = await getLocale();

  const result = await sendInviteEmail({
    to: email,
    merchantName: merchant.name,
    role,
    inviteUrl,
    locale,
    apiKey,
    fromEmail,
  });

  revalidatePath('/staff');
  return { ok: true, inviteUrl, sent: result.sent };
}

export async function newInviteLink(formData: FormData) {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = String(formData.get('id') ?? '');
  if (!id) return;

  await rotateInviteToken(staff.merchant_id, id);
  revalidatePath('/staff');
}

export async function updateStaffRoleAction(formData: FormData) {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = String(formData.get('id') ?? '');
  const role = String(formData.get('role') ?? '') as Role;
  if (!id || !['owner', 'manager', 'cashier'].includes(role)) return;
  if (role === 'owner' && staff.role !== 'owner') return;
  if (!(await canTouchTarget(staff, id))) return;

  await updateStaffRole(staff.merchant_id, id, role);
  revalidatePath('/staff');
}

export async function setStaffStatusAction(formData: FormData) {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '');
  if (!id || !['active', 'disabled'].includes(status)) return;
  if (id === staff.id) return;
  if (!(await canTouchTarget(staff, id))) return;

  await setStaffStatus(staff.merchant_id, id, status as 'active' | 'disabled');
  revalidatePath('/staff');
}

export async function deleteStaffAction(formData: FormData) {
  const { staff } = await requireRole(['owner']);
  const id = String(formData.get('id') ?? '');
  if (!id || id === staff.id) return;

  await deleteStaff(staff.merchant_id, id);
  revalidatePath('/staff');
}


/** One save for the whole staff page: every changed role goes in a single submit. */
export async function saveStaffRolesAction(formData: FormData): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  const roles: Role[] = ['owner', 'manager', 'cashier'];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith('role_')) continue;
    const id = key.slice('role_'.length);
    const role = String(value) as Role;
    if (!id || id === staff.id || !roles.includes(role)) continue;
    if (role === 'owner' && staff.role !== 'owner') continue;
    if (!(await canTouchTarget(staff, id))) continue;
    await updateStaffRole(staff.merchant_id, id, role);
  }
  revalidatePath('/staff');
}
