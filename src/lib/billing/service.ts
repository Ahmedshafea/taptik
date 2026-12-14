import { vercelBaseUrl } from '@/lib/app-url';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { all, newId, nowIso, one, run, write } from '../db';
import { deliverMail } from '../email';
import { getPlatformSetting } from '../repo';
import { DAY_MS, getEntitlement, PERIOD_DAYS, RENEW_NOTICE_DAYS } from './entitlements';
import { getBillingConfig, type BillingConfig } from '../platform-config';
import { whatsappNumber } from '../whatsapp';
import {
  activeHmacSecret,
  chargeSavedCard,
  checkoutUrl,
  computeHmac,
  createIntention,
  getPaymobConfig,
  hmacString,
  PaymobError,
  TOKEN_HMAC_FIELDS,
  TRANSACTION_HMAC_FIELDS,
  verifyHmac,
  type PaymobConfig,
} from './paymob';

export class BillingError extends Error {
  constructor(public code: string, public detail = '') {
    super(code);
    this.name = 'BillingError';
  }
}

export interface SubscriptionRow {
  id: string;
  merchant_id: string;
  plan_id: string;
  status: 'pending' | 'trialing' | 'active' | 'past_due' | 'canceled';
  price_per_month: number;
  custom_price: number | null;
  currency: string;
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string | null;
  provider: string;
  card_token: string | null;
  card_masked: string | null;
  card_brand: string | null;
  renewal_notice_for: string | null;
}

export interface PlanLite {
  id: string;
  name: string;
  price: number;
  currency: string;
}

export interface PaymentRow {
  id: string;
  merchant_id: string;
  plan_id: string;
  amount_cents: number;
  currency: string;
  kind: string;
  provider: 'paymob' | 'test' | 'manual';
  status: 'pending' | 'paid' | 'failed';
  method: string | null;
  invoice_no: number | null;
  months: number | null;
  note: string | null;
  special_reference: string;
  provider_order_id: string | null;
  provider_txn_id: string | null;
  payment_url: string | null;
  error: string | null;
  paid_at: string | null;
  created_at: string;
}

export async function getSubscriptionRow(merchantId: string): Promise<SubscriptionRow | null> {
  return one<SubscriptionRow>('select * from subscriptions where merchant_id = ?', [merchantId]);
}

export async function getPlan(planId: string): Promise<PlanLite | null> {
  return one<PlanLite>('select id, name, price, currency from plans where id = ? and is_active = 1', [planId]);
}

/** Any plan, shown or hidden: the admin may put one shop on a plan that is no longer sold. */
export async function getPlanAny(planId: string): Promise<PlanLite | null> {
  return one<PlanLite>('select id, name, price, currency from plans where id = ?', [planId]);
}

/** The plan's price in one currency, or null when that currency has no price yet. */
export async function planPriceFor(planId: string, currency: string): Promise<number | null> {
  const row = await one<{ price: number }>('select price from plan_prices where plan_id = ? and currency = ?', [
    planId,
    currency.toUpperCase(),
  ]);
  return row ? Number(row.price) : null;
}

/** Every amount on the billing screens is in the merchant's own currency. */
async function merchantCurrency(merchantId: string): Promise<string> {
  const row = await one<{ currency: string }>('select currency from merchants where id = ?', [merchantId]);
  return String(row?.currency ?? 'EGP').toUpperCase();
}

export async function listPayments(merchantId: string, limit = 20): Promise<PaymentRow[]> {
  return all<PaymentRow>('select * from payments where merchant_id = ? order by created_at desc limit ?', [merchantId, limit]);
}

export async function pendingPayment(merchantId: string): Promise<PaymentRow | null> {
  return one<PaymentRow>(
    "select * from payments where merchant_id = ? and status = 'pending' and payment_url is not null order by created_at desc limit 1",
    [merchantId]
  );
}

export async function publicBase(): Promise<string> {
  const raw = (process.env.APP_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? '').trim() || (await getPlatformSetting('app_url')) || vercelBaseUrl() || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

async function ownerContact(merchantId: string) {
  return one<{ email: string; full_name: string | null; phone: string | null }>(
    "select email, full_name, phone from staff where merchant_id = ? and role = 'owner' and status = 'active' order by created_at asc limit 1",
    [merchantId]
  );
}

/* --------------------------------------------------------------- checkout */

export async function createCheckout(
  merchantId: string,
  planId: string,
  kind: 'checkout' | 'renewal_link' | 'renewal_card' | 'upgrade' = 'checkout',
  /** an upgrade charges only the difference for the days left, not the plan price */
  upgrade?: { amountCents: number; note: string }
): Promise<PaymentRow> {
  const plan = await getPlan(planId);
  if (!plan) throw new BillingError('plan_not_found');
  const cfg = await getPaymobConfig();
  const currency = await merchantCurrency(merchantId);
  const price = await planPriceFor(plan.id, currency);
  // No price in the shop's currency means nothing can be charged yet.
  if (price === null || price <= 0) throw new BillingError('plan_not_priced');
  const amountCents = upgrade ? upgrade.amountCents : Math.round(price * 100);
  const id = newId();
  const reference = `sub_${id.replace(/-/g, '')}`;
  const time = nowIso();
  const provider = cfg.mode === 'live' ? 'paymob' : 'test';

  await run(
    `insert into payments (id, merchant_id, plan_id, amount_cents, currency, kind, provider, status, special_reference, note, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    [id, merchantId, plan.id, amountCents, currency, kind, provider, reference, upgrade?.note ?? null, time, time]
  );

  if (cfg.mode === 'test') {
    const url = `/billing/test-pay/${id}`;
    await run('update payments set payment_url = ?, provider_order_id = ? where id = ?', [url, `test-${id.slice(0, 8)}`, id]);
    return (await one<PaymentRow>('select * from payments where id = ?', [id])) as PaymentRow;
  }

  // a saved-card renewal makes its own intention on the MOTO integration (see runRenewals)
  if (kind === 'renewal_card') return (await one<PaymentRow>('select * from payments where id = ?', [id])) as PaymentRow;

  try {
    const owner = await ownerContact(merchantId);
    const base = await publicBase();
    const methods = [cfg.cardIntegration, cfg.walletIntegration].filter((m): m is number => Boolean(m));
    const intention = await createIntention(cfg, {
      amountCents,
      currency,
      reference,
      methods,
      description: kind === 'upgrade' ? `Upgrade to ${plan.name}` : `Subscription ${plan.name}`,
      billing: {
        firstName: (owner?.full_name ?? 'Owner').split(' ')[0] || 'Owner',
        lastName: (owner?.full_name ?? '').split(' ').slice(1).join(' ') || 'NA',
        email: owner?.email ?? 'NA',
        phone: owner?.phone ?? '+201000000000',
      },
      notificationUrl: `${base}/api/paymob/webhook`,
      redirectUrl: `${base}/billing`,
    });
    const url = checkoutUrl(cfg, intention);
    if (!url) throw new BillingError('paymob_no_checkout');
    await run('update payments set payment_url = ?, provider_order_id = ?, updated_at = ? where id = ?', [url, intention.orderId, nowIso(), id]);
  } catch (error) {
    const detail = error instanceof PaymobError ? `${error.message} ${error.body}` : error instanceof Error ? error.message : String(error);
    await run("update payments set status = 'failed', error = ?, updated_at = ? where id = ?", [detail.slice(0, 400), nowIso(), id]);
    throw new BillingError('paymob_error', detail);
  }
  return (await one<PaymentRow>('select * from payments where id = ?', [id])) as PaymentRow;
}

/* ------------------------------------------------------------ plan change */

/**
 * What moving to a dearer plan costs in the middle of a paid month: only the
 * difference, for the days that are left. The month already paid is worth
 * old price × days left / days in the period; the same days on the new plan
 * cost new price × days left / days in the period; the owner pays the gap.
 * Example: 300 → 450 with 20 of 30 days left: (450 − 300) × 20 / 30 = 100.
 * The period keeps its end date, and the next renewal is at the new price.
 * null when it does not apply (no paid month running, or not a dearer plan):
 * then the full plan price is charged and a new period starts.
 */
export interface UpgradeQuote {
  amount: number;
  daysLeft: number;
  periodDays: number;
  fromPrice: number;
  toPrice: number;
  periodEnd: string;
}

export function upgradeQuote(
  sub: Pick<SubscriptionRow, 'status' | 'price_per_month' | 'current_period_start' | 'current_period_end'>,
  targetPrice: number,
  now = Date.now()
): UpgradeQuote | null {
  if (sub.status !== 'active' || !sub.current_period_end) return null;
  const end = new Date(sub.current_period_end).getTime();
  if (!(end > now)) return null;
  const fromPrice = Number(sub.price_per_month) || 0;
  if (!(targetPrice > fromPrice)) return null;
  const startRaw = sub.current_period_start ? new Date(sub.current_period_start).getTime() : NaN;
  const start = Number.isFinite(startRaw) && startRaw < end ? startRaw : end - PERIOD_DAYS * DAY_MS;
  const periodMs = end - start;
  const leftMs = Math.min(end - now, periodMs);
  // to the whole pound, so the owner sees a round figure
  const amount = Math.max(0, Math.round(((targetPrice - fromPrice) * leftMs) / periodMs));
  return {
    amount,
    daysLeft: Math.max(1, Math.ceil(leftMs / DAY_MS)),
    periodDays: Math.round(periodMs / DAY_MS),
    fromPrice,
    toPrice: targetPrice,
    periodEnd: new Date(end).toISOString(),
  };
}

/** The quote for one plan, for the billing page. */
export async function quoteUpgrade(merchantId: string, planId: string): Promise<UpgradeQuote | null> {
  const sub = await getSubscriptionRow(merchantId);
  if (!sub) return null;
  const price = await planPriceFor(planId, await merchantCurrency(merchantId));
  return price === null ? null : upgradeQuote(sub, price);
}

/**
 * Test mode: every change applies at once.
 * Live mode: a cheaper or equal plan applies at once on a running month (nothing
 * is due). A dearer plan on a running paid month costs only the difference for
 * the days left (upgradeQuote) and keeps the period end; otherwise the full plan
 * price is charged. Either applies when the webhook confirms the payment.
 */
export async function changePlan(
  merchantId: string,
  planId: string
): Promise<{ applied: boolean; paymentUrl: string | null }> {
  const sub = await getSubscriptionRow(merchantId);
  const plan = await getPlan(planId);
  if (!sub || !plan) throw new BillingError('plan_not_found');
  if (sub.plan_id === plan.id) return { applied: true, paymentUrl: null };

  const cfg = await getPaymobConfig();
  const currency = await merchantCurrency(merchantId);
  const targetPrice = await planPriceFor(plan.id, currency);
  if (targetPrice === null || targetPrice <= 0) throw new BillingError('plan_not_priced');
  const cheaper = targetPrice <= sub.price_per_month;
  // Until online payment is on, the platform admin sets every plan by hand.
  if (cfg.mode === 'test') throw new BillingError('contact_to_upgrade');
  if (cheaper && sub.status === 'active') {
    await applyPlan(merchantId, plan, targetPrice, currency);
    return { applied: true, paymentUrl: null };
  }
  const quote = upgradeQuote(sub, targetPrice);
  if (quote) {
    // less than a pound left to pay (the last hours of the month): no payment page for that
    if (quote.amount < 1) {
      await applyPlan(merchantId, plan, targetPrice, currency);
      return { applied: true, paymentUrl: null };
    }
    const payment = await createCheckout(merchantId, plan.id, 'upgrade', {
      amountCents: quote.amount * 100,
      note: JSON.stringify({ from_plan: sub.plan_id, monthly: targetPrice, days_left: quote.daysLeft, period_end: quote.periodEnd }),
    });
    return { applied: false, paymentUrl: payment.payment_url };
  }
  const payment = await createCheckout(merchantId, plan.id, 'checkout');
  return { applied: false, paymentUrl: payment.payment_url };
}

async function applyPlan(merchantId: string, plan: PlanLite, price: number, currency: string) {
  await run('update subscriptions set plan_id = ?, plan = ?, price_per_month = ?, currency = ?, updated_at = ? where merchant_id = ?', [
    plan.id,
    plan.id,
    price,
    currency,
    nowIso(),
    merchantId,
  ]);
}

export const PAYMENT_METHODS = ['instapay', 'vodafone', 'bank', 'cash', 'other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * The platform admin records a payment taken by hand (InstaPay, Vodafone Cash,
 * bank, cash) and the shop's plan runs for `months` more periods, counted from
 * the end of what is already paid when that is still ahead, otherwise from now.
 * Each payment gets the next invoice number. An empty amount means the shop's
 * own price when it has one, otherwise the plan's list price.
 */
export async function activateManually(
  merchantId: string,
  planId: string,
  months: number,
  amount: number,
  extra: { method?: PaymentMethod | null; note?: string | null; recordedBy?: string | null } = {}
): Promise<{ periodEnd: string; paymentId: string }> {
  const sub = await getSubscriptionRow(merchantId);
  const plan = await getPlanAny(planId);
  if (!sub || !plan) throw new BillingError('plan_not_found');
  const periods = Math.max(1, Math.min(24, Math.round(months)));
  const currency = await merchantCurrency(merchantId);
  const listPrice = (await planPriceFor(plan.id, currency)) ?? 0;
  const monthly = sub.custom_price !== null && sub.custom_price !== undefined ? Number(sub.custom_price) : listPrice;
  const paid = Number.isFinite(amount) && amount >= 0 ? amount : monthly * periods;

  const now = Date.now();
  const currentEnd = sub.status === 'trialing' || sub.status === 'pending' || sub.status === 'canceled' ? null : sub.current_period_end;
  const startMs = currentEnd && new Date(currentEnd).getTime() > now ? new Date(currentEnd).getTime() : now;
  const newEnd = new Date(startMs + periods * PERIOD_DAYS * DAY_MS).toISOString();
  const time = nowIso();
  const reference = `manual-${newId()}`;
  const paymentId = newId();

  await write([
    {
      sql: `insert into payments (id, merchant_id, plan_id, amount_cents, currency, kind, provider, status, special_reference,
                                  paid_at, created_at, updated_at, method, months, note, recorded_by, invoice_no)
            values (?, ?, ?, ?, ?, 'checkout', 'manual', 'paid', ?, ?, ?, ?, ?, ?, ?, ?,
                    (select coalesce(max(invoice_no), 0) + 1 from payments))`,
      params: [
        paymentId, merchantId, plan.id, Math.round(paid * 100), currency, reference, time, time, time,
        extra.method ?? null, periods, extra.note?.trim().slice(0, 500) || null, extra.recordedBy ?? null,
      ],
    },
    {
      sql: `update subscriptions set plan_id = ?, plan = ?, price_per_month = ?, currency = ?, status = 'active',
              trial_ends_at = null, current_period_start = ?, current_period_end = ?, provider = 'manual', provider_ref = ?,
              renewal_notice_for = null, updated_at = ? where merchant_id = ?`,
      params: [plan.id, plan.id, monthly, currency, new Date(startMs).toISOString(), newEnd, reference, time, merchantId],
    },
  ]);
  return { periodEnd: newEnd, paymentId };
}

/**
 * Moves the end of the shop's trial or paid period to a chosen day (end of
 * that day, UTC). A shop waiting or stopped becomes active until then.
 */
export async function extendTo(merchantId: string, dayIso: string): Promise<string> {
  const sub = await getSubscriptionRow(merchantId);
  if (!sub) throw new BillingError('plan_not_found');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayIso)) throw new BillingError('bad_date');
  const end = new Date(`${dayIso}T23:59:59.000Z`);
  if (Number.isNaN(end.getTime()) || end.getTime() < Date.now()) throw new BillingError('bad_date');
  const endIso = end.toISOString();
  const time = nowIso();
  if (sub.status === 'trialing') {
    await run('update subscriptions set trial_ends_at = ?, current_period_end = ?, renewal_notice_for = null, updated_at = ? where merchant_id = ?', [
      endIso, endIso, time, merchantId,
    ]);
  } else {
    await run(
      `update subscriptions set status = 'active', trial_ends_at = null, current_period_end = ?, renewal_notice_for = null,
              current_period_start = case when status in ('pending', 'canceled') then ? else current_period_start end, updated_at = ?
        where merchant_id = ?`,
      [endIso, time, time, merchantId]
    );
  }
  return endIso;
}

/** Puts the shop on another plan without a payment; dates and state stay as they are. */
export async function setPlanFree(merchantId: string, planId: string): Promise<void> {
  const plan = await getPlanAny(planId);
  if (!plan) throw new BillingError('plan_not_found');
  await run('update subscriptions set plan_id = ?, plan = ?, updated_at = ? where merchant_id = ?', [plan.id, plan.id, nowIso(), merchantId]);
}

/** A monthly price for this shop only; null goes back to the plan's price. */
export async function setCustomPrice(merchantId: string, price: number | null): Promise<void> {
  await run('update subscriptions set custom_price = ?, updated_at = ? where merchant_id = ?', [price, nowIso(), merchantId]);
}

const METHOD_AR: Record<string, string> = {
  instapay: 'إنستاباي',
  vodafone: 'فودافون كاش',
  bank: 'تحويل بنكي',
  cash: 'كاش',
  other: 'أخرى',
};

/** Emails the owner a receipt for a payment recorded by hand. */
export async function sendReceipt(paymentId: string): Promise<{ sent: boolean; to: string | null }> {
  const payment = await one<PaymentRow & { merchant_name: string; plan_name: string }>(
    `select p.*, m.name as merchant_name, pl.name as plan_name
       from payments p join merchants m on m.id = p.merchant_id join plans pl on pl.id = p.plan_id where p.id = ?`,
    [paymentId]
  );
  if (!payment) return { sent: false, to: null };
  const owner = await ownerContact(payment.merchant_id);
  if (!owner?.email) return { sent: false, to: null };
  const sub = await getSubscriptionRow(payment.merchant_id);
  const day = (iso: string | null | undefined) => (iso ? new Date(iso).toISOString().slice(0, 10) : '—');
  const amount = (payment.amount_cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const lines = [
    `إيصال رقم ${payment.invoice_no ?? '—'}`,
    `المطعم: ${payment.merchant_name}`,
    `الباقة: ${payment.plan_name}${payment.months ? ` (${payment.months === 1 ? 'شهر' : `${payment.months} شهور`})` : ''}`,
    `المبلغ: ${amount} ${payment.currency}`,
    payment.method ? `طريقة الدفع: ${METHOD_AR[payment.method] ?? payment.method}` : '',
    `تاريخ الدفع: ${day(payment.paid_at ?? payment.created_at)}`,
    sub?.current_period_end ? `الاشتراك شغال لحد: ${day(sub.current_period_end)}` : '',
    payment.note ? `ملاحظة: ${payment.note}` : '',
  ].filter(Boolean);
  lines.push('', 'شكراً لاشتراكك.');
  const result = await deliverMail({
    to: owner.email,
    subject: `إيصال دفع رقم ${payment.invoice_no ?? ''} - ${payment.merchant_name}`.trim(),
    text: lines.join('\n'),
  });
  return { sent: result.sent, to: owner.email };
}

/** The admin gives a shop a free trial of `days` on its chosen plan (or a different one), starting now. */
export async function startTrial(merchantId: string, days: number, planId?: string | null): Promise<void> {
  const length = Math.max(1, Math.min(90, Math.round(days)));
  const plan = planId ? await getPlanAny(planId) : null;
  const end = new Date(Date.now() + length * DAY_MS).toISOString();
  const time = nowIso();
  if (plan) {
    await run(
      `update subscriptions set plan_id = ?, plan = ?, status = 'trialing', trial_ends_at = ?, current_period_start = ?,
              current_period_end = ?, renewal_notice_for = null, updated_at = ? where merchant_id = ?`,
      [plan.id, plan.id, end, time, end, time, merchantId]
    );
  } else {
    await run(
      `update subscriptions set status = 'trialing', trial_ends_at = ?, current_period_start = ?, current_period_end = ?,
              renewal_notice_for = null, updated_at = ? where merchant_id = ?`,
      [end, time, end, time, merchantId]
    );
  }
}

/** The admin stops a shop's subscription now: guests see no menu, orders and loyalty stop. Data stays. */
export async function stopManually(merchantId: string): Promise<void> {
  await run("update subscriptions set status = 'canceled', renewal_notice_for = null, updated_at = ? where merchant_id = ?", [nowIso(), merchantId]);
}

/* --------------------------------------------------------------- webhook */

export type CallbackResult = { status: number; body: Record<string, unknown> };

/**
 * One entry point for a Paymob callback, used by the public webhook route and by the
 * local test checkout. The signature is checked first; nothing else is read before that.
 */
export async function handleCallback(payload: unknown, receivedHmac: string | null): Promise<CallbackResult> {
  const cfg = await getPaymobConfig();
  const secret = await activeHmacSecret(cfg);
  const body = (payload && typeof payload === 'object' ? payload : {}) as { type?: string; obj?: Record<string, unknown> };
  const obj = body.obj;
  if (!obj || typeof obj !== 'object') return { status: 400, body: { error: 'bad_payload' } };

  const isToken = body.type === 'TOKEN';
  const data = hmacString(obj, isToken ? TOKEN_HMAC_FIELDS : TRANSACTION_HMAC_FIELDS);
  if (!verifyHmac(data, secret, receivedHmac)) return { status: 401, body: { error: 'bad_signature' } };

  return isToken ? handleToken(obj) : handleTransaction(obj);
}

async function findPayment(obj: Record<string, unknown>): Promise<PaymentRow | null> {
  const order = (obj.order ?? {}) as Record<string, unknown>;
  const ref = String(order.merchant_order_id ?? obj.merchant_order_id ?? '');
  if (ref) {
    const hit = await one<PaymentRow>('select * from payments where special_reference = ?', [ref]);
    if (hit) return hit;
  }
  const orderId = String(order.id ?? obj.order_id ?? '');
  return orderId ? one<PaymentRow>('select * from payments where provider_order_id = ?', [orderId]) : null;
}

async function handleTransaction(obj: Record<string, unknown>): Promise<CallbackResult> {
  const txnId = String(obj.id ?? '');
  if (!txnId) return { status: 400, body: { error: 'no_transaction_id' } };

  const payment = await findPayment(obj);
  if (!payment) return { status: 200, body: { ignored: 'unknown_payment' } };

  const success = obj.success === true && obj.pending !== true && obj.error_occured !== true && obj.is_refunded !== true && obj.is_voided !== true;
  const eventKey = `txn:${txnId}:${success ? 'ok' : 'fail'}`;
  if (await one('select id from webhook_events where event_key = ?', [eventKey])) {
    return { status: 200, body: { duplicate: true } };
  }

  if (!success) {
    if (obj.pending === true) return { status: 200, body: { ignored: 'pending' } };
    await write([
      { sql: "insert into webhook_events (id, provider, event_key) values (?, 'paymob', ?)", params: [newId(), eventKey] },
      {
        sql: "update payments set status = 'failed', provider_txn_id = ?, error = ?, updated_at = ? where id = ? and status = 'pending'",
        params: [txnId, 'declined', nowIso(), payment.id],
      },
    ]);
    return { status: 200, body: { recorded: 'failed' } };
  }

  // the signed amount and currency must be what we asked for
  if (Number(obj.amount_cents) !== Number(payment.amount_cents) || String(obj.currency) !== payment.currency) {
    return { status: 400, body: { error: 'amount_mismatch' } };
  }
  if (payment.status === 'paid') return { status: 200, body: { duplicate: true } };

  const sub = await getSubscriptionRow(payment.merchant_id);
  const plan = await getPlan(payment.plan_id);
  if (!sub || !plan) return { status: 200, body: { ignored: 'no_subscription' } };

  if (payment.kind === 'upgrade') {
    // the plan changes now; the paid period keeps its end, and the next renewal is at the plan's full price
    let monthly = 0;
    try {
      monthly = Number(JSON.parse(payment.note ?? '{}').monthly) || 0;
    } catch {
      monthly = 0;
    }
    if (!monthly) monthly = (await planPriceFor(plan.id, payment.currency)) ?? Number(payment.amount_cents) / 100;
    const time = nowIso();
    await write([
      { sql: "insert into webhook_events (id, provider, event_key) values (?, 'paymob', ?)", params: [newId(), eventKey] },
      {
        sql: "update payments set status = 'paid', provider_txn_id = ?, paid_at = ?, error = null, updated_at = ? where id = ?",
        params: [txnId, time, time, payment.id],
      },
      {
        sql: `update subscriptions set plan_id = ?, plan = ?, price_per_month = ?, currency = ?, status = 'active',
                provider = ?, provider_ref = ?, updated_at = ? where merchant_id = ?`,
        params: [plan.id, plan.id, monthly, payment.currency, payment.provider, txnId, time, payment.merchant_id],
      },
    ]);
    return { status: 200, body: { upgraded: true, merchantId: payment.merchant_id, periodEnd: sub.current_period_end } };
  }

  // extend from the end of the paid period if it is still ahead, otherwise from now
  const now = Date.now();
  const currentEnd = sub.status === 'trialing' ? sub.trial_ends_at ?? sub.current_period_end : sub.current_period_end;
  const startMs = currentEnd && new Date(currentEnd).getTime() > now ? new Date(currentEnd).getTime() : now;
  const newEnd = new Date(startMs + PERIOD_DAYS * DAY_MS).toISOString();
  const time = nowIso();

  await write([
    { sql: "insert into webhook_events (id, provider, event_key) values (?, 'paymob', ?)", params: [newId(), eventKey] },
    {
      sql: "update payments set status = 'paid', provider_txn_id = ?, paid_at = ?, error = null, updated_at = ? where id = ?",
      params: [txnId, time, time, payment.id],
    },
    {
      sql: `update subscriptions set plan_id = ?, plan = ?, price_per_month = ?, currency = ?, status = 'active',
              trial_ends_at = null, current_period_start = ?, current_period_end = ?, provider = ?, provider_ref = ?,
              renewal_notice_for = null, updated_at = ? where merchant_id = ?`,
      params: [plan.id, plan.id, payment.amount_cents / 100, payment.currency, new Date(startMs).toISOString(), newEnd, payment.provider, txnId, time, payment.merchant_id],
    },
  ]);
  return { status: 200, body: { activated: true, merchantId: payment.merchant_id, periodEnd: newEnd } };
}

async function handleToken(obj: Record<string, unknown>): Promise<CallbackResult> {
  const tokenId = String(obj.id ?? '');
  const token = String(obj.token ?? '');
  if (!tokenId || !token) return { status: 400, body: { error: 'bad_token_payload' } };
  const eventKey = `token:${tokenId}`;
  if (await one('select id from webhook_events where event_key = ?', [eventKey])) return { status: 200, body: { duplicate: true } };

  const payment = await one<PaymentRow>('select * from payments where provider_order_id = ?', [String(obj.order_id ?? '')]);
  if (!payment) return { status: 200, body: { ignored: 'unknown_order' } };

  await write([
    { sql: "insert into webhook_events (id, provider, event_key) values (?, 'paymob', ?)", params: [newId(), eventKey] },
    {
      // only the token and the masked number are stored, never card data
      sql: 'update subscriptions set card_token = ?, card_masked = ?, card_brand = ?, updated_at = ? where merchant_id = ?',
      params: [token, String(obj.masked_pan ?? ''), String(obj.card_subtype ?? ''), nowIso(), payment.merchant_id],
    },
  ]);
  return { status: 200, body: { stored: 'card' } };
}

/* ------------------------------------------- test checkout (local only) */

export function buildTestTransaction(payment: PaymentRow, success: boolean) {
  const created = new Date().toISOString().replace('Z', '');
  return {
    type: 'TRANSACTION',
    obj: {
      id: Math.floor(Math.random() * 1e9),
      pending: false,
      amount_cents: payment.amount_cents,
      success,
      is_auth: false,
      is_capture: false,
      is_standalone_payment: true,
      is_voided: false,
      is_refunded: false,
      is_3d_secure: true,
      integration_id: 0,
      has_parent_transaction: false,
      order: { id: payment.provider_order_id ?? payment.id, merchant_order_id: payment.special_reference },
      created_at: created,
      currency: payment.currency,
      error_occured: !success,
      owner: 0,
      source_data: { pan: '2346', type: 'card', sub_type: 'MasterCard' },
    },
  };
}

export function buildTestToken(payment: PaymentRow) {
  return {
    type: 'TOKEN',
    obj: {
      id: Math.floor(Math.random() * 1e9),
      token: `test_tok_${newId().replace(/-/g, '')}`,
      masked_pan: 'xxxx-xxxx-xxxx-2346',
      merchant_id: 0,
      card_subtype: 'MasterCard',
      created_at: new Date().toISOString().replace('Z', ''),
      email: 'test@example.com',
      order_id: payment.provider_order_id ?? payment.id,
    },
  };
}

export async function signPayload(payload: { type: string; obj: Record<string, unknown> }): Promise<string> {
  const cfg = await getPaymobConfig();
  const secret = await activeHmacSecret(cfg);
  const fields = payload.type === 'TOKEN' ? TOKEN_HMAC_FIELDS : TRANSACTION_HMAC_FIELDS;
  return computeHmac(hmacString(payload.obj, fields), secret);
}

/** Pay a pending payment on the local test checkout, through the same signed-callback path. */
export async function simulateTestPayment(paymentId: string, merchantId: string, opts: { success: boolean; saveCard: boolean }) {
  const cfg = await getPaymobConfig();
  if (cfg.mode !== 'test') throw new BillingError('not_test_mode');
  const payment = await one<PaymentRow>("select * from payments where id = ? and merchant_id = ? and status = 'pending'", [paymentId, merchantId]);
  if (!payment) throw new BillingError('payment_not_found');
  if (opts.saveCard) {
    const tok = buildTestToken(payment);
    await handleCallback(tok, await signPayload(tok));
  }
  const txn = buildTestTransaction(payment, opts.success);
  return handleCallback(txn, await signPayload(txn));
}

/* --------------------------------------------------------------- renewals */

export interface RenewalRun {
  merchantId: string;
  action: 'link' | 'card_charge' | 'card_failed_link' | 'skipped';
  url?: string | null;
  outbox?: string;
  emailed?: boolean;
  note?: string;
}

function outboxDir() {
  // Serverless hosts only allow writing to the temp folder; the database row is the real record there.
  if (process.env.VERCEL === '1' || (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers')) {
    return path.join(os.tmpdir(), 'outbox');
  }
  return path.join(process.cwd(), 'data', 'outbox');
}

/**
 * Daily job. For every subscription ending within RENEW_NOTICE_DAYS (or already ended and not
 * paid) make exactly one renewal attempt per period: charge the saved card if the shop uses
 * that mode and has a token, otherwise create a payment link and send it to the owner.
 */
export async function runRenewals(now = new Date()): Promise<RenewalRun[]> {
  const cfg = await getPaymobConfig();
  const subs = await all<SubscriptionRow & { merchant_name: string }>(
    `select s.*, m.name as merchant_name from subscriptions s join merchants m on m.id = s.merchant_id
     where s.status not in ('canceled', 'pending')`
  );
  const out: RenewalRun[] = [];
  const rules = await getBillingConfig();

  for (const sub of subs) {
    const end = sub.status === 'trialing' ? sub.trial_ends_at ?? sub.current_period_end : sub.current_period_end;
    if (!end) continue;

    if (cfg.mode === 'test' && !(cfg.billingMode === 'saved_card' && sub.card_token)) {
      // payment by transfer: a reminder on each of the admin's reminder days, and one once it has ended
      const reminder = await manualReminder(sub, end, now, rules);
      if (reminder) out.push(reminder);
      continue;
    }

    // Online payment. The main step (charge the saved card, else send a payment link)
    // happens RENEW_NOTICE_DAYS before the end; around it, the same reminder days as the
    // transfer path (before the end, and after it while the grace days last) send the
    // link again, as the terms promise. A renewed period has a new end and starts over.
    const notice = noticeState(sub.renewal_notice_for, end);
    const mainDue = !notice.main && new Date(end).getTime() <= now.getTime() + RENEW_NOTICE_DAYS * DAY_MS;
    if (!mainDue) {
      const reminder = await onlineReminder(sub, end, now, rules, cfg, notice);
      if (reminder) out.push(reminder);
      continue;
    }

    const plan = await getPlan(sub.plan_id);
    if (!plan) continue;
    const owner = await ownerContact(sub.merchant_id);
    let action: RenewalRun['action'] = 'link';
    let url: string | null = null;
    let note = '';

    if (cfg.billingMode === 'saved_card' && sub.card_token) {
      try {
        const payment = await createCheckout(sub.merchant_id, plan.id, 'renewal_card');
        if (cfg.mode === 'test') {
          // no real network in test mode: the charge result comes back as a signed callback
          const txn = buildTestTransaction(payment, true);
          await handleCallback(txn, await signPayload(txn));
          action = 'card_charge';
        } else {
          if (!cfg.motoIntegration) throw new BillingError('no_moto_integration');
          const methods = [cfg.motoIntegration];
          const base = await publicBase();
          const intention = await createIntention(cfg, {
            amountCents: payment.amount_cents,
            currency: payment.currency,
            reference: payment.special_reference,
            methods,
            description: `Subscription ${plan.name}`,
            billing: { firstName: owner?.full_name?.split(' ')[0] || 'Owner', lastName: 'NA', email: owner?.email ?? 'NA', phone: owner?.phone ?? '+201000000000' },
            notificationUrl: `${base}/api/paymob/webhook`,
            redirectUrl: null,
          });
          if (!intention.paymentKey) throw new BillingError('no_payment_key');
          const res = await chargeSavedCard(cfg, sub.card_token, intention.paymentKey);
          if (!res.ok) throw new BillingError('charge_rejected', `${res.status} ${res.body}`);
          await run('update payments set provider_order_id = ? where id = ?', [intention.orderId, payment.id]);
          action = 'card_charge';
        }
        await run('update subscriptions set renewal_notice_for = ?, updated_at = ? where id = ?', [mainMarker(end, now, rules), nowIso(), sub.id]);
        out.push({ merchantId: sub.merchant_id, action });
        continue;
      } catch (error) {
        action = 'card_failed_link';
        note = error instanceof Error ? `${error.message} ${(error as BillingError).detail ?? ''}`.trim() : String(error);
      }
    }

    let amount = 0;
    let currency = sub.currency;
    try {
      const payment = await createCheckout(sub.merchant_id, plan.id, 'renewal_link');
      amount = payment.amount_cents / 100;
      currency = payment.currency;
      url = payment.payment_url;
      if (url && url.startsWith('/')) url = `${await publicBase()}${url}`;
    } catch (error) {
      out.push({ merchantId: sub.merchant_id, action: 'skipped', note: error instanceof Error ? error.message : String(error) });
      continue;
    }

    const endDate = new Date(end).toISOString().slice(0, 10);
    const subject = `تجديد الاشتراك - ${sub.merchant_name}`;
    const bodyText = [
      `اشتراك ${sub.merchant_name} (باقة ${plan.name}) بينتهي يوم ${endDate}.`,
      `المبلغ: ${amount} ${currency}`,
      `لينك الدفع: ${url}`,
      `بعد انتهاء الاشتراك فيه ${rules.graceDays} يوم سماح. بيانات العملاء والأرصدة بتفضل زي ما هي.`,
    ].join('\n');

    const file = path.join(outboxDir(), `billing-${sub.merchant_id.slice(0, 8)}-${now.toISOString().slice(0, 10)}.txt`);
    try {
      fs.mkdirSync(outboxDir(), { recursive: true });
      fs.writeFileSync(file, `To: ${owner?.email ?? '(owner email missing)'}\nSubject: ${subject}\n\n${bodyText}\n`, 'utf8');
    } catch (writeError) {
      // best effort: Workers may have no disk; the database row is the record
      console.warn('[billing] could not write the local copy', writeError);
    }

    let emailed = false;
    if (owner?.email) {
      const sent = await deliverMail({ to: owner.email, subject, text: bodyText });
      emailed = sent.sent;
    }
    await run('update subscriptions set renewal_notice_for = ?, updated_at = ? where id = ?', [mainMarker(end, now, rules), nowIso(), sub.id]);
    out.push({ merchantId: sub.merchant_id, action, url, outbox: file, emailed, note });
  }
  return out;
}

/**
 * A reminder on the online payment path (see runRenewals): on each reminder day before
 * the end and each «after» day in the grace days. It carries the payment link (the
 * pending one, or a new one), except a heads-up before a saved card is charged.
 */
async function onlineReminder(
  sub: SubscriptionRow & { merchant_name: string },
  end: string,
  now: Date,
  rules: BillingConfig,
  cfg: PaymobConfig,
  notice: { main: boolean; stage: string | null }
): Promise<RenewalRun | null> {
  const due = reminderStage(end, now, rules);
  if (!due || !stageDue(due.stage, notice.stage)) return null;
  const plan = await getPlan(sub.plan_id);
  if (!plan) return null;
  const owner = await ownerContact(sub.merchant_id);
  const endDay = new Date(end).toISOString().slice(0, 10);
  const trial = sub.status === 'trialing';
  const what = trial ? `التجربة المجانية لـ ${sub.merchant_name}` : `اشتراك ${sub.merchant_name}`;
  const graceLeft = Math.max(0, rules.graceDays - due.daysPast + 1);
  const afterGrace = rules.afterGrace === 'menu'
    ? 'بعدها المنيو هيفضل ظاهر للعملاء، لكن الطلبات والولاء هيقفوا.'
    : 'بعدها المنيو هيقفل للعملاء.';
  // before the card is charged there is nothing to pay by hand: only a heads-up
  const cardAhead = !notice.main && cfg.billingMode === 'saved_card' && Boolean(sub.card_token);

  let url: string | null = null;
  let amount = '';
  if (!cardAhead) {
    try {
      const pending = await pendingPayment(sub.merchant_id);
      const payment = pending && pending.plan_id === plan.id && pending.kind.startsWith('renewal')
        ? pending
        : await createCheckout(sub.merchant_id, plan.id, 'renewal_link');
      url = payment.payment_url;
      if (url && url.startsWith('/')) url = `${await publicBase()}${url}`;
      amount = `${payment.amount_cents / 100} ${payment.currency}`;
    } catch (error) {
      return { merchantId: sub.merchant_id, action: 'skipped', note: error instanceof Error ? error.message : String(error) };
    }
  }

  const subject = due.daysLeft <= 0
    ? `${trial ? 'التجربة المجانية خلصت' : 'الاشتراك خلص'}، فاضل ${graceLeft === 1 ? 'يوم' : `${graceLeft} أيام`} على الإيقاف - ${sub.merchant_name}`
    : `${trial ? 'التجربة المجانية' : 'الاشتراك'} بيخلص بعد ${due.daysLeft === 1 ? 'يوم' : `${due.daysLeft} أيام`} - ${sub.merchant_name}`;
  const bodyText = [
    due.daysLeft <= 0 ? `${what} (باقة ${plan.name}) خلص يوم ${endDay}.` : `${what} (باقة ${plan.name}) بيخلص يوم ${endDay}.`,
    ...(cardAhead
      ? [`هنجدد تلقائيًا من الكارت المحفوظ قبل الانتهاء بـ ${RENEW_NOTICE_DAYS} أيام. لو عايز توقف التجديد التلقائي، تواصل معانا قبل كده.`]
      : [`المبلغ: ${amount}`, `لينك الدفع: ${url}`]),
    due.daysLeft <= 0
      ? `فاضل ${graceLeft === 1 ? 'يوم واحد' : `${graceLeft} أيام`} من أيام السماح. ${afterGrace} لوحة التحكم هتفضل مفتوحة علشان تجدد.`
      : rules.graceDays > 0
        ? `بعد الانتهاء فيه ${rules.graceDays} يوم سماح. ${afterGrace}`
        : afterGrace,
    'بياناتك كلها بتفضل محفوظة.',
  ].join('\n');

  let emailed = false;
  try {
    if (owner?.email) emailed = (await deliverMail({ to: owner.email, subject, text: bodyText })).sent;
  } catch (error) {
    // best effort: the banner in the dashboard says the same
    console.warn('[billing] renewal reminder email failed', (error as Error).message);
  }
  const key = notice.main ? `${end}|m|${due.stage}` : `${end}|${due.stage}`;
  await run('update subscriptions set renewal_notice_for = ?, updated_at = ? where id = ?', [key, nowIso(), sub.id]);
  return { merchantId: sub.merchant_id, action: 'link', url, emailed, note: `reminder:${due.stage}` };
}

/**
 * Which reminder is due now for a period ending at `end`: a «before» day from
 * reminderDays (7, 3, 1 by default) or an «after» day from afterReminderDays (1, 4, 7)
 * while the grace days last. null when nothing is due today. Used by both payment paths.
 */
export function reminderStage(
  end: string,
  now: Date,
  rules: Pick<BillingConfig, 'reminderDays' | 'afterReminderDays' | 'graceDays'>
): { stage: string; daysLeft: number; daysPast: number } | null {
  const daysLeft = Math.ceil((new Date(end).getTime() - now.getTime()) / DAY_MS);
  // days since the end (1 on the first day after it)
  const daysPast = Math.floor((now.getTime() - new Date(end).getTime()) / DAY_MS) + 1;
  if (daysLeft > 0) {
    if (rules.reminderDays.length === 0 || daysLeft > rules.reminderDays[0]) return null;
    const stage = String([...rules.reminderDays].reverse().find((day) => day >= daysLeft) ?? rules.reminderDays[0]);
    return { stage, daysLeft, daysPast };
  }
  if (daysPast > rules.graceDays) return null;
  const due = [...rules.afterReminderDays].filter((day) => day <= Math.min(daysPast, rules.graceDays)).pop();
  if (due === undefined) return null;
  return { stage: `after-${due}`, daysLeft, daysPast };
}

/**
 * What renewal_notice_for says about a period: whether the main renewal step (card
 * charge or payment link) went out, and the last reminder stage sent. Kept as
 * "<end>" (old rows: main step done), "<end>|main", "<end>|m|<stage>" (main step done,
 * then a reminder) or "<end>|<stage>" (a reminder, no main step yet; and the transfer path).
 */
export function noticeState(value: string | null | undefined, end: string): { main: boolean; stage: string | null } {
  if (!value) return { main: false, stage: null };
  if (value === end) return { main: true, stage: null };
  if (!value.startsWith(`${end}|`)) return { main: false, stage: null };
  const rest = value.slice(end.length + 1);
  if (rest === 'main') return { main: true, stage: null };
  if (rest.startsWith('m|')) return { main: true, stage: rest.slice(2) };
  return { main: false, stage: rest };
}

/** The marker after the main renewal step: that step counts as today's reminder too. */
function mainMarker(end: string, now: Date, rules: BillingConfig): string {
  const due = reminderStage(end, now, rules);
  return due ? `${end}|m|${due.stage}` : `${end}|main`;
}

/** Whether `stage` still needs sending, given the last one sent: never twice, and never an older «after» day once a later one went out. */
function stageDue(stage: string, sent: string | null): boolean {
  if (sent === stage) return false;
  const sentAfter = /^after-(\d+)$/.exec(sent ?? '');
  if (sentAfter && stage.startsWith('after-') && Number(sentAfter[1]) >= Number(stage.slice(6))) return false;
  // after any «after» reminder, a «before» one can no longer be due
  if (sentAfter && !stage.startsWith('after-')) return false;
  return true;
}

/**
 * One reminder per stage while payment is by transfer: on each reminder day
 * (7, 3 and 1 by default) and once after the end. The stage sent is kept in
 * renewal_notice_for as "<end>|<stage>", so a stage is never sent twice and a
 * renewed period starts over.
 */
async function manualReminder(
  sub: SubscriptionRow & { merchant_name: string },
  end: string,
  now: Date,
  rules: BillingConfig
): Promise<RenewalRun | null> {
  const daysLeft = Math.ceil((new Date(end).getTime() - now.getTime()) / DAY_MS);
  // days since the end (1 on the first day after it)
  const daysPast = Math.floor((now.getTime() - new Date(end).getTime()) / DAY_MS) + 1;
  let stage: string;
  if (daysLeft > 0) {
    // before the end: on each reminder day
    if (rules.reminderDays.length === 0 || daysLeft > rules.reminderDays[0]) return null;
    stage = String([...rules.reminderDays].reverse().find((day) => day >= daysLeft) ?? rules.reminderDays[0]);
  } else {
    // after the end: on each «after» day while the grace days last
    if (daysPast > rules.graceDays) return null;
    const due = [...rules.afterReminderDays].filter((day) => day <= Math.min(daysPast, rules.graceDays)).pop();
    if (due === undefined) return null;
    stage = `after-${due}`;
  }
  const key = `${end}|${stage}`;
  if (sub.renewal_notice_for === key) return null;
  // a later «after» stage already went out (a missed day): don't send an older one
  const sentAfter = /\|after-(\d+)$/.exec(sub.renewal_notice_for ?? '');
  if (sentAfter && sub.renewal_notice_for?.startsWith(`${end}|`) && stage.startsWith('after-') && Number(sentAfter[1]) >= Number(stage.slice(6))) return null;
  // the earlier stage of a run that started before this one existed: count it as sent
  if (sub.renewal_notice_for === end && stage !== 'ended' && daysLeft > 1) {
    await run('update subscriptions set renewal_notice_for = ?, updated_at = ? where id = ?', [key, nowIso(), sub.id]);
    return null;
  }

  const plan = await getPlanAny(sub.plan_id);
  if (!plan) return null;
  const owner = await ownerContact(sub.merchant_id);
  const whatsapp = whatsappNumber(await getPlatformSetting('support_whatsapp'));
  const price = sub.custom_price !== null && sub.custom_price !== undefined
    ? Number(sub.custom_price)
    : (await planPriceFor(plan.id, sub.currency)) ?? sub.price_per_month;
  const endDay = new Date(end).toISOString().slice(0, 10);
  const trial = sub.status === 'trialing';
  const what = trial ? `التجربة المجانية لـ ${sub.merchant_name}` : `اشتراك ${sub.merchant_name}`;
  const graceLeft = Math.max(0, rules.graceDays - daysPast + 1);
  const subject = daysLeft <= 0
    ? `${trial ? 'التجربة المجانية خلصت' : 'الاشتراك خلص'}، فاضل ${graceLeft === 1 ? 'يوم' : `${graceLeft} أيام`} على الإيقاف - ${sub.merchant_name}`
    : `${trial ? 'التجربة المجانية' : 'الاشتراك'} بيخلص بعد ${daysLeft === 1 ? 'يوم' : `${daysLeft} أيام`} - ${sub.merchant_name}`;
  const afterGrace = rules.afterGrace === 'menu'
    ? 'بعدها المنيو هيفضل ظاهر للعملاء، لكن الطلبات والولاء هيقفوا.'
    : 'بعدها المنيو هيقفل للعملاء.';
  const pay: string[] = [];
  if (rules.payInstapay) pay.push(`إنستاباي: ${rules.payInstapay}`);
  if (rules.payVodafone) pay.push(`فودافون كاش: ${rules.payVodafone}`);
  if (rules.payBank) pay.push(`تحويل بنكي: ${rules.payBank}`);
  const bodyText = [
    daysLeft <= 0 ? `${what} (${plan.name}) خلص يوم ${endDay}.` : `${what} (${plan.name}) بيخلص يوم ${endDay}.`,
    `قيمة الاشتراك: ${price} ${sub.currency} في الشهر.`,
    ...(pay.length > 0 ? ['تقدر تحوّل على:', ...pay] : []),
    whatsapp ? `بعد التحويل ابعتلنا على واتساب: https://wa.me/${whatsapp}` : 'بعد التحويل رد على الإيميل ده.',
    daysLeft <= 0
      ? `فاضل ${graceLeft === 1 ? 'يوم واحد' : `${graceLeft} أيام`} من أيام السماح. ${afterGrace} لوحة التحكم هتفضل مفتوحة علشان تجدد.`
      : rules.graceDays > 0
        ? `بعد ما ${trial ? 'التجربة تخلص' : 'الاشتراك يخلص'} فيه ${rules.graceDays} يوم سماح. ${afterGrace}`
        : afterGrace,
    'بياناتك كلها بتفضل محفوظة.',
  ].join('\n');
  let emailed = false;
  try {
    if (owner?.email) emailed = (await deliverMail({ to: owner.email, subject, text: bodyText })).sent;
  } catch (error) {
    // the notice is best effort; the banner in the dashboard says the same
    console.warn('[billing] renewal notice email failed', (error as Error).message);
  }
  await run('update subscriptions set renewal_notice_for = ?, updated_at = ? where id = ?', [key, nowIso(), sub.id]);
  return { merchantId: sub.merchant_id, action: 'link', emailed, note: `whatsapp:${stage}` };
}

export async function billingSummary(merchantId: string) {
  const [sub, ent, payments, pending, cfg] = await Promise.all([
    getSubscriptionRow(merchantId),
    getEntitlement(merchantId),
    listPayments(merchantId),
    pendingPayment(merchantId),
    getPaymobConfig(),
  ]);
  return { sub, ent, payments, pending, cfg: { mode: cfg.mode, billingMode: cfg.billingMode } };
}
export type { PaymobConfig };
