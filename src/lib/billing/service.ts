import { all, newId, nowIso, one, run, write } from '../db';
import { planIntroFor } from '../repo/plans';
import { deliverMail } from '../email';
import { getAppBaseUrl } from '../repo';
import { DAY_MS, getEntitlement, PERIOD_DAYS } from './entitlements';
import {
  activeHmacSecret,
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
  /** when the intro price stops; null = never had one, or already paying full price */
  intro_ends_at: string | null;
  intro_price: number | null;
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
  intro_months: number;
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

/**
 * The intro offer a shop can still use: only a shop that has never paid full
 * price (a trial, or a brand-new subscription) gets it, and only once.
 */
export function introForShop(
  sub: { status: string; intro_ends_at: string | null } | null,
  intro: { price: number; months: number } | null,
  fullPrice: number
): { price: number; months: number } | null {
  // a shop that already pays full price never gets the intro again
  if (sub && (sub.intro_ends_at || sub.status === 'active' || sub.status === 'past_due')) return null;
  // an intro that is not cheaper than the plan is not an offer
  if (!intro || intro.price <= 0 || intro.price >= fullPrice || intro.months <= 0) return null;
  return intro;
}

async function introOffer(
  merchantId: string,
  planId: string,
  currency: string,
  fullPrice: number
): Promise<{ price: number; months: number } | null> {
  const sub = await getSubscriptionRow(merchantId);
  const intro = await planIntroFor(planId, currency);
  return introForShop(sub, intro, fullPrice);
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
  return getAppBaseUrl();
}

export async function ownerContact(merchantId: string) {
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
  // a first checkout can be charged at the intro price; renewals and upgrades never
  const intro = upgrade || kind !== 'checkout' ? null : await introOffer(merchantId, plan.id, currency, price);
  const amountCents = upgrade ? upgrade.amountCents : Math.round((intro?.price ?? price) * 100);
  const introMonths = intro?.months ?? 0;
  const id = newId();
  const reference = `sub_${id.replace(/-/g, '')}`;
  const time = nowIso();
  const provider = cfg.mode === 'live' ? 'paymob' : 'test';

  await run(
    `insert into payments (id, merchant_id, plan_id, amount_cents, currency, kind, provider, status, special_reference, note, intro_months, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`,
    [id, merchantId, plan.id, amountCents, currency, kind, provider, reference, upgrade?.note ?? null, introMonths, time, time]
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
  // an intro payment buys several months at once, so the first renewal lands
  // when the intro price stops, at the plan's full price
  const months = Number(payment.intro_months ?? 0) > 0 ? Number(payment.intro_months) : 1;
  const newEnd = new Date(startMs + PERIOD_DAYS * DAY_MS * months).toISOString();
  const fullMonthly =
    (await planPriceFor(plan.id, payment.currency)) ?? Number(payment.amount_cents) / 100 / months;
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
              intro_ends_at = ?, intro_price = ?, renewal_notice_for = null, updated_at = ? where merchant_id = ?`,
      params: [
        plan.id,
        plan.id,
        fullMonthly,
        payment.currency,
        new Date(startMs).toISOString(),
        newEnd,
        payment.provider,
        txnId,
        months > 1 ? newEnd : null,
        months > 1 ? Number(payment.amount_cents) / 100 / months : null,
        time,
        payment.merchant_id,
      ],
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
