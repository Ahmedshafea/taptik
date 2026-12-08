'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { completeOnboarding, createMerchantForUser, ensureDefaultBranch, getPlatformSetting, isMenuSlugFree, RepoError } from '@/lib/repo';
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

  if (!name) return { error: 'errors.name_required' };
  const slug = cleanMenuSlug(String(formData.get('slug') ?? ''));
  if (!isMenuSlug(slug)) return { error: 'errors.slug_invalid' };
  if (!(await isMenuSlugFree(slug))) return { error: 'errors.slug_taken' };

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
      planId: String(formData.get('plan_id') ?? 'menu'),
      // the admin's trial setting; 0 or empty = no trial
      trialDays: Number((await getPlatformSetting('trial_days')) ?? 0) || 0,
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
