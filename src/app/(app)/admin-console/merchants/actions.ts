'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requirePlatformAdmin, SESSION_COOKIE, setSessionCookie, cookieSecure } from '@/lib/auth';
import { logAdmin } from '@/lib/admin-audit';
import {
  activateManually,
  extendTo,
  PAYMENT_METHODS,
  sendReceipt,
  setCustomPrice,
  setPlanFree,
  startTrial,
  stopManually,
  type PaymentMethod,
} from '@/lib/billing/service';
import { FEATURES } from '@/lib/billing/entitlements';
import {
  createBranchByAdmin,
  createImpersonationSession,
  deleteBranchByAdmin,
  deleteMerchantFully,
  deleteSession,
  getMerchantAdmin,
  getSessionImpersonator,
  getSessionUser,
  getStaffByUserId,
  RepoError,
  setBranchActiveByAdmin,
  setMerchantArchived,
  setMerchantLogo,
  setMerchantOverrides,
  updateMerchantByAdmin,
} from '@/lib/repo';
import { releaseMedia, saveLogo } from '@/lib/uploads';

const RETURN_COOKIE = 'admin_return';

const str = (formData: FormData, name: string) => String(formData.get(name) ?? '').trim();

// each result lands back on the tab its form lives in
const TAB_OF: Record<string, string> = { exceptions: 'exceptions', data: 'data', branches: 'data', danger: 'data', audit: 'audit' };

function back(id: string, msg: string, anchor = ''): never {
  revalidatePath('/admin-console/merchants');
  revalidatePath(`/admin-console/merchants/${id}`);
  const tab = TAB_OF[anchor] ? `&tab=${TAB_OF[anchor]}` : '';
  // the time makes every result a new address, so the same message twice still shows as new
  redirect(`/admin-console/merchants/${encodeURIComponent(id)}?msg=${msg}${tab}&at=${Date.now()}${anchor ? `#${anchor}` : ''}`);
}

async function context(formData: FormData, level: 'any' | 'full' = 'full') {
  const { user } = await requirePlatformAdmin(level);
  const id = str(formData, 'merchant_id');
  const view = id ? await getMerchantAdmin(id) : null;
  if (!view) redirect('/admin-console/merchants');
  return { admin: { id: user.id, email: user.email }, id, view };
}

/** Records a transfer and runs the plan for the months paid; optionally emails the receipt. */
export async function adminActivateAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData);
  const planId = str(formData, 'plan_id');
  const months = Number(formData.get('months') ?? 1);
  const rawAmount = str(formData, 'amount');
  const amount = rawAmount === '' ? Number.NaN : Number(rawAmount.replace(',', '.'));
  if (rawAmount !== '' && (!Number.isFinite(amount) || amount < 0)) back(id, 'bad_amount', 'subscription');
  const methodRaw = str(formData, 'method');
  const method = (PAYMENT_METHODS as readonly string[]).includes(methodRaw) ? (methodRaw as PaymentMethod) : null;
  const note = str(formData, 'note') || null;
  let result: Awaited<ReturnType<typeof activateManually>>;
  try {
    result = await activateManually(id, planId, months, amount, { method, note, recordedBy: admin.email });
  } catch {
    back(id, 'failed', 'subscription');
  }
  await logAdmin({
    admin,
    merchantId: id,
    action: 'activate',
    detail: `plan=${planId} months=${months} amount=${rawAmount || 'list'} method=${method ?? '-'} until=${result.periodEnd.slice(0, 10)}`,
    reason: note,
  });
  if (formData.get('send_receipt') !== null) {
    const sent = await sendReceipt(result.paymentId);
    back(id, sent.sent ? 'activated_receipt' : 'activated_no_receipt', 'subscription');
  }
  back(id, 'activated', 'subscription');
}

export async function adminExtendAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData);
  const day = str(formData, 'until');
  const reason = str(formData, 'reason');
  if (!reason) back(id, 'reason_required', 'subscription');
  let end = '';
  try {
    end = await extendTo(id, day);
  } catch {
    back(id, 'bad_date', 'subscription');
  }
  await logAdmin({ admin, merchantId: id, action: 'extend', detail: `until=${end.slice(0, 10)}`, reason });
  back(id, 'extended', 'subscription');
}

export async function adminChangePlanAction(formData: FormData): Promise<void> {
  const { admin, id, view } = await context(formData);
  const planId = str(formData, 'plan_id');
  const reason = str(formData, 'reason');
  if (!reason) back(id, 'reason_required', 'subscription');
  try {
    await setPlanFree(id, planId);
  } catch {
    back(id, 'failed', 'subscription');
  }
  await logAdmin({ admin, merchantId: id, action: 'change_plan', detail: `${view.sub?.plan_id ?? '-'} → ${planId}`, reason });
  back(id, 'plan_changed', 'subscription');
}

export async function adminTrialAction(formData: FormData): Promise<void> {
  // a trial changes the subscription, so it is for full admins only
  const { admin, id } = await context(formData);
  const days = Number(formData.get('days') ?? 14);
  const planId = str(formData, 'plan_id') || null;
  await startTrial(id, days, planId);
  await logAdmin({ admin, merchantId: id, action: 'trial', detail: `days=${days} plan=${planId ?? '-'}`, reason: str(formData, 'reason') || null });
  back(id, 'trial', 'subscription');
}

export async function adminStopAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData);
  const reason = str(formData, 'reason');
  if (!reason) back(id, 'reason_required', 'subscription');
  await stopManually(id);
  await logAdmin({ admin, merchantId: id, action: 'stop', reason });
  back(id, 'stopped', 'subscription');
}

/** Price, features and limits for this shop only. */
export async function adminExceptionsAction(formData: FormData): Promise<void> {
  const { admin, id, view } = await context(formData);
  const priceRaw = str(formData, 'custom_price');
  const price = priceRaw === '' ? null : Number(priceRaw.replace(',', '.'));
  if (price !== null && (!Number.isFinite(price) || price < 0)) back(id, 'bad_amount', 'exceptions');

  const features = formData.getAll('extra_features').map(String).filter((f) => (FEATURES as readonly string[]).includes(f));
  const limits: Record<string, number> = {};
  for (const key of ['branches', 'items', 'staff', 'tables', 'customers']) {
    const raw = str(formData, `limit_${key}`);
    if (!raw) continue;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1) back(id, 'bad_limit', 'exceptions');
    limits[key] = value;
  }
  await setCustomPrice(id, price === null ? null : Math.round(price * 100) / 100);
  await setMerchantOverrides(id, features, limits);
  await logAdmin({
    admin,
    merchantId: id,
    action: 'exceptions',
    detail: `price=${price ?? 'plan'} (was ${view.sub?.custom_price ?? 'plan'}) features=${features.join(',') || '-'} limits=${JSON.stringify(limits)}`,
    reason: str(formData, 'reason') || null,
  });
  back(id, 'exceptions_saved', 'exceptions');
}

export async function adminShopDataAction(formData: FormData): Promise<void> {
  const { admin, id, view } = await context(formData, 'any');
  const name = str(formData, 'name');
  if (!name) back(id, 'name_required', 'data');
  const phone = str(formData, 'phone').replace(/[^\d+]/g, '') || null;
  await updateMerchantByAdmin(id, { name, phone });

  const file = formData.get('logo');
  const oldLogo = view.merchant.logo_url;
  if (file instanceof File && file.size > 0) {
    try {
      await setMerchantLogo(id, await saveLogo(file, 'logo'));
    } catch {
      back(id, 'bad_logo', 'data');
    }
    if (oldLogo) await releaseMedia(oldLogo);
  } else if (formData.get('remove_logo') !== null && oldLogo) {
    await setMerchantLogo(id, null);
    await releaseMedia(oldLogo);
  }
  const changed = [
    name !== view.merchant.name ? `name: ${view.merchant.name} → ${name}` : '',
    phone !== (view.merchant.phone ?? null) ? `phone: ${view.merchant.phone ?? '-'} → ${phone ?? '-'}` : '',
    file instanceof File && file.size > 0 ? 'logo' : formData.get('remove_logo') !== null ? 'logo removed' : '',
  ].filter(Boolean);
  if (changed.length > 0) await logAdmin({ admin, merchantId: id, action: 'shop_data', detail: changed.join(' · ') });
  revalidatePath('/', 'layout');
  back(id, 'data_saved', 'data');
}

export async function adminBranchAction(formData: FormData): Promise<void> {
  const op = str(formData, 'op');
  // support may add a branch; switching one off or deleting it takes the menu down, so full admins only
  const { admin, id } = await context(formData, op === 'add' ? 'any' : 'full');
  const branchId = str(formData, 'branch_id');
  try {
    if (op === 'add') {
      const name = str(formData, 'branch_name');
      if (!name) back(id, 'name_required', 'branches');
      await createBranchByAdmin(id, name.slice(0, 80));
      await logAdmin({ admin, merchantId: id, action: 'branch_add', detail: name });
    } else if (op === 'on' || op === 'off') {
      await setBranchActiveByAdmin(id, branchId, op === 'on');
      await logAdmin({ admin, merchantId: id, action: op === 'on' ? 'branch_on' : 'branch_off', detail: branchId });
    } else if (op === 'delete') {
      await deleteBranchByAdmin(id, branchId);
      await logAdmin({ admin, merchantId: id, action: 'branch_delete', detail: branchId });
    }
  } catch (error) {
    if (error instanceof RepoError) back(id, error.code, 'branches');
    throw error;
  }
  back(id, 'branches_saved', 'branches');
}

export async function adminResendReceiptAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData, 'any');
  const paymentId = str(formData, 'payment_id');
  const sent = await sendReceipt(paymentId);
  await logAdmin({ admin, merchantId: id, action: 'receipt', detail: `${paymentId} → ${sent.to ?? '-'} ${sent.sent ? 'sent' : 'failed'}` });
  back(id, sent.sent ? 'receipt_sent' : 'receipt_failed', 'payments');
}

/** Archiving stops the plan and hides the shop from the list; nothing is deleted. */
export async function adminArchiveAction(formData: FormData): Promise<void> {
  const { admin, id } = await context(formData);
  const archive = str(formData, 'archive') === '1';
  const reason = str(formData, 'reason');
  if (archive && !reason) back(id, 'reason_required', 'danger');
  if (archive) await stopManually(id);
  await setMerchantArchived(id, archive);
  await logAdmin({ admin, merchantId: id, action: archive ? 'archive' : 'unarchive', reason: reason || null });
  back(id, archive ? 'archived' : 'unarchived', 'danger');
}

/** Deletes the shop for good; the admin types the shop's name to confirm. */
export async function adminDeleteAction(formData: FormData): Promise<void> {
  const { admin, id, view } = await context(formData);
  const reason = str(formData, 'reason');
  if (str(formData, 'confirm_name') !== view.merchant.name.trim()) back(id, 'confirm_name', 'danger');
  if (!reason) back(id, 'reason_required', 'danger');
  await logAdmin({ admin, merchantId: id, action: 'delete', detail: `${view.merchant.name} (${view.owner?.email ?? '-'})`, reason });
  await deleteMerchantFully(id);
  revalidatePath('/admin-console/merchants');
  redirect('/admin-console/merchants?deleted=1');
}

/**
 * Deletes several shops at once from the shops list. The admin ticks the shops,
 * writes a reason and types the number of shops ticked to confirm; each one is
 * logged on its own, then deleted with its accounts and pictures. The platform
 * console is never deleted.
 */
export async function adminBulkDeleteAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  const admin = { id: user.id, email: user.email };
  const ids = [...new Set(formData.getAll('ids').map((value) => String(value)).filter((value) => /^[A-Za-z0-9-]{1,64}$/.test(value)))].slice(0, 200);
  const reason = str(formData, 'reason');
  const typed = str(formData, 'confirm_count').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const fail = (code: string): never => redirect(`/admin-console/merchants?bulk=${code}&at=${Date.now()}`);
  if (ids.length === 0) fail('none');
  if (!reason) fail('reason_required');
  if (typed !== String(ids.length)) fail('confirm_count');
  let deleted = 0;
  for (const id of ids) {
    const view = await getMerchantAdmin(id);
    if (!view || view.merchant.slug === 'platform-console') continue;
    await logAdmin({ admin, merchantId: id, action: 'delete', detail: `${view.merchant.name} (${view.owner?.email ?? '-'})`, reason });
    await deleteMerchantFully(id);
    deleted += 1;
  }
  revalidatePath('/admin-console/merchants');
  redirect(`/admin-console/merchants?deleted=${deleted}`);
}

/** Opens the shop's dashboard as its owner, for up to 3 hours. The admin's own session is kept to come back to. */
/**
 * Enters the shop as its owner, for support. Inside, every owner action is open
 * (billing, staff, settings, data), so this needs a full admin: a support admin
 * would otherwise gain more than the console itself lets them do.
 */
export async function adminImpersonateAction(formData: FormData): Promise<void> {
  const { admin, id, view } = await context(formData, 'full');
  if (!view.owner?.user_id) back(id, 'no_owner');
  const store = await cookies();
  const adminToken = store.get(SESSION_COOKIE)?.value ?? '';
  const token = await createImpersonationSession(view.owner.user_id, admin.id);
  await logAdmin({ admin, merchantId: id, action: 'impersonate', detail: view.owner.email });
  store.set(RETURN_COOKIE, adminToken, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 3 * 60 * 60, secure: cookieSecure() });
  await setSessionCookie(token);
  redirect('/dashboard');
}

/** Ends a support session and goes back to the admin's own account. */
export async function endImpersonationAction(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value ?? '';
  const helper = await getSessionImpersonator(token);
  const returnToken = store.get(RETURN_COOKIE)?.value ?? '';
  const ownerUser = helper ? await getSessionUser(token) : null;
  const merchantId = ownerUser ? (await getStaffByUserId(ownerUser.id))?.merchant_id ?? null : null;
  if (helper) await deleteSession(token);
  store.delete(RETURN_COOKIE);

  const adminUser = returnToken ? await getSessionUser(returnToken) : null;
  const adminStaff = adminUser ? await getStaffByUserId(adminUser.id) : null;
  if (adminUser && adminStaff?.is_platform_admin && helper && adminUser.id === helper.admin_id) {
    await setSessionCookie(returnToken);
    await logAdmin({ admin: { id: adminUser.id, email: adminUser.email }, merchantId, action: 'impersonate_end' });
    redirect(merchantId ? `/admin-console/merchants/${merchantId}` : '/admin-console/merchants');
  }
  store.delete(SESSION_COOKIE);
  redirect('/login');
}
