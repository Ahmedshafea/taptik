'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import * as Sentry from '@sentry/nextjs';
import { limitPublic } from '@/lib/guard';
import { cancelOrderByGuest } from '@/lib/repo';
import { releaseOrderReward } from '@/lib/order-reward';

/**
 * The guest cancels their own order while it's still new and within the first
 * minutes; the shop gets an alert. A few per day at most from the same device.
 */
export async function cancelOrderAction(formData: FormData): Promise<void> {
  const slug = String(formData.get('slug') ?? '');
  const token = String(formData.get('token') ?? '');
  const back = `/m/${encodeURIComponent(slug)}/order/${encodeURIComponent(token)}`;
  const allowed = await limitPublic('guest-cancel', { windowMs: 60 * 60_000, max: 3, dayMax: 6 });
  if (!allowed.ok) redirect(`${back}?cancel=limit`);
  const done = await cancelOrderByGuest(slug, token, String(formData.get('reason') ?? ''));
  if (!done) redirect(`${back}?cancel=late`);
  // a reward held for the order goes back on the guest's card
  try {
    await releaseOrderReward(done.merchantId, done.orderId, null);
  } catch (error) {
    Sentry.captureException(error, { tags: { where: 'guest-cancel' } });
  }
  revalidatePath('/orders');
  redirect(`${back}?cancel=done`);
}
