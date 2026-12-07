'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { completeOnboarding, createBranch, createMerchantForUser, getStaffByUserId, RepoError } from '@/lib/repo';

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

  try {
    await createMerchantForUser({
      userId: user.id,
      email: user.email,
      name,
      country,
      currency,
      fullName: fullName ?? null,
    });
  } catch (error) {
    if (error instanceof RepoError) return { error: `errors.${error.code}` };
    throw error;
  }

  revalidatePath('/', 'layout');
  redirect('/onboarding');
}

export async function createBranchAction(
  _prev: OnboardingState,
  formData: FormData
): Promise<OnboardingState> {
  const user = await requireUser();
  const staff = await getStaffByUserId(user.id);
  if (!staff) return { error: 'errors.not_authenticated' };

  const name = String(formData.get('name') ?? '').trim();
  const city = String(formData.get('city') ?? '').trim();
  const address = String(formData.get('address') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();

  if (!name) return { error: 'branches.name' };

  await createBranch(staff.merchant_id, {
    name,
    code: null,
    city: city || null,
    address: address || null,
    phone: phone || null,
  });
  await completeOnboarding(staff.merchant_id);

  revalidatePath('/', 'layout');
  redirect('/dashboard');
}
