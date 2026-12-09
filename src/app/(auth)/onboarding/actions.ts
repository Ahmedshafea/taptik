'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { completeOnboarding, createMerchantForUser, ensureDefaultBranch, isMenuSlugFree, RepoError } from '@/lib/repo';
import { listPlans } from '@/lib/billing/entitlements';
import { resolveTrialDays } from '@/lib/billing/trial';
import { getBillingConfig } from '@/lib/platform-config';
import { isValidPhone } from '@/lib/phone';
import { notifyNewSignup } from '@/lib/signup-notice';
import { cleanMenuSlug, isMenuSlug } from '@/lib/slug';

export type OnboardingState = { error?: string | null };

export async function createMerchantAction(
  _prev: OnboardingState,
  formData: FormData
): Promise<OnboardingState> {
  const user = await requireUser();

  const name = String(formData.get('name') ?? '').trim();
  const country = String(formData.get('country') ?? 'SA').trim();
  const currency = String(formData.get('currency') ?? 'SAR').trim();
  const fullName = String(formData.get('full_name') ?? '').trim() || user.full_name;
  // the owner's mobile: the only way to reach a new restaurant before activation
  const phone = String(formData.get('phone') ?? '').trim();

  if (!name) return { error: 'errors.name_required' };
  if (!phone) return { error: 'errors.phone_required' };
  if (!isValidPhone(country, phone)) return { error: 'errors.phone_invalid' };
  const slug = cleanMenuSlug(String(formData.get('slug') ?? ''));
  if (!isMenuSlug(slug)) return { error: 'errors.slug_invalid' };
  if (!(await isMenuSlugFree(slug))) return { error: 'errors.slug_taken' };

  // the trial comes from the platform setting and the chosen plan's override;
  // 0 days means no trial and the shop waits for activation
  const plans = await listPlans();
  const billing = await getBillingConfig();
  const chosen = plans.find((plan) => plan.id === String(formData.get('plan_id') ?? '')) ?? plans.find((plan) => plan.id === 'menu') ?? plans[0];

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
      trialDays: resolveTrialDays({ enabled: billing.trialEnabled, days: billing.trialDays }, chosen?.trial_days),
    });
  } catch (error) {
    if (error instanceof RepoError) return { error: `errors.${error.code}` };
    throw error;
  }

  // One step only: the first branch is created from the restaurant's name.
  // More branches (paid plans) are added later from the Branches page.
  await ensureDefaultBranch(merchantId, slug);
  await completeOnboarding(merchantId);
  await notifyNewSignup(merchantId);

  revalidatePath('/', 'layout');
  redirect('/dashboard');
}
