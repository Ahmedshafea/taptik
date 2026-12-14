import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { getTicket } from '@/lib/repo';
import { Card, CardContent } from '@/components/ui/card';
import { closeTicketShopAction, replyTicketShopAction } from '../actions';

export const dynamic = 'force-dynamic';

const OK = new Set(['opened', 'sent', 'closed']);

export default async function ShopTicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { staff } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('support');
  const locale = await getLocale();
  const { id } = await params;
  const { msg } = await searchParams;
  const found = await getTicket(id, staff.merchant_id);
  if (!found) notFound();
  const { ticket, messages } = found;

  return (
    <div className="space-y-5" data-testid="shop-ticket">
      <div>
        <Link href="/support" className="text-xs text-muted-foreground hover:underline">← {t('title')}</Link>
        <h1 className="page-title">{ticket.subject}</h1>
        <p className="page-subtitle" data-testid="ticket-status" data-status={ticket.status}>{t(`status.${ticket.status}`)}</p>
      </div>

      {msg ? (
        <p className={`rounded-lg border p-3 text-sm ${OK.has(msg) ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {t.has(`msg.${msg}` as never) ? t(`msg.${msg}` as never) : t('msg.failed')}
        </p>
      ) : null}

      <ul className="space-y-3" data-testid="ticket-thread">
        {messages.map((message) => (
          <li
            key={message.id}
            data-kind={message.author_kind}
            className={`max-w-[85%] rounded-lg border px-3 py-2 text-sm ${message.author_kind === 'platform' ? 'border-primary/30 bg-primary/5' : 'ms-auto bg-card'}`}
          >
            <p className="whitespace-pre-wrap">{message.body}</p>
            <p className="num mt-1 text-[11px] text-muted-foreground" dir="ltr">
              {message.author_kind === 'platform' ? t('supportTeam') : message.author_name ?? '—'} · {formatDateTime(message.created_at, locale)}
            </p>
          </li>
        ))}
      </ul>

      <Card>
        <CardContent className="space-y-3 pt-5">
          <form action={replyTicketShopAction} className="space-y-2" data-testid="shop-reply">
            <input type="hidden" name="ticket_id" value={ticket.id} />
            <textarea name="body" required rows={4} maxLength={4000} placeholder={ticket.status === 'closed' ? t('reopenPlaceholder') : t('replyPlaceholder')} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
            <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">{t('sendReply')}</button>
          </form>
          {ticket.status !== 'closed' ? (
            <form action={closeTicketShopAction} className="border-t pt-3">
              <input type="hidden" name="ticket_id" value={ticket.id} />
              <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">{t('solved')}</button>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
