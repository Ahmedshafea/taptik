'use server';

import { revalidatePath } from 'next/cache';
import { currentUser, requirePlatformAdmin } from '@/lib/auth';
import { PRODUCT_KEYS, PRODUCT_LABELS } from '@/lib/product';
import { releaseMedia, saveLogo } from '@/lib/uploads';
import { createPasswordReset, getAppBaseUrl, getPlatformSetting } from '@/lib/repo';
import { deliverMail } from '@/lib/email';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { one } from '@/lib/db';
import type { LinkState } from '@/components/link-maker';
import { PLAN_CURRENCIES } from '@/lib/plan-currencies';
import { activateManually, startTrial, stopManually } from '@/lib/billing/service';
import { BILLING_KEYS, parseReminderDays } from '@/lib/platform-config';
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
  const { user } = await requirePlatformAdmin();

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

  revalidatePath('/admin');
  return { ok: true };
}

/**
 * Saves the product identity the whole app reads: name (ar/en), tagline
 * (ar/en) and logo. An empty field clears the value so the default shows.
 */
export async function saveProductIdentityAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const { user } = await requirePlatformAdmin();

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
  revalidatePath('/admin/brand');
  return { ok: true };
}

export async function deleteSetting(formData: FormData) {
  await requirePlatformAdmin();
  const key = String(formData.get('key') ?? '');
  if (!key) return;

  await deletePlatformSetting(key);
  revalidatePath('/admin');
}

export async function saveLink(_prev: AdminState, formData: FormData): Promise<AdminState> {
  await requirePlatformAdmin();

  const label = String(formData.get('label') ?? '').trim();
  const url = String(formData.get('url') ?? '').trim();
  const kind = String(formData.get('kind') ?? 'hosting');

  if (!label) return { error: 'admin.linkLabel' };
  if (!/^https?:\/\/.+/i.test(url)) return { error: 'admin.linkUrl' };

  await createPlatformLink({ label, url, kind });
  revalidatePath('/admin/links');
  return { ok: true };
}

export async function deleteLink(formData: FormData) {
  await requirePlatformAdmin();
  const id = String(formData.get('id') ?? '');
  if (!id) return;

  await deletePlatformLink(id);
  revalidatePath('/admin/links');
}

export async function toggleLink(formData: FormData) {
  await requirePlatformAdmin();
  const id = String(formData.get('id') ?? '');
  const nextActive = String(formData.get('is_active') ?? '') === 'true';
  if (!id) return;

  await setPlatformLinkActive(id, nextActive);
  revalidatePath('/admin/links');
}

export async function retryWalletNow() {
  await requirePlatformAdmin();
  const { drainWalletQueue } = await import('@/lib/wallet/sync');
  await drainWalletQueue(25);
  revalidatePath('/admin');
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

  const trialText = field('trial') || '0';
  const trial = Number(trialText);
  if (!Number.isInteger(trial) || trial < 0 || trial > 90) return { ok: false, error: 'admin.planErrTrial' };

  // ticked boxes arrive as several values; an older form sent one comma list
  const features = [...new Set(formData.getAll(`${prefix}features`).flatMap((value) => String(value).split(',')))]
    .map((item) => item.trim())
    .filter(Boolean);
  if (features.some((item) => !/^[a-z0-9_]+$/.test(item))) return { ok: false, error: 'admin.planErrFeatures' };

  const prices: Record<string, number | null> = {};
  for (const currency of PLAN_CURRENCIES) {
    const parsed = parsePrice(field(`price_${currency}`));
    if (!parsed.ok) return { ok: false, error: 'admin.planErrPrice' };
    prices[currency] = parsed.value;
  }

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
  if (!staff?.is_platform_admin) return { error: 'errors.not_allowed' };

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
  revalidatePath('/admin/plans');
  revalidatePath('/billing');
  revalidatePath('/settings');
  revalidatePath('/');
  revalidatePath('/onboarding');
  return { ok: true };
}

/**
 * Email through a Gmail account (app password) until a domain is verified on
 * Resend. An empty password field keeps the stored one; "remove" clears both.
 */
export async function saveMailAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  if (String(formData.get('remove') ?? '') === '1') {
    await deletePlatformSetting('smtp_user');
    await deletePlatformSetting('smtp_pass');
  } else {
    const address = String(formData.get('smtp_user') ?? '').trim();
    const pass = String(formData.get('smtp_pass') ?? '').replace(/\s+/g, '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) redirect('/admin?mail=bad_address#mail');
    if (!pass && !(await getPlatformSetting('smtp_pass'))) redirect('/admin?mail=no_pass#mail');
    await savePlatformSetting({ key: 'smtp_user', label: 'Gmail (SMTP)', value: address, isSecret: false, userId: user.id });
    if (pass) await savePlatformSetting({ key: 'smtp_pass', label: 'Gmail app password', value: pass, isSecret: true, userId: user.id });
  }
  revalidatePath('/admin');
  redirect('/admin?mail=saved#mail');
}

/** Sends a short test message to the signed-in admin. */
export async function testMailAction(): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const result = await deliverMail({
    to: user.email,
    subject: 'تجربة البريد / Email test',
    text: 'لو الرسالة دي وصلتك، الإيميلات من المنصة شغالة.\nIf you got this, email from the platform works.',
  });
  redirect(`/admin?mail=${result.sent ? 'test_ok' : `test_failed_${result.reason}`}#mail`);
}

/** One-hour reset link for a restaurant owner, for the admin to send by hand. */
export async function ownerResetLinkAction(_prev: LinkState, formData: FormData): Promise<LinkState> {
  await requirePlatformAdmin();
  const t = await getTranslations('admin');
  const owner = await one<{ user_id: string }>(
    `select user_id from staff where merchant_id = ? and role = 'owner' and status = 'active' and user_id is not null
      order by created_at asc limit 1`,
    [String(formData.get('id') ?? '')]
  );
  if (!owner) return { error: t('noOwnerAccount') };
  const token = await createPasswordReset(owner.user_id);
  return { link: `${(await getAppBaseUrl()).replace(/\/$/, '')}/reset-password/${token}` };
}

/**
 * Records a payment taken by hand and runs the shop's plan for the months
 * paid. The amount is what was received; empty means the list price.
 */
export async function activateMerchantAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const merchantId = String(formData.get('merchant_id') ?? '');
  const planId = String(formData.get('plan_id') ?? '');
  const months = Number(formData.get('months') ?? 1);
  const rawAmount = String(formData.get('amount') ?? '').trim();
  const amount = rawAmount === '' ? Number.NaN : Number(rawAmount.replace(',', '.'));
  try {
    await activateManually(merchantId, planId, months, amount);
  } catch {
    redirect('/admin/merchants?activated=failed');
  }
  revalidatePath('/admin/merchants');
  redirect('/admin/merchants?activated=1');
}

/** Stops a shop's subscription at once (nothing is deleted; activating again brings it back). */
export async function stopMerchantAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const merchantId = String(formData.get('merchant_id') ?? '');
  if (merchantId) await stopManually(merchantId);
  revalidatePath('/admin/merchants');
  redirect('/admin/merchants?stopped=1');
}

/**
 * Subscription rules: trial scope and limits, grace days, what an ended shop
 * shows, reminder days, and who gets the new-signup email. Trial length is set
 * per plan on the plans screen.
 */
export async function saveSubscriptionRulesAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const pick = (name: string, allowed: string[], fallback: string) => {
    const value = String(formData.get(name) ?? '');
    return allowed.includes(value) ? value : fallback;
  };
  const grace = Math.max(0, Math.min(60, Math.round(Number(formData.get('grace_days') ?? 7) || 0)));
  const reminderRaw = String(formData.get('reminder_days') ?? '').trim();
  const reminders = parseReminderDays(reminderRaw);
  if (reminderRaw && reminders.length === 0) redirect('/admin?rules=bad_days#rules');

  const values: [string, string, string][] = [
    [BILLING_KEYS.trialScope, 'Trial opens (plan | all)', pick('trial_scope', ['plan', 'all'], 'plan')],
    [BILLING_KEYS.trialLimits, 'Trial limits (plan | none)', pick('trial_limits', ['plan', 'none'], 'plan')],
    [BILLING_KEYS.graceDays, 'Grace days after a plan ends', String(grace)],
    [BILLING_KEYS.afterGrace, 'After the grace days (closed | menu)', pick('after_grace', ['closed', 'menu'], 'closed')],
    [BILLING_KEYS.reminderDays, 'Renewal reminder days', reminders.join(',')],
  ];
  for (const [key, label, value] of values) {
    await savePlatformSetting({ key, label, value, isSecret: false, userId: user.id });
  }

  const emails = String(formData.get('signup_notify_email') ?? '')
    .split(/[,\s]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  if (emails.some((value) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) redirect('/admin?rules=bad_email#rules');
  if (emails.length === 0) await deletePlatformSetting('signup_notify_email');
  else await savePlatformSetting({ key: 'signup_notify_email', label: 'New signup email to', value: emails.join(', '), isSecret: false, userId: user.id });
  revalidatePath('/', 'layout');
  redirect('/admin?rules=saved#rules');
}

/** WhatsApp and the transfer details shops see on their subscription page. */
export async function savePaymentDetailsAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const digits = String(formData.get('support_whatsapp') ?? '').replace(/[^\d+]/g, '');
  if (digits && !/^\+?\d{8,15}$/.test(digits)) redirect('/admin?pay=bad_whatsapp#pay');
  const save = async (key: string, label: string, value: string) => {
    if (!value) await deletePlatformSetting(key);
    else await savePlatformSetting({ key, label, value, isSecret: false, userId: user.id });
  };
  await save('support_whatsapp', 'WhatsApp (plans)', digits);
  await save(BILLING_KEYS.payInstapay, 'InstaPay', String(formData.get('pay_instapay') ?? '').trim().slice(0, 120));
  await save(BILLING_KEYS.payVodafone, 'Vodafone Cash', String(formData.get('pay_vodafone') ?? '').replace(/[^\d+]/g, '').slice(0, 20));
  await save(BILLING_KEYS.payBank, 'Bank transfer', String(formData.get('pay_bank') ?? '').trim().slice(0, 500));
  revalidatePath('/admin');
  revalidatePath('/billing');
  redirect('/admin?pay=saved#pay');
}

/** Gives one shop a free trial on the plan chosen in its row. */
export async function startTrialAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const merchantId = String(formData.get('merchant_id') ?? '');
  const days = Number(formData.get('days') ?? 14);
  const planId = String(formData.get('plan_id') ?? '') || null;
  if (merchantId) await startTrial(merchantId, days, planId);
  revalidatePath('/admin/merchants');
  redirect('/admin/merchants?trial=1');
}

/** Saves the home page texts for one language; empty fields fall back to the built-in text. */
export async function saveLandingAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const lang = String(formData.get('lang') ?? '') === 'en' ? 'en' : 'ar';
  const raw: Record<string, unknown> = {};
  for (const field of LANDING_TEXT_FIELDS) raw[field] = formData.get(field) ?? '';
  const questions = formData.getAll('faq_q').map(String);
  const answers = formData.getAll('faq_a').map(String);
  raw.faq = questions.map((q, index) => ({ q, a: answers[index] ?? '' }));

  const content = await getLandingContent();
  const next = { ...content, [lang]: cleanTexts(raw) };
  await savePlatformSetting({ key: LANDING_KEY, label: 'Home page texts', value: JSON.stringify(next), isSecret: false, userId: user.id });
  revalidatePath('/');
  revalidatePath('/terms');
  revalidatePath('/privacy');
  revalidatePath('/admin/landing');
  redirect(`/admin/landing?lang=${lang}&saved=1`);
}
