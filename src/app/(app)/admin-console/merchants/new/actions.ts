'use server';

import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { all } from '@/lib/db';
import { requirePlatformAdmin } from '@/lib/auth';
import { logAdmin } from '@/lib/admin-audit';
import { sendInviteEmail } from '@/lib/email';
import { syncProgramClass } from '@/lib/wallet/sync';
import { completeOnboarding, createMerchantWithInvite, ensureDefaultBranch, getAppBaseUrl, isMenuSlugFree, RepoError } from '@/lib/repo';
import { listPlans } from '@/lib/billing/entitlements';
import { resolveTrialDays } from '@/lib/billing/trial';
import { getBillingConfig } from '@/lib/platform-config';
import { COUNTRIES } from '@/lib/countries';
import { isValidPhone } from '@/lib/phone';
import { cleanMenuSlug, isMenuSlug } from '@/lib/slug';

export type NewShopField = 'name' | 'email' | 'phone' | 'slug' | 'general';
export type NewShopState = { error?: string; field?: NewShopField; attempt?: number };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Support adds a shop for an owner (on the phone, at a meeting). The shop is made
 * exactly as a self signup would make it, same plan rules and trial, and the owner
 * gets an invite email to set the password. Support never sees the invite link.
 */
export async function createShopAction(prev: NewShopState, formData: FormData): Promise<NewShopState> {
  const { user } = await requirePlatformAdmin();
  const str = (name: string) => String(formData.get(name) ?? '').trim();
  const fail = (error: string, field: NewShopField): NewShopState => ({ error, field, attempt: (prev.attempt ?? 0) + 1 });

  const name = str('name').slice(0, 120);
  const email = str('email').toLowerCase();
  const ownerName = str('owner_name').slice(0, 120) || null;
  const country = COUNTRIES.find((entry) => entry.code === str('country')) ?? COUNTRIES[0];
  const phone = str('phone');
  const slug = cleanMenuSlug(str('slug'));

  if (!name) return fail('name_required', 'name');
  if (!EMAIL.test(email)) return fail('email_invalid', 'email');
  if (!phone || !isValidPhone(country.code, phone)) return fail('phone_invalid', 'phone');
  if (!isMenuSlug(slug)) return fail('slug_invalid', 'slug');
  if (!(await isMenuSlugFree(slug))) return fail('slug_taken', 'slug');

  const plans = await listPlans();
  const chosen = plans.find((plan) => plan.id === str('plan_id')) ?? plans.find((plan) => plan.id === 'menu') ?? plans[0];
  const billing = await getBillingConfig();
  const trialDays = resolveTrialDays({ enabled: billing.trialEnabled, days: billing.trialDays }, chosen?.trial_days);

  let created: { merchantId: string; inviteToken: string };
  try {
    created = await createMerchantWithInvite({
      email,
      name,
      country: country.code,
      currency: country.currency,
      fullName: ownerName,
      phone,
      slug,
      planId: chosen?.id ?? 'menu',
      trialDays,
    });
  } catch (error) {
    if (error instanceof RepoError) return fail(error.code, error.code === 'email_has_account' ? 'email' : 'general');
    throw error;
  }
  const { merchantId, inviteToken } = created;
  await ensureDefaultBranch(merchantId, slug);
  await completeOnboarding(merchantId);
  after(async () => {
    const programs = await all<{ id: string }>('select id from programs where merchant_id = ?', [merchantId]);
    for (const program of programs) await syncProgramClass(merchantId, program.id).catch(() => undefined);
  });

  const sent = await sendInviteEmail({
    to: email,
    merchantName: name,
    role: 'owner',
    inviteUrl: `${(await getAppBaseUrl()).replace(/\/$/, '')}/invite/${inviteToken}`,
    locale: 'ar',
  });
  await logAdmin({
    admin: { id: user.id, email: user.email },
    merchantId,
    action: 'shop_created',
    detail: `${email} · ${chosen?.id ?? 'menu'} · invite ${sent.sent ? 'sent' : 'failed'}`,
  });
  revalidatePath('/admin-console/merchants');
  redirect(`/admin-console/merchants/${merchantId}?tab=support&msg=${sent.sent ? 'shop_created' : 'shop_created_no_mail'}`);
}
