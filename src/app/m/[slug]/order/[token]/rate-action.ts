'use server';

import { redirect } from 'next/navigation';
import { limitPublic } from '@/lib/guard';
import { rateOrder } from '@/lib/repo';

/** A guest rates their own order from its tracking page (the token proves it is theirs). */
export async function rateOrderAction(formData: FormData): Promise<void> {
  const slug = String(formData.get('slug') ?? '');
  const token = String(formData.get('token') ?? '');
  const rating = Number(formData.get('rating') ?? 0);
  const allowed = await limitPublic('rate', { windowMs: 60_000, max: 10, dayMax: 60 }, slug);
  if (allowed.ok) await rateOrder(slug, token, rating);
  redirect(`/m/${encodeURIComponent(slug)}/order/${encodeURIComponent(token)}`);
}
