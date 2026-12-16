'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { BillingError, changePlan, createCheckout, getSubscriptionRow, simulateTestPayment } from '@/lib/billing/service';
import { cancelPaymentRequest, createPaymentRequest, getPaymentRequest, submitPayment } from '@/lib/billing/requests';
import { mailPlatformRequest } from '@/lib/billing/request-mail';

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

/* ------------------------------------------------- paying by hand, privately */

/** The owner asks to pay: plan, months and how. The platform answers with where to pay. */
export async function requestPaymentAction(formData: FormData) {
  const { merchant, user } = await requireRole(['owner']);
  let request: Awaited<ReturnType<typeof createPaymentRequest>>;
  try {
    request = await createPaymentRequest({
      merchantId: merchant.id,
      planId: String(formData.get('plan_id') ?? ''),
      months: Number(formData.get('months') ?? 1),
      method: String(formData.get('method') ?? ''),
      by: user.email,
    });
  } catch (error) {
    if (error instanceof BillingError) go(error.code);
    throw error;
  }
  await mailPlatformRequest(request, 'new');
  revalidatePath('/billing');
  go('request_sent');
}

/** The owner paid: the transaction number goes to the platform to check. */
export async function submitPaymentAction(formData: FormData) {
  const { merchant } = await requireRole(['owner']);
  const id = String(formData.get('request_id') ?? '');
  try {
    if (!(await submitPayment(merchant.id, id, String(formData.get('payer_ref') ?? ''), String(formData.get('payer_note') ?? '')))) go('request_closed');
  } catch (error) {
    if (error instanceof BillingError) go(error.code);
    throw error;
  }
  const request = await getPaymentRequest(id, merchant.id);
  if (request) await mailPlatformRequest(request, 'submitted');
  revalidatePath('/billing');
  go('payment_submitted');
}

export async function cancelPaymentRequestAction(formData: FormData) {
  const { merchant } = await requireRole(['owner']);
  await cancelPaymentRequest(merchant.id, String(formData.get('request_id') ?? ''));
  revalidatePath('/billing');
  go('request_canceled');
}
