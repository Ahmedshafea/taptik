'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { pushCardUpdate } from '@/lib/push';
import { cookies } from 'next/headers';
import { BILL_RESULT_COOKIE } from './tables/bill-result';
import { requireApp } from '@/lib/auth';
import { closeTableBill, PAYMENT_METHODS, RepoError, resolveWaiterCall, setOrderStatus, type PaymentMethod } from '@/lib/repo';
import type { OrderStatus } from '@/lib/types';
import { earnFromOrder, reverseOrderEarn } from '@/lib/order-loyalty';
import { releaseOrderReward, spendOrderReward } from '@/lib/order-reward';
import * as Sentry from '@sentry/nextjs';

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
    const changed = await setOrderStatus(staff.merchant_id, id, status, branchScopeFor(staff));
    // loyalty follows the order: served earns, cancelled takes the earn back.
    // A loyalty failure must never undo or block the order's own change.
    if (changed && (status === 'served' || status === 'cancelled')) {
      try {
        if (status === 'served') {
          // a reward the guest used on the order comes off the card, then the order earns
          const rewardCard = await spendOrderReward(staff.merchant_id, id, staff.id);
          const earned = await earnFromOrder(staff.merchant_id, id, staff.id);
          // the guest's card tells them, if they turned notifications on
          const notify = earned.cardId ?? rewardCard;
          if (notify) after(() => pushCardUpdate(notify, earned.cardId ? 'earn' : 'redeem').catch(() => undefined));
        } else {
          await releaseOrderReward(staff.merchant_id, id, staff.id);
          await reverseOrderEarn(staff.merchant_id, id, staff.id);
        }
      } catch (error) {
        Sentry.captureException(error, { tags: { where: 'order-loyalty', status } });
      }
    }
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

/**
 * The guests paid: the orders shown on the table's bill are closed. Owners,
 * managers and cashiers can close a bill; a cashier only in their own branch.
 */
export async function closeTableBillAction(formData: FormData): Promise<void> {
  const { staff } = await requireApp();
  const method = String(formData.get('method') ?? '') as PaymentMethod;
  const tableLabel = String(formData.get('table') ?? '').trim();
  const branchId = String(formData.get('branch') ?? '');
  const orderIds = formData.getAll('order').map(String);
  let msg = 'paid';
  if (!PAYMENT_METHODS.includes(method) || !tableLabel || !branchId) {
    msg = 'invalid';
  } else {
    try {
      const closed = await closeTableBill(
        staff.merchant_id,
        { branchId, tableLabel, orderIds, method, staffId: staff.id },
        branchScopeFor(staff)
      );
      if (closed === 0) msg = 'alreadyClosed';
    } catch (error) {
      if (!(error instanceof RepoError)) throw error;
      msg = 'invalid';
    }
  }
  revalidatePath('/orders');
  revalidatePath('/orders/tables');
  revalidatePath('/orders/floor');
  // The result is shown by the page itself on the refresh that follows this action.
  // A redirect back to the same page with ?msg= did not always repaint it.
  (await cookies()).set(BILL_RESULT_COOKIE, JSON.stringify({ msg, table: tableLabel.slice(0, 20) }), {
    path: '/orders',
    maxAge: 15,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}
