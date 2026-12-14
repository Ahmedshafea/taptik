'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { limitPublic } from '@/lib/guard';
import { mailPlatformAboutTicket } from '@/lib/support-mail';
import { closeTicket, createTicket, getTicket, RepoError, replyTicket } from '@/lib/repo';

const str = (formData: FormData, name: string) => String(formData.get(name) ?? '').trim();

/** The shop asks the platform for help; support hears about it by email. */
export async function openTicketAction(formData: FormData): Promise<void> {
  const { user, staff } = await requireRole(['owner', 'manager']);
  const allowed = await limitPublic('ticket', { windowMs: 60 * 60_000, max: 10, dayMax: 30 }, staff.merchant_id);
  if (!allowed.ok) redirect('/support?msg=too_many');
  let id: string;
  try {
    id = await createTicket({
      merchantId: staff.merchant_id,
      userId: user.id,
      name: staff.full_name ?? user.full_name ?? user.email,
      subject: str(formData, 'subject'),
      body: str(formData, 'body'),
    });
  } catch (error) {
    if (error instanceof RepoError) redirect(`/support?msg=${error.code}`);
    throw error;
  }
  await mailPlatformAboutTicket(id, 'new');
  revalidatePath('/support');
  redirect(`/support/${id}?msg=opened`);
}

export async function replyTicketShopAction(formData: FormData): Promise<void> {
  const { user, staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'ticket_id');
  const allowed = await limitPublic('ticket', { windowMs: 60 * 60_000, max: 30, dayMax: 100 }, staff.merchant_id);
  if (!allowed.ok) redirect(`/support/${id}?msg=too_many`);
  try {
    await replyTicket({
      ticketId: id,
      merchantId: staff.merchant_id,
      kind: 'shop',
      userId: user.id,
      name: staff.full_name ?? user.full_name ?? user.email,
      body: str(formData, 'body'),
    });
  } catch (error) {
    if (error instanceof RepoError) redirect(`/support/${id}?msg=${error.code}`);
    throw error;
  }
  await mailPlatformAboutTicket(id, 'reply');
  revalidatePath(`/support/${id}`);
  redirect(`/support/${id}?msg=sent&at=${Date.now()}`);
}

/** The shop says the problem is solved. */
export async function closeTicketShopAction(formData: FormData): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'ticket_id');
  if (await getTicket(id, staff.merchant_id)) await closeTicket(staff.merchant_id, id);
  revalidatePath('/support');
  redirect(`/support/${id}?msg=closed`);
}
