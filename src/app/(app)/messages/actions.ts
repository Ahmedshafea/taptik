'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { requireRole } from '@/lib/auth';
import { createCampaign, drainMessageDeliveries, MessageError } from '@/lib/wallet/messages';

export async function sendWalletMessageAction(formData: FormData) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const header = String(formData.get('header') ?? '');
  const body = String(formData.get('body') ?? '');
  const notify = String(formData.get('notify') ?? '') === 'on';

  let target = '/messages?msg=sent';
  try {
    const result = await createCampaign({ merchantId: merchant.id, staffId: staff.id, header, body, notify });
    target = `/messages?msg=sent&n=${result.recipients}`;
    after(async () => {
      await drainMessageDeliveries(500);
    });
  } catch (error) {
    if (error instanceof MessageError) {
      const reset = error.resetsAt ? `&reset=${encodeURIComponent(error.resetsAt)}` : '';
      target = `/messages?msg=${error.code}${reset}`;
    } else {
      throw error;
    }
  }
  revalidatePath('/messages');
  redirect(target);
}
