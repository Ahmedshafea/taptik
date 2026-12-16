/**
 * Renewals and reminders: the daily billing job (runRenewals) and the reminder schedule
 * it follows on both payment paths, transfer and online (Paymob link or saved card).
 * Split from service.ts, which keeps plans, checkouts, payments and the Paymob callback.
 */
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { nowIso, run, all } from '../db';
import { deliverMail } from '../email';
import { getPlatformSetting } from '../repo';
import { DAY_MS, RENEW_NOTICE_DAYS } from './entitlements';
import { getBillingConfig, type BillingConfig } from '../platform-config';
import { whatsappNumber } from '../whatsapp';
import { chargeSavedCard, createIntention, getPaymobConfig, type PaymobConfig } from './paymob';
import {
  BillingError,
  buildTestTransaction,
  createCheckout,
  getPlan,
  getPlanAny,
  handleCallback,
  ownerContact,
  pendingPayment,
  planPriceFor,
  publicBase,
  signPayload,
  type SubscriptionRow,
} from './service';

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
  // the platform's accounts go to each shop privately, from the request it makes on its subscription page
  const billingUrl = `${(await publicBase()).replace(/\/$/, '')}/billing`;
  const bodyText = [
    daysLeft <= 0 ? `${what} (${plan.name}) خلص يوم ${endDay}.` : `${what} (${plan.name}) بيخلص يوم ${endDay}.`,
    `قيمة الاشتراك: ${price} ${sub.currency} في الشهر.`,
    `علشان تدفع (إنستاباي، فودافون كاش، تحويل بنكي، أو PayPal من بره مصر) اطلب بيانات الدفع من صفحة الاشتراك، وهنبعتهالك: ${billingUrl}`,
    whatsapp ? `أو كلمنا على واتساب: https://wa.me/${whatsapp}` : 'أو رد على الإيميل ده.',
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
