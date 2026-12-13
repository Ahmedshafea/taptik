'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { createBranch, deleteBranch, RepoError, setBranchActive, updateBranch } from '@/lib/repo';

export type BranchState = { ok?: boolean; error?: string | null };

export async function createBranchAction(_prev: BranchState, formData: FormData): Promise<BranchState> {
  const { staff } = await requireRole(['owner', 'manager']);

  const name = String(formData.get('name') ?? '').trim();
  const code = String(formData.get('code') ?? '').trim();
  const city = String(formData.get('city') ?? '').trim();
  const address = String(formData.get('address') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();

  if (!name) return { error: 'branches.name' };

  try {
    await createBranch(staff.merchant_id, {
      name,
      code: code || null,
      city: city || null,
      address: address || null,
      phone: phone || null,
    });
  } catch (error) {
    if (error instanceof RepoError) return { error: `errors.${error.code}` };
    // Unique (merchant_id, code) constraint
    if (String(error).includes('UNIQUE')) return { error: 'branches.code' };
    throw error;
  }

  revalidatePath('/branches');
  return { ok: true };
}

/** Fixing a branch is a correction, not a new place: same rules as adding one, no plan limit. */
export async function updateBranchAction(_prev: BranchState, formData: FormData): Promise<BranchState> {
  const { staff } = await requireRole(['owner', 'manager']);

  const id = String(formData.get('id') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  const city = String(formData.get('city') ?? '').trim();
  const address = String(formData.get('address') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();

  if (!id) return { error: 'branches.name' };
  if (!name) return { error: 'branches.name' };

  await updateBranch(staff.merchant_id, id, {
    name,
    city: city || null,
    address: address || null,
    address_en: String(formData.get('address_en') ?? '').trim().slice(0, 200) || null,
    phone: phone || null,
  });

  revalidatePath('/branches');
  return { ok: true };
}

export async function toggleBranch(formData: FormData) {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = String(formData.get('id') ?? '');
  const nextActive = String(formData.get('is_active') ?? '') === 'true';
  if (!id) return;

  await setBranchActive(staff.merchant_id, id, nextActive);
  revalidatePath('/branches');
}

export async function deleteBranchAction(formData: FormData) {
  const { staff } = await requireRole(['owner']);
  const id = String(formData.get('id') ?? '');
  if (!id) return;

  await deleteBranch(staff.merchant_id, id);
  revalidatePath('/branches');
}
