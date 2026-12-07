'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { createOption, createOptionGroup, deleteOption, deleteOptionGroup } from '@/lib/repo';

export async function addGroupAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const itemId = String(formData.get('itemId') ?? '');
  const name = String(formData.get('name') ?? '').trim().slice(0, 40);
  const kind = String(formData.get('kind') ?? 'single') === 'multi' ? 'multi' : 'single';
  const isRequired = String(formData.get('required') ?? '') !== '';
  if (itemId && name) await createOptionGroup(merchant.id, itemId, { name, kind, is_required: isRequired });
  revalidatePath(`/menu/items/${itemId}/options`);
  revalidatePath('/menu');
}

export async function addOptionAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const itemId = String(formData.get('itemId') ?? '');
  const groupId = String(formData.get('groupId') ?? '');
  const name = String(formData.get('name') ?? '').trim().slice(0, 40);
  const price = Number(formData.get('price') ?? 0);
  if (itemId && groupId && name) {
    await createOption(merchant.id, itemId, groupId, { name, price_delta: Number.isFinite(price) ? price : 0 });
  }
  revalidatePath(`/menu/items/${itemId}/options`);
  revalidatePath('/menu');
}

export async function removeGroupAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const itemId = String(formData.get('itemId') ?? '');
  const groupId = String(formData.get('groupId') ?? '');
  if (groupId) await deleteOptionGroup(merchant.id, groupId);
  revalidatePath(`/menu/items/${itemId}/options`);
  revalidatePath('/menu');
}

export async function removeOptionAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const itemId = String(formData.get('itemId') ?? '');
  const optionId = String(formData.get('optionId') ?? '');
  if (optionId) await deleteOption(merchant.id, optionId);
  revalidatePath(`/menu/items/${itemId}/options`);
  revalidatePath('/menu');
}
