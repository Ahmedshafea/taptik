'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requirePlatformAdmin } from '@/lib/auth';
import { logAdmin } from '@/lib/admin-audit';
import { deliverMail, sendInviteEmail } from '@/lib/email';
import { releaseBlock } from '@/lib/rate-limit';
import { mailEscalation } from '@/lib/support-mail';
import {
  addShopNote,
  createPasswordReset,
  getAppBaseUrl,
  getMerchantAdmin,
  getStaffById,
  reopenCancelledOrder,
  resolveShopNote,
  rotateInviteToken,
} from '@/lib/repo';

/*
 * The fixes support may make on a shop without entering it. Each one is small,
 * reaches only the person it is for (an email to their own address, never a link
 * on the admin's screen) and is written to the shop's record with the admin's name.
 */

const str = (formData: FormData, name: string) => String(formData.get(name) ?? '').trim();

function back(id: string, msg: string, tab: 'overview' | 'support' | 'notes'): never {
  revalidatePath(`/admin-console/merchants/${id}`);
  redirect(`/admin-console/merchants/${encodeURIComponent(id)}?tab=${tab}&msg=${msg}&at=${Date.now()}`);
}

async function context(formData: FormData, level: 'any' | 'full' = 'any') {
  const { user } = await requirePlatformAdmin(level);
  const id = str(formData, 'merchant_id');
  const view = id ? await getMerchantAdmin(id) : null;
  if (!view) redirect('/admin-console/merchants');
  return { admin: { id: user.id, email: user.email }, id, view };
}

const appUrl = async () => (await getAppBaseUrl()).replace(/\/$/, '');

/** The owner forgot the password: the reset link goes to the owner's own email, never to the admin. */
export async function supportResetEmailAction(formData: FormData): Promise<void> {
  const { admin, id, view } = await context(formData);
  const owner = view.owner;
  if (!owner?.user_id) back(id, 'no_owner', 'overview');
  const token = await createPasswordReset(owner.user_id);
  const result = await deliverMail({
    to: owner.email,
    subject: 'إعادة تعيين كلمة المرور',
    text: `طلبت من فريق الدعم رابط لتغيير كلمة المرور. افتح الرابط ده واختار كلمة مرور جديدة. الرابط صالح لمدة ساعة ولمرة واحدة:\n${await appUrl()}/reset-password/${token}\n\nلو مش انت اللي طلبت، تجاهل الرسالة.`,
  });
  await logAdmin({ admin, merchantId: id, action: 'owner_reset_email', detail: `${owner.email} ${result.sent ? 'sent' : 'failed'}` });
  back(id, result.sent ? 'reset_sent' : 'mail_failed', 'overview');
}

/** A member is locked out after too many wrong passwords: lift the block early. */
export async function supportUnlockAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData);
  const member = await getStaffById(id, str(formData, 'staff_id'));
  if (!member) back(id, 'failed', 'support');
  const lifted = await releaseBlock('login-account', member.email.toLowerCase());
  if (lifted) await logAdmin({ admin, merchantId: id, action: 'unlock', detail: member.email });
  back(id, lifted ? 'unlocked' : 'not_locked', 'support');
}

/** An invited member lost the email: a fresh invite goes to their own address. */
export async function supportResendInviteAction(formData: FormData): Promise<void> {
  const { admin, id, view } = await context(formData);
  const member = await getStaffById(id, str(formData, 'staff_id'));
  if (!member || member.status !== 'invited') back(id, 'failed', 'support');
  await rotateInviteToken(id, member.id);
  const fresh = await getStaffById(id, member.id);
  if (!fresh?.invite_token) back(id, 'failed', 'support');
  const result = await sendInviteEmail({
    to: fresh.email,
    merchantName: view.merchant.name,
    role: fresh.role,
    inviteUrl: `${await appUrl()}/invite/${fresh.invite_token}`,
    locale: view.merchant.default_locale || 'ar',
  });
  await logAdmin({ admin, merchantId: id, action: 'invite_resent', detail: `${fresh.email} ${result.sent ? 'sent' : 'failed'}` });
  back(id, result.sent ? 'invite_sent' : 'mail_failed', 'support');
}

/** An order cancelled by mistake goes back to "new"; only one that touched no points or reward. */
export async function supportReopenOrderAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData);
  const reason = str(formData, 'reason').slice(0, 500);
  if (!reason) back(id, 'reason_required', 'support');
  const number = await reopenCancelledOrder(id, str(formData, 'order_id'));
  if (number === null) back(id, 'cannot_reopen', 'support');
  await logAdmin({ admin, merchantId: id, action: 'order_reopen', detail: `#${number}`, reason });
  revalidatePath('/orders');
  back(id, 'order_reopened', 'support');
}

/** A dated note on the shop; ticked "for the admins" it lands in their queue and inbox. */
export async function addShopNoteAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData);
  const body = str(formData, 'body');
  if (!body) back(id, 'note_empty', 'notes');
  const escalated = formData.get('escalate') !== null;
  await addShopNote({ merchantId: id, userId: admin.id, email: admin.email, body, escalated });
  if (escalated) {
    await logAdmin({ admin, merchantId: id, action: 'escalated', detail: body.slice(0, 300) });
    await mailEscalation({ merchantId: id, what: body, by: admin.email, path: `/admin-console/merchants/${id}?tab=notes` });
  }
  back(id, escalated ? 'escalated' : 'note_saved', 'notes');
}

/** A full admin closes an escalated note once it is dealt with. */
export async function resolveShopNoteAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData, 'full');
  await resolveShopNote(id, str(formData, 'note_id'), admin.email);
  await logAdmin({ admin, merchantId: id, action: 'escalation_resolved', detail: str(formData, 'note_id') });
  revalidatePath('/admin-console/support');
  back(id, 'resolved', 'notes');
}
