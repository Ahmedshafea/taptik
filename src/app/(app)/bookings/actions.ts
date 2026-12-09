'use server';

import { revalidatePath } from 'next/cache';
import { requireApp } from '@/lib/auth';
import { setBookingStatus } from '@/lib/repo';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { BOOKING_STATUSES, type BookingStatus } from '@/lib/bookings';

/** Cashiers are pinned to their own branch; owner and manager see every branch. */
function branchScopeFor(staff: { role: string; branch_id: string | null }): string | null {
  if (staff.role === 'cashier') return staff.branch_id ?? '__no_branch__';
  return null;
}

/** Confirm, seat, cancel or mark a no-show, from the bookings list. */
export async function setBookingStatusAction(formData: FormData): Promise<void> {
  const { staff } = await requireApp();
  // bookings come with ordering: a plan without it (or an ended one) cannot change them
  if (await featureBlockReason(staff.merchant_id, 'orders')) {
    revalidatePath('/bookings');
    return;
  }
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '') as BookingStatus;
  if (id && BOOKING_STATUSES.includes(status)) {
    await setBookingStatus(staff.merchant_id, id, status, branchScopeFor(staff));
  }
  revalidatePath('/bookings');
}
