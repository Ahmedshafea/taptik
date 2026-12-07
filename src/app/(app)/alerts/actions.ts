'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { closeAlert } from '@/lib/insights';

export async function closeAlertAction(formData: FormData) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const id = String(formData.get('alert_id') ?? '');
  // the merchant comes from the signed-in staff row, so another shop's alert id closes nothing
  if (id) await closeAlert(merchant.id, id, staff.id);
  revalidatePath('/alerts');
  revalidatePath('/dashboard');
}
