import { all, newId, nowIso, one, run } from '../db';
import { getBillingConfig } from '../platform-config';
import { activateManually, BillingError, getPlan, getSubscriptionRow, planPriceFor, type PaymentMethod } from './service';

/**
 * Paying by hand, privately. The shop asks to pay; the platform sends that shop
 * alone the account to pay to; the shop pays and sends the transaction number;
 * a full admin confirms and only then is the subscription extended.
 * The platform's accounts are never shown on a page every shop can see.
 */

export const REQUEST_METHODS = ['instapay', 'vodafone', 'bank', 'paypal'] as const;
export type RequestMethod = (typeof REQUEST_METHODS)[number];
export const REQUEST_MONTHS = [1, 3, 6, 12] as const;
export type RequestStatus = 'requested' | 'details_sent' | 'submitted' | 'paid' | 'rejected' | 'canceled';
export const OPEN_STATUSES: RequestStatus[] = ['requested', 'details_sent', 'submitted'];

export interface PaymentRequest {
  id: string;
  merchant_id: string;
  merchant_name?: string;
  merchant_phone?: string | null;
  merchant_country?: string | null;
  ref_no: number;
  reference: string;
  plan_id: string;
  months: number;
  amount: number;
  currency: string;
  method: RequestMethod;
  status: RequestStatus;
  requested_by: string | null;
  pay_details: string | null;
  details_sent_at: string | null;
  payer_ref: string | null;
  payer_note: string | null;
  submitted_at: string | null;
  payment_id: string | null;
  decided_by: string | null;
  decided_at: string | null;
  reject_reason: string | null;
  created_at: string;
  updated_at: string;
}

/** What the shop writes in the transfer's note so the money is matched to it. */
export const referenceOf = (refNo: number) => `TT-${refNo}`;

function mapRow(row: Record<string, unknown>): PaymentRequest {
  const refNo = Number(row.ref_no);
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    merchant_name: row.merchant_name === undefined ? undefined : String(row.merchant_name ?? ''),
    merchant_phone: (row.merchant_phone as string | null | undefined) ?? null,
    merchant_country: (row.merchant_country as string | null | undefined) ?? null,
    ref_no: refNo,
    reference: referenceOf(refNo),
    plan_id: String(row.plan_id),
    months: Number(row.months),
    amount: Number(row.amount_cents) / 100,
    currency: String(row.currency),
    method: String(row.method) as RequestMethod,
    status: String(row.status) as RequestStatus,
    requested_by: (row.requested_by as string | null) ?? null,
    pay_details: (row.pay_details as string | null) ?? null,
    details_sent_at: (row.details_sent_at as string | null) ?? null,
    payer_ref: (row.payer_ref as string | null) ?? null,
    payer_note: (row.payer_note as string | null) ?? null,
    submitted_at: (row.submitted_at as string | null) ?? null,
    payment_id: (row.payment_id as string | null) ?? null,
    decided_by: (row.decided_by as string | null) ?? null,
    decided_at: (row.decided_at as string | null) ?? null,
    reject_reason: (row.reject_reason as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

const SELECT = `select r.*, m.name as merchant_name, m.phone as merchant_phone, m.country as merchant_country
                  from payment_requests r join merchants m on m.id = r.merchant_id`;

/** The price of `months` on a plan for this shop: its own agreed price when it has one, else the list price. */
export async function requestAmount(merchantId: string, planId: string, months: number, currency: string): Promise<number | null> {
  const sub = await getSubscriptionRow(merchantId);
  const custom = sub && sub.plan_id === planId && sub.custom_price !== null && sub.custom_price !== undefined ? Number(sub.custom_price) : null;
  const monthly = custom ?? (await planPriceFor(planId, currency));
  if (monthly === null || !(monthly > 0)) return null;
  return Math.round(monthly * months * 100) / 100;
}

export async function createPaymentRequest(input: {
  merchantId: string;
  planId: string;
  months: number;
  method: string;
  by: string;
}): Promise<PaymentRequest> {
  if (!(REQUEST_METHODS as readonly string[]).includes(input.method)) throw new BillingError('bad_method');
  const months = (REQUEST_MONTHS as readonly number[]).includes(input.months) ? input.months : 1;
  const plan = await getPlan(input.planId);
  if (!plan) throw new BillingError('plan_not_found');
  const shop = await one<{ currency: string }>('select currency from merchants where id = ?', [input.merchantId]);
  const currency = shop?.currency ?? 'EGP';
  const amount = await requestAmount(input.merchantId, plan.id, months, currency);
  if (amount === null) throw new BillingError('plan_not_priced');
  if (await openRequest(input.merchantId)) throw new BillingError('request_open');
  const id = newId();
  const time = nowIso();
  try {
    await run(
      `insert into payment_requests (id, merchant_id, ref_no, plan_id, months, amount_cents, currency, method, status, requested_by, created_at, updated_at)
       values (?, ?, (select coalesce(max(ref_no), 1000) + 1 from payment_requests), ?, ?, ?, ?, ?, 'requested', ?, ?, ?)`,
      [id, input.merchantId, plan.id, months, Math.round(amount * 100), currency, input.method, input.by, time, time]
    );
  } catch (error) {
    // two clicks at once: the unique open request keeps only one
    if (/payment_requests_one_open/.test(String((error as Error).message))) throw new BillingError('request_open');
    throw error;
  }
  return (await getPaymentRequest(id))!;
}

export async function getPaymentRequest(id: string, merchantId?: string): Promise<PaymentRequest | null> {
  const row = await one<Record<string, unknown>>(`${SELECT} where r.id = ?${merchantId ? ' and r.merchant_id = ?' : ''}`, merchantId ? [id, merchantId] : [id]);
  return row ? mapRow(row) : null;
}

/** The shop's request still under way, if any. */
export async function openRequest(merchantId: string): Promise<PaymentRequest | null> {
  const row = await one<Record<string, unknown>>(
    `${SELECT} where r.merchant_id = ? and r.status in ('requested', 'details_sent', 'submitted') order by r.created_at desc limit 1`,
    [merchantId]
  );
  return row ? mapRow(row) : null;
}

/** The shop's latest request whatever its state, to tell the owner how the last one ended. */
export async function latestRequest(merchantId: string): Promise<PaymentRequest | null> {
  const row = await one<Record<string, unknown>>(`${SELECT} where r.merchant_id = ? order by r.created_at desc limit 1`, [merchantId]);
  return row ? mapRow(row) : null;
}

export async function listPaymentRequests(filter: 'open' | 'all' = 'open', merchantId?: string, limit = 100): Promise<PaymentRequest[]> {
  const where = [filter === 'open' ? "r.status in ('requested', 'details_sent', 'submitted')" : '1 = 1'];
  const params: string[] = [];
  if (merchantId) {
    where.push('r.merchant_id = ?');
    params.push(merchantId);
  }
  const rows = await all<Record<string, unknown>>(
    `${SELECT} where ${where.join(' and ')}
      order by case r.status when 'submitted' then 0 when 'requested' then 1 when 'details_sent' then 2 else 3 end, r.updated_at desc limit ?`,
    [...params, limit]
  );
  return rows.map(mapRow);
}

export async function countOpenRequests(): Promise<{ toSend: number; toConfirm: number }> {
  const row = await one<{ to_send: number; to_confirm: number }>(
    `select count(*) filter (where status = 'requested')::int as to_send, count(*) filter (where status = 'submitted')::int as to_confirm
       from payment_requests`
  );
  return { toSend: Number(row?.to_send ?? 0), toConfirm: Number(row?.to_confirm ?? 0) };
}

/** The account to pay to, as the platform saved it for this way of paying; a starting point the admin can edit. */
export async function savedAccount(method: RequestMethod): Promise<string> {
  const rules = await getBillingConfig();
  return method === 'instapay' ? rules.payInstapay : method === 'vodafone' ? rules.payVodafone : method === 'bank' ? rules.payBank : rules.payPaypal;
}

/** The platform sends the shop where to pay. Sending again replaces what was sent. */
export async function sendPaymentDetails(id: string, details: string, by: string): Promise<boolean> {
  const text = details.trim().slice(0, 2000);
  if (!text) throw new BillingError('details_empty');
  const time = nowIso();
  const row = await one<{ id: string }>(
    `update payment_requests set pay_details = ?, details_sent_at = ?, details_by = ?, status = case when status = 'submitted' then status else 'details_sent' end, updated_at = ?
      where id = ? and status in ('requested', 'details_sent', 'submitted') returning id`,
    [text, time, by, time, id]
  );
  return Boolean(row);
}

/** The shop paid: the transaction number (and a note) go to the platform to check. */
export async function submitPayment(merchantId: string, id: string, payerRef: string, note: string): Promise<boolean> {
  const ref = payerRef.trim().slice(0, 120);
  if (!ref) throw new BillingError('ref_required');
  const time = nowIso();
  const row = await one<{ id: string }>(
    `update payment_requests set payer_ref = ?, payer_note = ?, submitted_at = ?, status = 'submitted', updated_at = ?
      where id = ? and merchant_id = ? and status in ('details_sent', 'submitted') returning id`,
    [ref, note.trim().slice(0, 500) || null, time, time, id, merchantId]
  );
  return Boolean(row);
}

export async function cancelPaymentRequest(merchantId: string, id: string): Promise<void> {
  await run(
    `update payment_requests set status = 'canceled', updated_at = ? where id = ? and merchant_id = ? and status in ('requested', 'details_sent')`,
    [nowIso(), id, merchantId]
  );
}

const METHOD_OF: Record<RequestMethod, PaymentMethod> = { instapay: 'instapay', vodafone: 'vodafone', bank: 'bank', paypal: 'other' };

/**
 * A full admin saw the money arrive: the subscription runs for the months asked,
 * as an ordinary manual payment with the next invoice number.
 */
export async function confirmPaymentRequest(id: string, by: string, amountOverride?: number): Promise<{ paymentId: string; periodEnd: string }> {
  const request = await getPaymentRequest(id);
  if (!request || !OPEN_STATUSES.includes(request.status)) throw new BillingError('request_closed');
  // claim it first so two admins can't confirm the same request twice
  const claimed = await one<{ id: string }>(
    `update payment_requests set status = 'paid', decided_by = ?, decided_at = ?, updated_at = ? where id = ? and status in ('requested', 'details_sent', 'submitted') returning id`,
    [by, nowIso(), nowIso(), id]
  );
  if (!claimed) throw new BillingError('request_closed');
  const amount = amountOverride !== undefined && Number.isFinite(amountOverride) && amountOverride >= 0 ? amountOverride : request.amount;
  const result = await activateManually(request.merchant_id, request.plan_id, request.months, amount, {
    method: METHOD_OF[request.method],
    note: [request.reference, request.method === 'paypal' ? 'PayPal' : null, request.payer_ref].filter(Boolean).join(' · '),
    recordedBy: by,
  });
  await run('update payment_requests set payment_id = ? where id = ?', [result.paymentId, id]);
  return result;
}

export async function rejectPaymentRequest(id: string, by: string, reason: string): Promise<boolean> {
  const text = reason.trim().slice(0, 500);
  if (!text) throw new BillingError('reason_required');
  const time = nowIso();
  const row = await one<{ id: string }>(
    `update payment_requests set status = 'rejected', reject_reason = ?, decided_by = ?, decided_at = ?, updated_at = ?
      where id = ? and status in ('requested', 'details_sent', 'submitted') returning id`,
    [text, by, time, time, id]
  );
  return Boolean(row);
}
