import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { getTicket } from '@/lib/repo';
import { Card, CardContent } from '@/components/ui/card';
import { closeTicketAdminAction, escalateTicketAction, replyTicketAdminAction } from '../actions';

export const dynamic = 'force-dynamic';

const OK = new Set(['replied', 'closed', 'escalated', 'resolved']);

export default async function SupportTicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { staff } = await requirePlatformAdmin();
  const full = staff.admin_role === 'full';
  const t = await getTranslations('admin.sup');
  const locale = await getLocale();
  const { id } = await params;
  const { msg } = await searchParams;
  const found = await getTicket(id);
  if (!found) notFound();
  const { ticket, messages } = found;

  return (
    <div className="space-y-5" data-testid="ticket-page">
      <div>
        <Link href="/admin-console/support" className="text-xs text-muted-foreground hover:underline">← {t('deskTitle')}</Link>
        <h1 className="page-title">{ticket.subject}</h1>
        <p className="page-subtitle">
          <Link href={`/admin-console/merchants/${ticket.merchant_id}?tab=support`} className="hover:underline">{ticket.merchant_name}</Link> ·{' '}
          <span data-testid="ticket-status" data-status={ticket.status}>{t(`ticketStatus.${ticket.status}`)}</span>
          {ticket.escalated && ticket.status !== 'closed' ? ` · ${t('escalatedTag')}` : ''}
        </p>
      </div>

      {msg ? (
        <p className={`rounded-lg border p-3 text-sm ${OK.has(msg) ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid="ticket-msg">
          {t.has(`msg.${msg}` as never) ? t(`msg.${msg}` as never) : t('msg.failed')}
        </p>
      ) : null}

      <ul className="space-y-3" data-testid="ticket-thread">
        {messages.map((message) => (
          <li
            key={message.id}
            data-kind={message.author_kind}
            className={`max-w-[85%] rounded-lg border px-3 py-2 text-sm ${message.author_kind === 'platform' ? 'ms-auto border-primary/30 bg-primary/5' : 'bg-card'}`}
          >
            <p className="whitespace-pre-wrap">{message.body}</p>
            <p className="num mt-1 text-[11px] text-muted-foreground" dir="ltr">
              {message.author_kind === 'platform' ? t('fromSupport') : message.author_name ?? ticket.merchant_name} · {formatDateTime(message.created_at, locale)}
            </p>
          </li>
        ))}
      </ul>

      <Card>
        <CardContent className="space-y-3 pt-5">
          <form action={replyTicketAdminAction} className="space-y-2" data-testid="ticket-reply">
            <input type="hidden" name="ticket_id" value={ticket.id} />
            <textarea name="body" required rows={4} maxLength={4000} placeholder={t('replyPlaceholder')} className="w-full rounded-md border bg-background px-2.5 py-2 text-sm" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" name="close" className="h-4 w-4" />
                {t('replyAndClose')}
              </label>
              <button type="submit" className="h-9 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground">{t('sendReply')}</button>
            </div>
          </form>
          <div className="flex flex-wrap gap-2 border-t pt-3">
            {ticket.status !== 'closed' ? (
              <form action={closeTicketAdminAction}>
                <input type="hidden" name="ticket_id" value={ticket.id} />
                <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">{t('closeTicket')}</button>
              </form>
            ) : null}
            {!ticket.escalated ? (
              <form action={escalateTicketAction}>
                <input type="hidden" name="ticket_id" value={ticket.id} />
                <input type="hidden" name="on" value="1" />
                <button type="submit" className="h-9 rounded-md border border-amber-400 px-3 text-sm text-amber-800 hover:bg-amber-50">{t('escalate')}</button>
              </form>
            ) : full ? (
              <form action={escalateTicketAction}>
                <input type="hidden" name="ticket_id" value={ticket.id} />
                <input type="hidden" name="on" value="0" />
                <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">{t('resolve')}</button>
              </form>
            ) : (
              <span className="self-center text-xs font-semibold text-amber-800">{t('waitingAdmins')}</span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
