'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { reverseTransaction } from '@/lib/order-loyalty';

/** The «take back» button: undoes one earn exactly, once. Owner and manager only. */
export async function reverseTransactionAction(formData: FormData): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = String(formData.get('id') ?? '');
  const back = String(formData.get('back') ?? '/log');
  const result = id ? await reverseTransaction(staff.merchant_id, id, staff.id, 'رجّعها صاحب المحل') : { done: false };
  revalidatePath('/log');
  revalidatePath('/customers');
  const msg = !result.done ? 'reverse_failed' : (result as { shortfall?: number }).shortfall ? 'reversed_short' : 'reversed';
  const safeBack = back.startsWith('/') && !back.startsWith('//') ? back : '/log';
  redirect(`${safeBack}${safeBack.includes('?') ? '&' : '?'}msg=${msg}`);
}
