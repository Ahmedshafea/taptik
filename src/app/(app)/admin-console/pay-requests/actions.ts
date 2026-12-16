'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requirePlatformAdmin } from '@/lib/auth';
import { logAdmin } from '@/lib/admin-audit';
import { BillingError, sendReceipt } from '@/lib/billing/service';
import {
  confirmPaymentRequest,
  createPaymentRequest,
  getPaymentRequest,
  rejectPaymentRequest,
  sendPaymentDetails,
  savedAccount,
} from '@/lib/billing/requests';
import { mailOwnerDetails, mailOwnerRejected } from '@/lib/billing/request-mail';

const str = (formData: FormData, name: string) => String(formData.get(name) ?? '').trim();

function back(id: string, msg: string): never {
  revalidatePath('/admin-console/pay-requests');
  revalidatePath(`/admin-console/pay-requests/${id}`);
  redirect(`/admin-console/pay-requests/${encodeURIComponent(id)}?msg=${msg}&at=${Date.now()}`);
}

async function load(formData: FormData, level: 'any' | 'full' = 'any') {
  const { user } = await requirePlatformAdmin(level);
  const id = str(formData, 'request_id');
  const request = id ? await getPaymentRequest(id) : null;
  if (!request) redirect('/admin-console/pay-requests');
  return { admin: { id: user.id, email: user.email }, request };
}

/** The platform asks a shop to pay (after the trial, say): a request ready for its payment details. */
export async function adminCreateRequestAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const merchantId = str(formData, 'merchant_id');
  let id = '';
  try {
    const request = await createPaymentRequest({
      merchantId,
      planId: str(formData, 'plan_id'),
      months: Number(formData.get('months') ?? 1),
      method: str(formData, 'method'),
      by: user.email,
    });
    id = request.id;
  } catch (error) {
    if (error instanceof BillingError) redirect(`/admin-console/merchants/${encodeURIComponent(merchantId)}?tab=subscription&msg=${error.code}`);
    throw error;
  }
  await logAdmin({ admin: { id: user.id, email: user.email }, merchantId, action: 'pay_request', detail: id });
  back(id, 'created');
}

/** Where to pay, to this shop alone: on its subscription page and by email; the page then offers WhatsApp too. */
export async function sendDetailsAction(formData: FormData): Promise<void> {
  const { admin, request } = await load(formData);
  try {
    if (!(await sendPaymentDetails(request.id, str(formData, 'details') || (await savedAccount(request.method)), admin.email))) back(request.id, 'request_closed');
  } catch (error) {
    if (error instanceof BillingError) back(request.id, error.code);
    throw error;
  }
  const fresh = (await getPaymentRequest(request.id))!;
  const mailed = await mailOwnerDetails(fresh);
  await logAdmin({ admin, merchantId: request.merchant_id, action: 'pay_details_sent', detail: `${request.reference} ${request.method}` });
  back(request.id, mailed ? 'details_sent' : 'details_sent_no_mail');
}

/** The money arrived: the subscription runs, and the invoice goes to the owner. Full admins only. */
export async function confirmRequestAction(formData: FormData): Promise<void> {
  const { admin, request } = await load(formData, 'full');
  const raw = str(formData, 'amount').replace(',', '.');
  const amount = raw === '' ? undefined : Number(raw);
  if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) back(request.id, 'bad_amount');
  let result: Awaited<ReturnType<typeof confirmPaymentRequest>>;
  try {
    result = await confirmPaymentRequest(request.id, admin.email, amount);
  } catch (error) {
    if (error instanceof BillingError) back(request.id, error.code);
    throw error;
  }
  await logAdmin({
    admin,
    merchantId: request.merchant_id,
    action: 'activate',
    detail: `${request.reference} plan=${request.plan_id} months=${request.months} until=${result.periodEnd.slice(0, 10)}`,
  });
  const receipt = await sendReceipt(result.paymentId);
  revalidatePath('/billing');
  back(request.id, receipt.sent ? 'paid_receipt' : 'paid_no_receipt');
}

export async function rejectRequestAction(formData: FormData): Promise<void> {
  const { admin, request } = await load(formData, 'full');
  try {
    if (!(await rejectPaymentRequest(request.id, admin.email, str(formData, 'reason')))) back(request.id, 'request_closed');
  } catch (error) {
    if (error instanceof BillingError) back(request.id, error.code);
    throw error;
  }
  await mailOwnerRejected((await getPaymentRequest(request.id))!);
  await logAdmin({ admin, merchantId: request.merchant_id, action: 'pay_rejected', detail: request.reference, reason: str(formData, 'reason') });
  back(request.id, 'rejected');
}
