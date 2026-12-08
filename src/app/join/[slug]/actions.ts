'use server';

import { decodeSlug } from '@/lib/slug';

import { redirect } from 'next/navigation';
import { getPublicProgram, joinProgram, RepoError } from '@/lib/repo';
import { hasFeature } from '@/lib/billing/entitlements';
import { limitPublic } from '@/lib/guard';

export interface JoinState {
  error?: string | null;
}

export async function joinAction(_prev: JoinState, formData: FormData): Promise<JoinState> {
  const slug = decodeSlug(String(formData.get('slug') ?? ''));
  const allowed = await limitPublic('join', { windowMs: 60_000, max: 5, dayMax: 10 }, slug);
  if (!allowed.ok) return { error: allowed.message };
  const fullName = String(formData.get('full_name') ?? '');
  const phone = String(formData.get('phone') ?? '');
  const marketingOptIn = formData.get('opt_in') === 'on';

  const found = await getPublicProgram(slug);
  if (!found || !(await hasFeature(found.merchant.id, 'loyalty'))) return { error: 'errors.program_not_found' };

  let cardCode = '';
  try {
    const result = await joinProgram({ slug, fullName, phone, marketingOptIn });
    cardCode = result.cardCode;
  } catch (error) {
    if (error instanceof RepoError) return { error: `errors.${error.code}` };
    throw error;
  }

  redirect(`/card/${cardCode}`);
}
