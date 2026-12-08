'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { BillingError, changePlan, createCheckout, getSubscriptionRow, simulateTestPayment } from '@/lib/billing/service';

function go(msg: string): never {
  redirect(`/billing?msg=${encodeURIComponent(msg)}`);
}

/** Only the owner changes the plan; the merchant comes from the signed-in staff row. */
export async function changePlanAction(formData: FormData) {
  const { merchant } = await requireRole(['owner']);
  const planId = String(formData.get('plan_id') ?? '');
  let target = '';
  try {
    const result = await changePlan(merchant.id, planId);
    target = result.applied ? '/billing?msg=changed' : result.paymentUrl ?? '/billing?msg=pay_pending';
  } catch (error) {
    if (error instanceof BillingError) go(error.code);
    throw error;
  }
  revalidatePath('/billing');
  revalidatePath('/branches');
  redirect(target);
}

export async function payNowAction() {
  const { merchant } = await requireRole(['owner']);
  const sub = await getSubscriptionRow(merchant.id);
  if (!sub) go('plan_not_found');
  let url: string | null = null;
  try {
    url = (await createCheckout(merchant.id, sub.plan_id, 'checkout')).payment_url;
  } catch (error) {
    if (error instanceof BillingError) go(error.code);
    throw error;
  }
  revalidatePath('/billing');
  redirect(url ?? '/billing');
}

export async function testPayAction(formData: FormData) {
  const { merchant, staff } = await requireRole(['owner']);
  if (!staff.is_platform_admin) go('not_test_mode');
  const id = String(formData.get('payment_id') ?? '');
  const success = String(formData.get('result') ?? 'paid') === 'paid';
  const saveCard = String(formData.get('save_card') ?? '') === 'on';
  let msg = success ? 'paid' : 'declined';
  try {
    const result = await simulateTestPayment(id, merchant.id, { success, saveCard });
    if (result.status !== 200) msg = 'callback_rejected';
  } catch (error) {
    if (error instanceof BillingError) msg = error.code;
    else throw error;
  }
  revalidatePath('/billing');
  revalidatePath('/dashboard');
  redirect(`/billing?msg=${msg}`);
}
