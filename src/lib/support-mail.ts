import { one } from './db';
import { deliverMail } from './email';
import { getAppBaseUrl } from './repo';
import { platformRecipients } from './signup-notice';

/**
 * The emails around support tickets and escalations. Best effort: a mail that
 * fails never stops the reply or the note it is about.
 */
async function base(): Promise<string> {
  return (await getAppBaseUrl()).replace(/\/$/, '');
}

async function sendAll(to: string[], subject: string, text: string): Promise<void> {
  for (const address of to) {
    await deliverMail({ to: address, subject, text }).catch((error) => console.warn('[support-mail]', (error as Error).message));
  }
}

/** A shop opened a ticket or wrote in one: the platform's support hears about it. */
export async function mailPlatformAboutTicket(ticketId: string, kind: 'new' | 'reply'): Promise<void> {
  try {
    const row = await one<{ subject: string; name: string }>(
      'select t.subject, m.name from support_tickets t join merchants m on m.id = t.merchant_id where t.id = ?',
      [ticketId]
    );
    if (!row) return;
    const subject = kind === 'new' ? `تذكرة دعم جديدة من ${row.name}: ${row.subject}` : `رد جديد من ${row.name}: ${row.subject}`;
    const text = `${subject}\n\nافتحها من لوحة إدارة المنصة:\n${await base()}/admin-console/support/${ticketId}`;
    await sendAll(await platformRecipients(), subject, text);
  } catch (error) {
    console.warn('[support-mail] platform', (error as Error).message);
  }
}

/** The platform answered: the person who opened the ticket hears about it. */
export async function mailShopAboutReply(ticketId: string): Promise<void> {
  try {
    const row = await one<{ subject: string; email: string | null }>(
      `select t.subject, coalesce(u.email, (select s.email from staff s where s.merchant_id = t.merchant_id and s.role = 'owner' order by s.created_at limit 1)) as email
         from support_tickets t left join users u on u.id = t.opened_by_user
        where t.id = ?`,
      [ticketId]
    );
    if (!row?.email) return;
    const subject = `رد الدعم على: ${row.subject}`;
    const text = `فريق الدعم رد على تذكرتك «${row.subject}».\n\nاقرأ الرد من هنا:\n${await base()}/support/${ticketId}`;
    await sendAll([row.email], subject, text);
  } catch (error) {
    console.warn('[support-mail] shop', (error as Error).message);
  }
}

/** Support handed something to the full admins. */
export async function mailEscalation(input: { merchantId: string; what: string; by: string; path: string }): Promise<void> {
  try {
    const shop = await one<{ name: string }>('select name from merchants where id = ?', [input.merchantId]);
    const subject = `محتاج إدارة: ${shop?.name ?? ''}`;
    const text = `${input.by} حوّل للإدارة موضوع عن ${shop?.name ?? 'مطعم'}:\n\n${input.what.slice(0, 1500)}\n\n${await base()}${input.path}`;
    await sendAll(await platformRecipients(true), subject, text);
  } catch (error) {
    console.warn('[support-mail] escalation', (error as Error).message);
  }
}
