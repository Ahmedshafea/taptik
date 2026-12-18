'use server';
import { cookies } from 'next/headers';

import { revalidatePath } from 'next/cache';
import { currentUser, requirePlatformAdmin } from '@/lib/auth';
import { PRODUCT_KEYS, PRODUCT_LABELS } from '@/lib/product';
import { CONTACT_KEYS, CONTACT_LABELS, normaliseEmail, normalisePhone } from '@/lib/contact';
import { releaseMedia, saveLogo } from '@/lib/uploads';
import { createPasswordReset, getAppBaseUrl, getPlatformSetting } from '@/lib/repo';
import { deliverMail } from '@/lib/email';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { one } from '@/lib/db';
import type { LinkState } from '@/components/link-maker';
import { PLAN_CURRENCIES } from '@/lib/plan-currencies';
import { logAdmin } from '@/lib/admin-audit';
import { PAYMOB_ENABLED_KEY } from '@/lib/billing/paymob';
import { whatsappNumber } from '@/lib/whatsapp';
import { parsePlanTrialInput } from '@/lib/billing/trial';
import { BILLING_KEYS, parseAfterReminderDays, parseReminderDays } from '@/lib/platform-config';
import { cleanTexts, getLandingContent, LANDING_KEY, LANDING_TEXT_FIELDS } from '@/lib/landing-content';
import {
  createPlatformLink,
  getStaffByUserId,
  listPlansAdmin,
  savePlansAdmin,
  type PlanAdminInput,
  deletePlatformLink,
  deletePlatformSetting,
  savePlatformSetting,
  setPlatformLinkActive,
  setPlatformValue,
} from '@/lib/repo';

export type AdminState = { ok?: boolean; error?: string | null };

function normalizeKey(raw: string) {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export async function saveSetting(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const { user } = await requirePlatformAdmin('full');

  const key = normalizeKey(String(formData.get('key') ?? ''));
  const label = String(formData.get('label') ?? '').trim();
  const rawValue = String(formData.get('value') ?? '').trim();
  const isSecret = String(formData.get('is_secret') ?? '') === 'on' || String(formData.get('is_secret') ?? '') === 'true';

  if (!key) return { error: 'admin.newKeyName' };

  try {
    await savePlatformSetting({
      key,
      label: label || null,
      // Empty field keeps the stored value, so a masked secret is never wiped by accident.
      value: rawValue ? rawValue : null,
      isSecret,
      userId: user.id,
    });
  } catch {
    return { error: 'errors.unknown' };
  }

  revalidatePath('/admin-console', 'layout');
  return { ok: true };
}

/**
 * Saves the product identity the whole app reads: name (ar/en), tagline
 * (ar/en) and logo. An empty field clears the value so the default shows.
 */
export async function saveProductIdentityAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const { user } = await requirePlatformAdmin('full');

  const field = (name: string) => String(formData.get(name) ?? '').trim();

  await setPlatformValue({ key: PRODUCT_KEYS.nameAr, label: PRODUCT_LABELS.nameAr, value: field('name_ar'), userId: user.id });
  await setPlatformValue({ key: PRODUCT_KEYS.nameEn, label: PRODUCT_LABELS.nameEn, value: field('name_en'), userId: user.id });
  await setPlatformValue({ key: PRODUCT_KEYS.taglineAr, label: PRODUCT_LABELS.taglineAr, value: field('tagline_ar'), userId: user.id });
  await setPlatformValue({ key: PRODUCT_KEYS.taglineEn, label: PRODUCT_LABELS.taglineEn, value: field('tagline_en'), userId: user.id });

  const file = formData.get('logo');
  const oldLogo = await getPlatformSetting(PRODUCT_KEYS.logoUrl);
  if (file instanceof File && file.size > 0) {
    try {
      const url = await saveLogo(file, 'brand');
      await setPlatformValue({ key: PRODUCT_KEYS.logoUrl, label: PRODUCT_LABELS.logoUrl, value: url, userId: user.id });
    } catch (error) {
      const code = (error as Error).message;
      if (code === 'logo_type') return { error: 'admin.brandLogoType' };
      if (code === 'logo_too_large') return { error: 'admin.brandLogoTooLarge' };
      throw error;
    }
  } else if (String(formData.get('remove_logo') ?? '') !== '') {
    await setPlatformValue({ key: PRODUCT_KEYS.logoUrl, label: PRODUCT_LABELS.logoUrl, value: null, userId: user.id });
  }
  // the previous brand logo goes once nothing uses it
  if (oldLogo && oldLogo !== (await getPlatformSetting(PRODUCT_KEYS.logoUrl))) await releaseMedia(oldLogo);

  revalidatePath('/', 'layout');
  revalidatePath('/admin-console/brand');
  return { ok: true };
}

export async function deleteSetting(formData: FormData) {
  await requirePlatformAdmin('full');
  const key = String(formData.get('key') ?? '');
  if (!key) return;

  await deletePlatformSetting(key);
  revalidatePath('/admin-console', 'layout');
}

export async function saveLink(_prev: AdminState, formData: FormData): Promise<AdminState> {
  await requirePlatformAdmin('full');

  const label = String(formData.get('label') ?? '').trim();
  const url = String(formData.get('url') ?? '').trim();
  const kind = String(formData.get('kind') ?? 'hosting');

  if (!label) return { error: 'admin.linkLabel' };
  if (!/^https?:\/\/.+/i.test(url)) return { error: 'admin.linkUrl' };

  await createPlatformLink({ label, url, kind });
  revalidatePath('/admin-console/links');
  return { ok: true };
}

export async function deleteLink(formData: FormData) {
  await requirePlatformAdmin('full');
  const id = String(formData.get('id') ?? '');
  if (!id) return;

  await deletePlatformLink(id);
  revalidatePath('/admin-console/links');
}

export async function toggleLink(formData: FormData) {
  await requirePlatformAdmin('full');
  const id = String(formData.get('id') ?? '');
  const nextActive = String(formData.get('is_active') ?? '') === 'true';
  if (!id) return;

  await setPlatformLinkActive(id, nextActive);
  revalidatePath('/admin-console/links');
}

/** Shows or hides «Add to Google Wallet» on every customer card. */
export async function setWalletButtonAction(formData: FormData) {
  const { user } = await requirePlatformAdmin('full');
  const on = String(formData.get('on') ?? '') === '1';
  const { WALLET_BUTTON_KEY } = await import('@/lib/wallet/config');
  const { setPlatformValue } = await import('@/lib/repo');
  await setPlatformValue({ key: WALLET_BUTTON_KEY, label: 'Google Wallet button shown to customers', value: on ? '1' : '0', userId: user.id });
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'wallet_button', detail: on ? 'shown' : 'hidden' });
  revalidatePath('/admin-console', 'layout');
}

export async function retryWalletNow() {
  await requirePlatformAdmin('full');
  const { drainWalletQueue, requeueFailedPasses } = await import('@/lib/wallet/sync');
  // rows that used up their attempts are put back too: a failure caused by a
  // bug (a 409 on a pass Google already holds) clears once the bug is fixed
  await requeueFailedPasses();
  await drainWalletQueue(25);
  revalidatePath('/admin-console', 'layout');
}

/* ---------------------------------------------------------- plans editor */

export type PlansState = { ok?: boolean; error?: string | null };

function parsePrice(raw: string): { ok: true; value: number | null } | { ok: false } {
  const text = raw.trim();
  if (!text) return { ok: true, value: null };
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return { ok: false };
  return { ok: true, value: Math.round(value * 100) / 100 };
}

type ReadPlan = { ok: true; plan: Omit<PlanAdminInput, 'id' | 'is_featured'> } | { ok: false; error: string };

function readLimit(raw: FormDataEntryValue | null): number | null | 'bad' {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 'bad';
}

/** Reads one plan's fields; existing plans use the prefix plan_<id>_, the new one new_. */
function readPlan(formData: FormData, prefix: string, isNew: boolean): ReadPlan {
  const field = (name: string) => String(formData.get(`${prefix}${name}`) ?? '').trim();
  const name = field('name');
  if (!name) return { ok: false, error: 'admin.planErrName' };

  const limits: Record<string, number | null> = {};
  for (const [key, input] of [
    ['branch_limit', 'branch'],
    ['item_limit', 'items'],
    ['staff_limit', 'staff'],
    ['table_limit', 'tables'],
    ['customer_limit', 'customers'],
  ] as const) {
    const value = readLimit(formData.get(`${prefix}${input}`));
    if (value === 'bad') return { ok: false, error: key === 'branch_limit' ? 'admin.planErrBranch' : 'admin.planErrLimit' };
    limits[key] = value;
  }

  const sort = Number(field('sort') || '0');
  if (!Number.isInteger(sort) || sort < 0) return { ok: false, error: 'admin.planErrSort' };

  // blank follows the platform trial, 0 means no trial on this plan, a number is that many days
  const parsedTrial = parsePlanTrialInput(field('trial'));
  if (parsedTrial.kind === 'invalid') return { ok: false, error: 'admin.planErrTrial' };
  const trial = parsedTrial.kind === 'days' ? parsedTrial.days : null;

  // ticked boxes arrive as several values; an older form sent one comma list
  const features = [...new Set(formData.getAll(`${prefix}features`).flatMap((value) => String(value).split(',')))]
    .map((item) => item.trim())
    .filter(Boolean);
  if (features.some((item) => !/^[a-z0-9_]+$/.test(item))) return { ok: false, error: 'admin.planErrFeatures' };

  const prices: Record<string, number | null> = {};
  const introPrices: Record<string, number | null> = {};
  for (const currency of PLAN_CURRENCIES) {
    const parsed = parsePrice(field(`price_${currency}`));
    if (!parsed.ok) return { ok: false, error: 'admin.planErrPrice' };
    prices[currency] = parsed.value;
    const intro = parsePrice(field(`intro_price_${currency}`));
    if (!intro.ok) return { ok: false, error: 'admin.planErrIntro' };
    introPrices[currency] = intro.value;
  }
  const monthsRaw = field('intro_months').trim();
  const introMonths = monthsRaw ? Number(monthsRaw) : 0;
  if (!Number.isInteger(introMonths) || introMonths < 0 || introMonths > 24) return { ok: false, error: 'admin.planErrIntro' };

  return {
    ok: true,
    plan: {
      name,
      name_en: field('name_en') || null,
      tagline: field('tagline') || null,
      tagline_en: field('tagline_en') || null,
      branch_limit: limits.branch_limit,
      item_limit: limits.item_limit,
      staff_limit: limits.staff_limit,
      table_limit: limits.table_limit,
      customer_limit: limits.customer_limit,
      trial_days: trial,
      features,
      sort_order: sort,
      // a new plan starts shown
      is_active: isNew || formData.get(`${prefix}active`) !== null,
      prices,
      intro_prices: introPrices,
      intro_months: introMonths,
    },
  };
}

/**
 * One save for the whole plans screen: every plan's names, description,
 * prices per currency, features, limits, trial days, order and on/off switch,
 * the "most popular" choice, and an optional new plan.
 */
export async function savePlansAction(_prev: PlansState, formData: FormData): Promise<PlansState> {
  const user = await currentUser();
  const staff = user ? await getStaffByUserId(user.id) : null;
  if (!staff?.is_platform_admin || staff.admin_role !== 'full') return { error: 'errors.not_allowed' };

  const ids = new Set<string>();
  for (const key of formData.keys()) {
    const match = /^plan_(.+)_name$/.exec(key);
    if (match) ids.add(match[1]);
  }
  if (ids.size === 0) return { error: 'errors.unknown' };
  const featured = String(formData.get('featured') ?? '');

  const plans: PlanAdminInput[] = [];
  for (const id of ids) {
    const read = readPlan(formData, `plan_${id}_`, false);
    if (!read.ok) return { error: read.error };
    plans.push({ id, ...read.plan, is_featured: featured === id });
  }

  const newId = String(formData.get('new_id') ?? '').trim().toLowerCase();
  if (newId) {
    if (!/^[a-z][a-z0-9_]{1,31}$/.test(newId)) return { error: 'admin.planErrId' };
    const current = await listPlansAdmin([...PLAN_CURRENCIES]);
    if (current.some((plan) => plan.id === newId)) return { error: 'admin.planErrDup' };
    const read = readPlan(formData, 'new_', true);
    if (!read.ok) return { error: read.error };
    plans.push({ id: newId, ...read.plan, is_featured: featured === '__new' });
  }

  await savePlansAdmin(plans, [...PLAN_CURRENCIES]);
  await logAdmin({
    admin: { id: user!.id, email: user!.email },
    action: 'plans',
    detail: plans.map((plan) => `${plan.id}: ${plan.is_active ? 'on' : 'off'} trial=${plan.trial_days} ${JSON.stringify(plan.prices)}`).join(' | '),
  });
  revalidatePath('/admin-console/plans');
  revalidatePath('/billing');
  revalidatePath('/settings');
  revalidatePath('/');
  revalidatePath('/onboarding');
  return { ok: true };
}

/**
 * All platform email goes through one SMTP account: Gmail (app password) or a
 * sending service such as Brevo (server, port, login and SMTP key). An empty
 * password field keeps the stored one; "remove" clears them all.
 */
export async function saveMailAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  if (String(formData.get('remove') ?? '') === '1') {
    for (const key of ['smtp_user', 'smtp_pass', 'smtp_host', 'smtp_port', 'smtp_from', 'smtp_reply_to']) await deletePlatformSetting(key);
  } else {
    const isAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    const login = String(formData.get('smtp_user') ?? '').trim();
    const pass = String(formData.get('smtp_pass') ?? '').replace(/\s+/g, '');
    const host = String(formData.get('smtp_host') ?? '').trim().toLowerCase() || 'smtp.gmail.com';
    const port = Number(String(formData.get('smtp_port') ?? '').trim() || 465);
    const from = String(formData.get('smtp_from') ?? '').trim();
    const replyTo = String(formData.get('smtp_reply_to') ?? '').trim();
    // the sender must be an address; the login only when it is also the sender
    if (!login || (!from && !isAddress(login))) redirect('/admin-console/settings?tab=email&mail=bad_address');
    if ((from && !isAddress(from)) || (replyTo && !isAddress(replyTo))) redirect('/admin-console/settings?tab=email&mail=bad_address');
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) redirect('/admin-console/settings?tab=email&mail=bad_server');
    if (!pass && !(await getPlatformSetting('smtp_pass'))) redirect('/admin-console/settings?tab=email&mail=no_pass');
    await savePlatformSetting({ key: 'smtp_user', label: 'SMTP login', value: login, isSecret: false, userId: user.id });
    if (pass) await savePlatformSetting({ key: 'smtp_pass', label: 'SMTP password / key', value: pass, isSecret: true, userId: user.id });
    await savePlatformSetting({ key: 'smtp_host', label: 'SMTP server', value: host, isSecret: false, userId: user.id });
    await savePlatformSetting({ key: 'smtp_port', label: 'SMTP port', value: String(port), isSecret: false, userId: user.id });
    if (from) await savePlatformSetting({ key: 'smtp_from', label: 'Sender address', value: from, isSecret: false, userId: user.id });
    else await deletePlatformSetting('smtp_from');
    if (replyTo) await savePlatformSetting({ key: 'smtp_reply_to', label: 'Reply-to address', value: replyTo, isSecret: false, userId: user.id });
    else await deletePlatformSetting('smtp_reply_to');
  }
  revalidatePath('/admin-console', 'layout');
  redirect('/admin-console/settings?tab=email&mail=saved');
}

/**
 * Sign in with Google: the OAuth client id and secret from Google Cloud. An
 * empty secret keeps the stored one; "remove" turns the Google button off.
 */
export async function saveGoogleAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  if (String(formData.get('remove') ?? '') === '1') {
    await deletePlatformSetting('google_client_id');
    await deletePlatformSetting('google_client_secret');
    revalidatePath('/', 'layout');
    redirect('/admin-console/settings?tab=security&google=removed#google');
  }
  const clientId = String(formData.get('google_client_id') ?? '').trim();
  const secret = String(formData.get('google_client_secret') ?? '').trim();
  if (!/^[0-9a-z-]+\.apps\.googleusercontent\.com$/i.test(clientId)) redirect('/admin-console/settings?tab=security&google=bad#google');
  if (!secret && !(await getPlatformSetting('google_client_secret'))) redirect('/admin-console/settings?tab=security&google=bad#google');
  if (secret && !/^[\x21-\x7e]{10,200}$/.test(secret)) redirect('/admin-console/settings?tab=security&google=bad#google');
  await savePlatformSetting({ key: 'google_client_id', label: 'Google sign-in client id', value: clientId, isSecret: false, userId: user.id });
  if (secret) await savePlatformSetting({ key: 'google_client_secret', label: 'Google sign-in client secret', value: secret, isSecret: true, userId: user.id });
  revalidatePath('/', 'layout');
  redirect('/admin-console/settings?tab=security&google=saved#google');
}

/** Sends a short test message to the signed-in admin. */
export async function testMailAction(): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  const result = await deliverMail({
    to: user.email,
    subject: 'تجربة البريد / Email test',
    text: 'لو الرسالة دي وصلتك، الإيميلات من المنصة شغالة.\nIf you got this, email from the platform works.',
  });
  if (result.sent) redirect('/admin-console/settings?tab=email&mail=test_ok');
  // the mail server's own words (no password in them), so the admin can tell a
  // wrong key from an unverified sender from an account the service hasn't opened
  const detail = (result.detail ?? '').replace(/\s+/g, ' ').slice(0, 240);
  console.error('[mail test failed]', result.reason, detail);
  // kept a minute in a cookie only this page reads, not in the address (history, server logs)
  if (detail) (await cookies()).set('mail_why', detail, { httpOnly: true, sameSite: 'lax', secure: true, maxAge: 60, path: '/admin-console/settings' });
  redirect(`/admin-console/settings?tab=email&mail=test_failed_${result.reason}`);
}

/** One-hour reset link for a restaurant owner, for the admin to send by hand. */
/**
 * A password link shown on screen, for when email can't reach the owner. Whoever
 * holds the link can take over the shop, so only full admins may make one and
 * every link is recorded. Support sends the reset email to the owner instead.
 */
export async function ownerResetLinkAction(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const { user } = await requirePlatformAdmin('full');
  const t = await getTranslations('admin');
  const merchantId = String(formData.get('id') ?? '');
  const owner = await one<{ user_id: string; email: string }>(
    `select user_id, email from staff where merchant_id = ? and role = 'owner' and status = 'active' and user_id is not null
      order by created_at asc limit 1`,
    [merchantId]
  );
  if (!owner) return { error: t('noOwnerAccount') };
  const token = await createPasswordReset(owner.user_id);
  await logAdmin({ admin: { id: user.id, email: user.email }, merchantId, action: 'owner_reset_link', detail: owner.email });
  return { link: `${(await getAppBaseUrl()).replace(/\/$/, '')}/reset-password/${token}` };
}

/**
 * Subscription rules: trial scope and limits, grace days, what an ended shop
 * shows, reminder days, and who gets the new-signup email. Trial length is set
 * per plan on the plans screen.
 */
export async function saveSubscriptionRulesAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  const pick = (name: string, allowed: string[], fallback: string) => {
    const value = String(formData.get(name) ?? '');
    return allowed.includes(value) ? value : fallback;
  };
  const grace = Math.max(0, Math.min(60, Math.round(Number(formData.get('grace_days') ?? 7) || 0)));
  const reminderRaw = String(formData.get('reminder_days') ?? '').trim();
  const reminders = parseReminderDays(reminderRaw);
  if (reminderRaw && reminders.length === 0) redirect('/admin-console/settings?tab=subscription&rules=bad_days');
  const afterRaw = String(formData.get('after_reminder_days') ?? '').trim();
  const afterReminders = parseAfterReminderDays(afterRaw);
  if (afterRaw && afterReminders.length === 0) redirect('/admin-console/settings?tab=subscription&rules=bad_days');

  const values: [string, string, string][] = [
    [BILLING_KEYS.graceDays, 'Grace days after a plan ends', String(grace)],
    [BILLING_KEYS.afterGrace, 'After the grace days (closed | menu)', pick('after_grace', ['closed', 'menu'], 'closed')],
    [BILLING_KEYS.reminderDays, 'Renewal reminder days', reminders.join(',')],
    [BILLING_KEYS.afterReminderDays, 'Reminder days after the end (grace)', afterReminders.join(',')],
  ];
  for (const [key, label, value] of values) {
    await savePlatformSetting({ key, label, value, isSecret: false, userId: user.id });
  }

  const emails = String(formData.get('signup_notify_email') ?? '')
    .split(/[,\s]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  if (emails.some((value) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) redirect('/admin-console/settings?tab=subscription&rules=bad_email');
  if (emails.length === 0) await deletePlatformSetting('signup_notify_email');
  else await savePlatformSetting({ key: 'signup_notify_email', label: 'New signup email to', value: emails.join(', '), isSecret: false, userId: user.id });
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'rules', detail: values.map(([key, , value]) => `${key}=${value}`).join(' ') });
  revalidatePath('/', 'layout');
  redirect('/admin-console/settings?tab=subscription&rules=saved');
}

/** WhatsApp and the transfer details shops see on their subscription page. */
export async function savePaymentDetailsAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  // stored in the international form wa.me needs (01... becomes 201...)
  const typed = String(formData.get('support_whatsapp') ?? '').trim();
  const digits = whatsappNumber(typed);
  if (typed && !digits) redirect('/admin-console/settings?tab=payment&pay=bad_whatsapp');
  const save = async (key: string, label: string, value: string) => {
    if (!value) await deletePlatformSetting(key);
    else await savePlatformSetting({ key, label, value, isSecret: false, userId: user.id });
  };
  await save('support_whatsapp', 'WhatsApp (plans)', digits);
  await save(BILLING_KEYS.payInstapay, 'InstaPay', String(formData.get('pay_instapay') ?? '').trim().slice(0, 120));
  await save(BILLING_KEYS.payVodafone, 'Vodafone Cash', String(formData.get('pay_vodafone') ?? '').replace(/[^\d+]/g, '').slice(0, 20));
  await save(BILLING_KEYS.payBank, 'Bank transfer', String(formData.get('pay_bank') ?? '').trim().slice(0, 500));
  await save(BILLING_KEYS.payPaypal, 'PayPal', String(formData.get('pay_paypal') ?? '').trim().slice(0, 300));
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'payment_details' });
  revalidatePath('/admin-console', 'layout');
  revalidatePath('/billing');
  redirect('/admin-console/settings?tab=payment&pay=saved');
}

/**
 * The contact details every public page shows. An empty field clears the setting so the
 * default shows again; a phone or an email that does not parse is refused, not saved.
 */
export async function saveContactAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  const address = String(formData.get('contact_address') ?? '').trim().slice(0, 200);
  const phoneRaw = String(formData.get('contact_phone') ?? '').trim();
  const emailRaw = String(formData.get('contact_email') ?? '').trim();
  const whatsappRaw = String(formData.get('contact_whatsapp') ?? '').trim();
  const phone = phoneRaw ? normalisePhone(phoneRaw) : '';
  const email = emailRaw ? normaliseEmail(emailRaw) : '';
  const whatsapp = whatsappRaw ? normalisePhone(whatsappRaw) : '';
  if (phoneRaw && !phone) redirect('/admin-console/settings?tab=identity&contact=bad_phone');
  if (emailRaw && !email) redirect('/admin-console/settings?tab=identity&contact=bad_email');
  if (whatsappRaw && !whatsapp) redirect('/admin-console/settings?tab=identity&contact=bad_phone');

  const save = async (key: string, label: string, value: string) => {
    if (!value) await deletePlatformSetting(key);
    else await savePlatformSetting({ key, label, value, isSecret: false, userId: user.id });
  };
  await save(CONTACT_KEYS.address, CONTACT_LABELS.address, address);
  await save(CONTACT_KEYS.phone, CONTACT_LABELS.phone, phone ?? '');
  await save(CONTACT_KEYS.email, CONTACT_LABELS.email, email ?? '');
  await save(CONTACT_KEYS.whatsapp, CONTACT_LABELS.whatsapp, whatsapp ?? '');

  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'contact_details' });
  revalidatePath('/admin-console', 'layout');
  revalidatePath('/');
  revalidatePath('/terms');
  revalidatePath('/privacy');
  revalidatePath('/refunds');
  redirect('/admin-console/settings?tab=identity&contact=saved');
}

/** Saves the home page texts for one language; empty fields fall back to the built-in text. */
export async function saveLandingAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  const lang = String(formData.get('lang') ?? '') === 'en' ? 'en' : 'ar';
  const raw: Record<string, unknown> = {};
  for (const field of LANDING_TEXT_FIELDS) raw[field] = formData.get(field) ?? '';
  const questions = formData.getAll('faq_q').map(String);
  const answers = formData.getAll('faq_a').map(String);
  raw.faq = questions.map((q, index) => ({ q, a: answers[index] ?? '' }));

  const content = await getLandingContent();
  const next = { ...content, [lang]: cleanTexts(raw) };
  await savePlatformSetting({ key: LANDING_KEY, label: 'Home page texts', value: JSON.stringify(next), isSecret: false, userId: user.id });
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'landing', detail: lang });
  revalidatePath('/');
  revalidatePath('/terms');
  revalidatePath('/privacy');
  revalidatePath('/admin-console/landing');
  redirect(`/admin-console/landing?lang=${lang}&saved=1`);
}

/**
 * Paymob, from the Payment tab. The secret key and the HMAC are written only when
 * typed (an empty box keeps what is stored) and are stored encrypted. The keys are
 * checked for the common mix-up of public and secret key before anything is saved.
 */
export async function savePaymobAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  const text = (name: string, max = 400) => String(formData.get(name) ?? '').replace(/\s+/g, '').slice(0, max);
  const secretKey = text('paymob_secret_key');
  const publicKey = text('paymob_public_key');
  const hmac = text('paymob_hmac_secret', 200);
  // Arabic or Persian digits typed from a phone keyboard count as the same digits
  const digits = (value: string) => value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const card = digits(text('paymob_integration_id', 20));
  const wallet = digits(text('paymob_wallet_integration_id', 20));

  const fail = (code: string): never => redirect(`/admin-console/settings?tab=payment&paymob=${code}`);
  if (secretKey && !/_sk_/.test(secretKey)) fail('bad_secret');
  if (publicKey && !/_pk_/.test(publicKey)) fail('bad_public');
  // an integration id is a short number from the Paymob dashboard; a leading 0 or 10+ digits is a phone number pasted by mistake
  const integrationOk = (value: string) => !value || /^[1-9]\d{2,8}$/.test(value);
  if (!integrationOk(card) || !integrationOk(wallet)) fail('bad_integration');

  // secrets: only when typed, so saving the form again never wipes them
  if (secretKey) await savePlatformSetting({ key: 'paymob_api_key', label: 'Paymob secret key', value: secretKey, isSecret: true, userId: user.id });
  if (hmac) await savePlatformSetting({ key: 'paymob_hmac_secret', label: 'Paymob HMAC secret', value: hmac, isSecret: true, userId: user.id });
  // plain values: what the form shows is what is stored
  await savePlatformSetting({ key: 'paymob_public_key', label: 'Paymob public key', value: publicKey, isSecret: false, userId: user.id });
  await savePlatformSetting({ key: 'paymob_integration_id', label: 'Paymob card integration ID', value: card, isSecret: false, userId: user.id });
  await savePlatformSetting({ key: 'paymob_wallet_integration_id', label: 'Paymob wallet integration ID', value: wallet, isSecret: false, userId: user.id });

  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'paymob_settings' });
  redirect('/admin-console/settings?tab=payment&paymob=saved');
}

/**
 * Online collection on or off. Off (the default), every subscription is paid by
 * hand through payment requests, whatever keys are saved; the keys stay for later.
 */
export async function paymobSwitchAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  const on = String(formData.get('on') ?? '') === '1';
  if (on) await savePlatformSetting({ key: PAYMOB_ENABLED_KEY, label: 'Collect subscriptions through Paymob', value: '1', isSecret: false, userId: user.id });
  else await deletePlatformSetting(PAYMOB_ENABLED_KEY);
  await logAdmin({ admin: { id: user.id, email: user.email }, action: 'paymob_settings', detail: on ? 'online on' : 'online off' });
  revalidatePath('/admin-console', 'layout');
  revalidatePath('/billing');
  redirect(`/admin-console/settings?tab=payment&paymob=${on ? 'switched_on' : 'switched_off'}`);
}
