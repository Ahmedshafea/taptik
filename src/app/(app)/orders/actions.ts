'use server';

import { revalidatePath } from 'next/cache';
import { requireApp } from '@/lib/auth';
import { resolveWaiterCall, setOrderStatus } from '@/lib/repo';
import type { OrderStatus } from '@/lib/types';

const STATUSES: OrderStatus[] = ['new', 'preparing', 'ready', 'served', 'cancelled'];

/** Cashiers are pinned to their own branch; owner and manager see every branch. */
function branchScopeFor(staff: { role: string; branch_id: string | null }): string | null {
  if (staff.role === 'cashier') return staff.branch_id ?? '__no_branch__';
  return null;
}

export async function setOrderStatusAction(formData: FormData): Promise<void> {
  const { staff } = await requireApp();
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '') as OrderStatus;
  if (id && STATUSES.includes(status)) {
    await setOrderStatus(staff.merchant_id, id, status, branchScopeFor(staff));
  }
  revalidatePath('/orders');
  revalidatePath('/dashboard');
}

export async function resolveWaiterAction(formData: FormData): Promise<void> {
  const { staff } = await requireApp();
  const id = String(formData.get('id') ?? '');
  if (id) await resolveWaiterCall(staff.merchant_id, id, branchScopeFor(staff));
  revalidatePath('/orders');
}
