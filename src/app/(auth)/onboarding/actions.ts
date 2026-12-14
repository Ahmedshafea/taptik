'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { all } from '@/lib/db';
import { syncProgramClass } from '@/lib/wallet/sync';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { completeOnboarding, createMerchantForUser, ensureDefaultBranch, isMenuSlugFree, RepoError } from '@/lib/repo';
import { listPlans } from '@/lib/billing/entitlements';
import { resolveTrialDays } from '@/lib/billing/trial';
import { getPaymobConfig } from '@/lib/billing/paymob';
import { BillingError, createCheckout } from '@/lib/billing/service';
import { getBillingConfig } from '@/lib/platform-config';
import { isValidPhone } from '@/lib/phone';
import { notifyNewSignup } from '@/lib/signup-notice';
import { cleanMenuSlug, isMenuSlug } from '@/lib/slug';

/** Which field the message belongs to, so it reads next to that field and not at the bottom. */
export type OnboardingField = 'name' | 'slug' | 'phone' | 'plan' | 'general';

export type OnboardingState = {
  error?: string | null;
  field?: OnboardingField | null;
  /** What the owner typed, handed back so a rejected submit never empties his form. */
  values?: {
    name: string;
    slug: string;
    country: string;
    currency: string;
    phone: string;
    full_name: string;
    plan_id: string;
  };
  /** Bumped on every rejection; the form uses it to rebuild the fields with those values. */
  attempt?: number;
};

export async function createMerchantAction(
  prev: OnboardingState,
  formData: FormData
): Promise<OnboardingState> {
  const user = await requireUser();

  const name = String(formData.get('name') ?? '').trim();
  const country = String(formData.get('country') ?? 'SA').trim();
  const currency = String(formData.get('currency') ?? 'SAR').trim();
  const fullName = String(formData.get('full_name') ?? '').trim() || user.full_name;
  // the owner's mobile: the only way to reach a new restaurant before activation
  const phone = String(formData.get('phone') ?? '').trim();
  const planId = String(formData.get('plan_id') ?? '');

  const values = {
    name,
    slug: String(formData.get('slug') ?? ''),
    country,
    currency,
    phone,
    full_name: fullName ?? '',
    plan_id: planId,
  };
  const fail = (error: string, field: OnboardingField): OnboardingState => ({
    error,
    field,
    values,
    attempt: (prev?.attempt ?? 0) + 1,
  });

  if (!name) return fail('errors.name_required', 'name');
  if (!phone) return fail('errors.phone_required', 'phone');
  if (!isValidPhone(country, phone)) return fail('errors.phone_invalid', 'phone');
  const slug = cleanMenuSlug(values.slug);
  if (!isMenuSlug(slug)) return fail('errors.slug_invalid', 'slug');
  if (!(await isMenuSlugFree(slug))) return fail('errors.slug_taken', 'slug');

  // the trial comes from the platform setting and the chosen plan's override;
  // 0 days means no trial and the shop waits for activation
  const plans = await listPlans();
  const billing = await getBillingConfig();
  const chosen = plans.find((plan) => plan.id === String(formData.get('plan_id') ?? '')) ?? plans.find((plan) => plan.id === 'menu') ?? plans[0];

  const trialDays = resolveTrialDays({ enabled: billing.trialEnabled, days: billing.trialDays }, chosen?.trial_days);
  let merchantId: string;
  try {
    merchantId = await createMerchantForUser({
      userId: user.id,
      email: user.email,
      name,
      country,
      currency,
      fullName: fullName ?? null,
      slug,
      phone,
      planId: chosen?.id ?? 'menu',
      // the plan decides: 0 trial days means no trial, and the shop waits for activation
      trialDays,
    });
  } catch (error) {
    if (error instanceof RepoError) return fail(`errors.${error.code}`, 'general');
    throw error;
  }

  // One step only: the first branch is created from the restaurant's name.
  // More branches (paid plans) are added later from the Branches page.
  await ensureDefaultBranch(merchantId, slug);
  await completeOnboarding(merchantId);
  await notifyNewSignup(merchantId);
  // the loyalty program made with the shop gets its Google Wallet class now, as one made by hand does
  const newShop = merchantId;
  after(async () => {
    const programs = await all<{ id: string }>('select id from programs where merchant_id = ?', [newShop]);
    for (const program of programs) await syncProgramClass(newShop, program.id).catch(() => undefined);
  });

  revalidatePath('/', 'layout');

  // No trial on this plan and card payment switched on: straight to Paymob. The
  // payment notification activates the shop; if the owner leaves the payment page,
  // the shop waits as before and the billing page offers the payment again.
  if (trialDays === 0 && chosen && (await getPaymobConfig()).mode === 'live') {
    let paymentUrl: string | null = null;
    try {
      paymentUrl = (await createCheckout(merchantId, chosen.id, 'checkout')).payment_url;
    } catch (error) {
      if (!(error instanceof BillingError)) throw error;
      console.error('[onboarding] checkout failed', error.code);
      redirect(`/billing?msg=${encodeURIComponent(error.code)}`);
    }
    if (paymentUrl) redirect(paymentUrl);
  }
  redirect('/dashboard');
}
