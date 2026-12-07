'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { runDigest } from '@/lib/digest';

export async function runDigestNowAction() {
  const { merchant } = await requireRole(['owner', 'manager']);
  await runDigest(merchant.id, { force: true });
  revalidatePath('/digest');
}
