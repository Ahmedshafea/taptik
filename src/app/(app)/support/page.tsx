import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { listShopTickets } from '@/lib/repo';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { openTicketAction } from './actions';

export const dynamic = 'force-dynamic';

/** Help from the platform: the shop writes what's wrong, the support team answers here and by email. */
export default async function SupportPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { staff } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('support');
  const locale = await getLocale();
  const { msg } = await searchParams;
  const tickets = await listShopTickets(staff.merchant_id);

  return (
    <div className="space-y-5" data-testid="shop-support">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      {msg ? (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{t.has(`msg.${msg}` as never) ? t(`msg.${msg}` as never) : t('msg.failed')}</p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('newTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={openTicketAction} className="space-y-3 text-sm" data-testid="ticket-new">
            <label className="field flex flex-col gap-1">
              <span className="text-xs font-medium">{t('subject')}</span>
              <input name="subject" required maxLength={140} placeholder={t('subjectPlaceholder')} className="h-10 rounded-md border bg-background px-3" />
            </label>
            <label className="field flex flex-col gap-1">
              <span className="text-xs font-medium">{t('body')}</span>
              <textarea name="body" required rows={5} maxLength={4000} placeholder={t('bodyPlaceholder')} className="rounded-md border bg-background px-3 py-2" />
            </label>
            <p className="hint-text">{t('privacy')}</p>
            <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">{t('send')}</button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('listTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {tickets.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul className="divide-y" data-testid="ticket-list">
              {tickets.map((ticket) => (
                <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span>
                    <Link href={`/support/${ticket.id}`} className="font-medium hover:underline">{ticket.subject}</Link>
                    <span className={`block text-xs ${ticket.status === 'answered' ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>{t(`status.${ticket.status}`)}</span>
                  </span>
                  <span className="num text-xs text-muted-foreground" dir="ltr">{formatDateTime(ticket.updated_at, locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
