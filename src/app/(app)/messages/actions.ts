'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { requireRole } from '@/lib/auth';
import { clampAwayDays, createCampaign, drainMessageDeliveries, drainPushDeliveries, MessageError, BODY_MAX, HEADER_MAX } from '@/lib/wallet/messages';
import { getAppSettings, saveAppSettings } from '@/lib/repo';

const number = (value: FormDataEntryValue | null) => Number(String(value ?? '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));

export async function sendWalletMessageAction(formData: FormData) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const header = String(formData.get('header') ?? '');
  const body = String(formData.get('body') ?? '');
  const notify = String(formData.get('notify') ?? '') === 'on';
  const awayDays = String(formData.get('audience') ?? 'all') === 'away' ? clampAwayDays(number(formData.get('away_days'))) : null;

  let target = '/messages?msg=sent';
  try {
    const result = await createCampaign({ merchantId: merchant.id, staffId: staff.id, header, body, notify, awayDays });
    target = `/messages?msg=sent&n=${result.recipients}`;
    after(async () => {
      await drainMessageDeliveries(500);
      await drainPushDeliveries(500);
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

/** The automatic «we miss you» message: on or off, after how many days away, and its words. */
export async function saveWinbackAction(formData: FormData) {
  const { merchant } = await requireRole(['owner', 'manager']);
  const settings = await getAppSettings(merchant.id);
  const header = String(formData.get('winback_header') ?? '').trim().slice(0, HEADER_MAX);
  const body = String(formData.get('winback_body') ?? '').trim().slice(0, BODY_MAX);
  await saveAppSettings(merchant.id, {
    ...settings,
    winback: {
      enabled: formData.get('winback_enabled') !== null && Boolean(header && body),
      days: clampAwayDays(number(formData.get('winback_days'))),
      header: header || settings.winback.header,
      body: body || settings.winback.body,
    },
  });
  revalidatePath('/messages');
  redirect('/messages?msg=winback_saved#winback');
}
