'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { requireApp } from '@/lib/auth';
import { performOperation } from '@/lib/cashier';
import { cashierBlockReason } from '@/lib/billing/entitlements';
import { drainWalletQueue } from '@/lib/wallet/sync';
import { pushCardUpdate } from '@/lib/push';
import { adjustPoints, createCard, createCustomer, RepoError } from '@/lib/repo';

function branchFrom(formData: FormData): string | null {
  const value = String(formData.get('branch_id') ?? '').trim();
  return value || null;
}

function toUrl(
  query: string,
  branch: string | null,
  extra: Record<string, string | number | null | undefined>
): string {
  const search = new URLSearchParams();
  if (query) search.set('q', query);
  if (branch) search.set('branch', branch);
  for (const [key, value] of Object.entries(extra)) {
    if (value === null || value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  return `/cashier?${search.toString()}`;
}

function back(
  query: string,
  branch: string | null,
  msg: string,
  extra: Record<string, string | number | null | undefined> = {}
): never {
  redirect(toUrl(query, branch, { ...extra, msg }));
}

/** Add a stamp or points. Every check happens inside performOperation. */
export async function addOperationAction(formData: FormData) {
  const { staff } = await requireApp();
  const branch = branchFrom(formData);

  const query = String(formData.get('q') ?? '').trim();
  const cardId = String(formData.get('card_id') ?? '');
  const rawAmount = String(formData.get('amount') ?? '').trim();
  const invoiceNumber = String(formData.get('invoice_number') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();
  const approvalEmail = String(formData.get('approval_email') ?? '').trim();
  const approvalPassword = String(formData.get('approval_password') ?? '');

  if (!cardId) back(query, branch, 'errors.card_not_found');

  const result = await performOperation(
    { merchantId: staff.merchant_id, staffId: staff.id, role: staff.role, branchId: branch },
    'earn',
    {
      cardId,
      amount: rawAmount ? Number(rawAmount) : 0,
      invoiceNumber: invoiceNumber || null,
      note: note || null,
      approval: approvalEmail && approvalPassword ? { email: approvalEmail, password: approvalPassword } : null,
    }
  );

  revalidatePath('/cashier');
  after(async () => {
    await drainWalletQueue(3);
    if (result.ok) await pushCardUpdate(cardId, 'earn').catch(() => undefined);
  });

  if (!result.ok) {
    if (result.code === 'too_soon') {
      back(query, branch, 'errors.too_soon', { m: Number(result.details.minutesLeft ?? 0) });
    }
    if (result.code === 'needs_approval') {
      redirect(
        toUrl(query, branch, {
          msg: `errors.${result.code}`,
          approve: cardId,
          amount: rawAmount,
          invoice: invoiceNumber,
          max: result.details.maxAmount,
        })
      );
    }
    back(query, branch, `errors.${result.code}`);
  }

  redirect(
    toUrl(query, branch, {
      msg: 'ok',
      op: 'earn',
      p: result.summary.points,
      s: result.summary.stamps,
      w: result.summary.welcomePoints,
    })
  );
}

/** Redeem a reward. Deducts from the balance inside the same transaction. */
export async function redeemAction(formData: FormData) {
  const { staff } = await requireApp();
  const branch = branchFrom(formData);

  const query = String(formData.get('q') ?? '').trim();
  const cardId = String(formData.get('card_id') ?? '');
  const rewardId = String(formData.get('reward_id') ?? '') || null;
  if (!cardId) back(query, branch, 'errors.card_not_found');

  const result = await performOperation(
    { merchantId: staff.merchant_id, staffId: staff.id, role: staff.role, branchId: branch },
    'redeem',
    { cardId, rewardId }
  );

  revalidatePath('/cashier');
  after(async () => {
    await drainWalletQueue(3);
    if (result.ok) await pushCardUpdate(cardId, 'redeem').catch(() => undefined);
  });
  if (!result.ok) {
    if (result.code === 'too_soon') {
      back(query, branch, 'errors.too_soon', { m: Number(result.details.minutesLeft ?? 0) });
    }
    back(query, branch, `errors.${result.code}`);
  }

  redirect(toUrl(query, branch, { msg: 'ok', op: 'redeem' }));
}

export async function createCustomerAndCard(formData: FormData) {
  const { staff } = await requireApp();
  const branch = branchFrom(formData);
  {
    const stopped = await cashierBlockReason(staff.merchant_id);
    if (stopped) back(String(formData.get('q') ?? ''), branch, `errors.${stopped}`);
  }

  const query = String(formData.get('q') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();
  const name = String(formData.get('full_name') ?? '').trim();
  const programId = String(formData.get('program_id') ?? '') || undefined;
  if (!name || !phone) back(query || phone, branch, 'errors.unknown');

  try {
    const customer = await createCustomer(staff.merchant_id, { fullName: name, phone });
    await createCard(staff.merchant_id, customer.id, programId);
  } catch (error) {
    if (error instanceof RepoError) back(phone, branch, `errors.${error.code}`);
    back(phone, branch, 'errors.unknown');
  }

  revalidatePath('/cashier');
  back(phone, branch, 'ok');
}

export async function issueCardAction(formData: FormData) {
  const { staff } = await requireApp();
  const branch = branchFrom(formData);
  {
    const stopped = await cashierBlockReason(staff.merchant_id);
    if (stopped) back(String(formData.get('q') ?? ''), branch, `errors.${stopped}`);
  }

  const query = String(formData.get('q') ?? '').trim();
  const customerId = String(formData.get('customer_id') ?? '');
  const programId = String(formData.get('program_id') ?? '') || undefined;
  if (!customerId) back(query, branch, 'errors.unknown');

  try {
    await createCard(staff.merchant_id, customerId, programId);
  } catch (error) {
    if (error instanceof RepoError) back(query, branch, `errors.${error.code}`);
    back(query, branch, 'errors.unknown');
  }

  revalidatePath('/cashier');
  back(query, branch, 'ok');
}

export async function adjustPointsAction(formData: FormData) {
  const { staff } = await requireApp();
  const branch = branchFrom(formData);
  {
    const stopped = await cashierBlockReason(staff.merchant_id);
    if (stopped) back(String(formData.get('q') ?? ''), branch, `errors.${stopped}`);
  }
  const query = String(formData.get('q') ?? '').trim();
  if (staff.role === 'cashier') back(query, branch, 'errors.not_allowed');

  const cardId = String(formData.get('card_id') ?? '');
  const points = Number(String(formData.get('points') ?? '0'));
  const note = String(formData.get('note') ?? '').trim();
  if (!cardId) back(query, branch, 'errors.card_not_found');

  try {
    await adjustPoints({
      merchantId: staff.merchant_id,
      cardId,
      points,
      staffId: staff.id,
      note: note || null,
      branchId: branch,
    });
  } catch (error) {
    if (error instanceof RepoError) back(query, branch, `errors.${error.code}`);
    back(query, branch, 'errors.unknown');
  }

  revalidatePath('/cashier');
  back(query, branch, 'ok');
}
