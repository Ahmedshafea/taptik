'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { markAlertsRead } from '@/lib/repo';

export async function markAlertsReadAction() {
  const { merchant } = await requireRole(['owner', 'manager']);
  await markAlertsRead(merchant.id);
  revalidatePath('/dashboard');
}
