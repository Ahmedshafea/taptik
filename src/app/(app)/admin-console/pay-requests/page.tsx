import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDateTime, formatMoney } from '@/lib/format';
import { listPaymentRequests } from '@/lib/billing/requests';
import { Card, CardContent } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

/** Shops asking to pay by hand: who needs payment details, who paid and waits for a check. */
export default async function PayRequestsPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requirePlatformAdmin();
  const t = await getTranslations('admin.payReq');
  const locale = await getLocale();
  const filter = (await searchParams).f === 'all' ? 'all' : 'open';
  const requests = await listPaymentRequests(filter);

  return (
    <div className="space-y-5" data-testid="pay-requests">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>
      <nav className="flex gap-1.5">
        {(['open', 'all'] as const).map((key) => (
          <Link
            key={key}
            href={`/admin-console/pay-requests?f=${key}`}
            className={`rounded-full border px-3.5 py-1.5 text-sm ${filter === key ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'bg-card hover:bg-muted'}`}
          >
            {t(`filter.${key}`)}
          </Link>
        ))}
      </nav>
      <Card>
        <CardContent className="pt-5">
          {requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul className="divide-y" data-testid="pay-request-list">
              {requests.map((request) => (
                <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm" data-request={request.reference}>
                  <span>
                    <Link href={`/admin-console/pay-requests/${request.id}`} className="font-medium hover:underline">
                      <span dir="ltr" className="num">{request.reference}</span> · {request.merchant_name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {t(`method.${request.method}`)} · {t('monthsN', { n: request.months })} ·{' '}
                      <span dir="ltr" className="num">{formatMoney(request.amount, request.currency, locale)}</span>
                    </span>
                  </span>
                  <span className="text-end text-xs">
                    <span className={`block font-semibold ${request.status === 'submitted' || request.status === 'requested' ? 'text-amber-700' : 'text-muted-foreground'}`}>{t(`status.${request.status}`)}</span>
                    <span className="num text-muted-foreground" dir="ltr">{formatDateTime(request.updated_at, locale)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
