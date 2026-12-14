'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requirePlatformAdmin } from '@/lib/auth';
import { logAdmin } from '@/lib/admin-audit';
import { mailEscalation, mailShopAboutReply } from '@/lib/support-mail';
import { closeTicket, getTicket, RepoError, replyTicket, setTicketEscalated } from '@/lib/repo';

const str = (formData: FormData, name: string) => String(formData.get(name) ?? '').trim();

function back(id: string, msg: string): never {
  revalidatePath('/admin-console/support');
  revalidatePath(`/admin-console/support/${id}`);
  redirect(`/admin-console/support/${encodeURIComponent(id)}?msg=${msg}&at=${Date.now()}`);
}

async function ticketContext(formData: FormData, level: 'any' | 'full' = 'any') {
  const { user, staff } = await requirePlatformAdmin(level);
  const id = str(formData, 'ticket_id');
  const found = id ? await getTicket(id) : null;
  if (!found) redirect('/admin-console/support');
  return { admin: { id: user.id, email: user.email }, name: staff.full_name, id, ticket: found.ticket };
}

/** Support answers the shop; the shop hears about it by email. A reply can also close the ticket. */
export async function replyTicketAdminAction(formData: FormData): Promise<void> {
  const { admin, id, ticket } = await ticketContext(formData);
  try {
    await replyTicket({ ticketId: id, merchantId: ticket.merchant_id, kind: 'platform', userId: admin.id, name: null, body: str(formData, 'body') });
  } catch (error) {
    if (error instanceof RepoError) back(id, error.code);
    throw error;
  }
  if (formData.get('close') !== null) await closeTicket(ticket.merchant_id, id);
  await logAdmin({ admin, merchantId: ticket.merchant_id, action: 'ticket_reply', detail: ticket.subject });
  await mailShopAboutReply(id);
  back(id, 'replied');
}

export async function closeTicketAdminAction(formData: FormData): Promise<void> {
  const { admin, id, ticket } = await ticketContext(formData);
  await closeTicket(ticket.merchant_id, id);
  await logAdmin({ admin, merchantId: ticket.merchant_id, action: 'ticket_closed', detail: ticket.subject });
  back(id, 'closed');
}

/** Support hands a ticket to the full admins; only a full admin takes it back off their queue. */
export async function escalateTicketAction(formData: FormData): Promise<void> {
  const on = str(formData, 'on') === '1';
  const { admin, id, ticket } = await ticketContext(formData, on ? 'any' : 'full');
  await setTicketEscalated(id, on);
  await logAdmin({ admin, merchantId: ticket.merchant_id, action: on ? 'escalated' : 'escalation_resolved', detail: ticket.subject });
  if (on) await mailEscalation({ merchantId: ticket.merchant_id, what: ticket.subject, by: admin.email, path: `/admin-console/support/${id}` });
  back(id, on ? 'escalated' : 'resolved');
}
