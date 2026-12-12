import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { ReverseButton } from '@/components/reverse-button';
import { getCustomerProfile } from '@/lib/repo';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

/**
 * One customer, by phone number: what they ordered from the menu, what they
 * spent, and, when they are a loyalty member, their cards and every stamp,
 * point and reward with who gave it and where.
 */
export default async function CustomerProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { key } = await params;
  const { msg } = await searchParams;
  const { merchant } = await requireRole(['owner', 'manager']);
  const profile = await getCustomerProfile(merchant.id, key);
  if (!profile) notFound();

  const t = await getTranslations('customerProfile');
  const tOrders = await getTranslations('orders');
  const tLog = await getTranslations('log');
  const locale = await getLocale();
  const money = (value: number) => formatMoney(value, merchant.currency, locale);
  const loyaltyOn = !(await featureBlockReason(merchant.id, 'loyalty'));

  const modeLabel = (mode: string, table: string | null) =>
    mode === 'pickup' ? tOrders('pickup') : mode === 'delivery' ? tOrders('delivery') : tOrders('table', { n: table ?? '' });
  const typeLabel = (type: string) => (['earn', 'redeem', 'adjust', 'refund', 'expire'].includes(type) ? tLog(`types.${type}` as never) : type);
  const stat = (label: string, value: string, testId?: string) => (
    <div className="rounded-xl border border-border bg-card p-3" data-testid={testId}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="num mt-1 text-lg font-bold">{value}</p>
    </div>
  );

  const notice =
    msg === 'reversed' ? ['border-emerald-200 bg-emerald-50 text-emerald-900', tLog('reversed')]
    : msg === 'reversed_short' ? ['border-amber-300 bg-amber-50 text-amber-900', tLog('reversedShort')]
    : msg === 'reverse_failed' ? ['border-red-200 bg-red-50 text-red-900', tLog('reverseFailed')]
    : null;

  return (
    <div className="space-y-5">
      {notice ? <p data-testid="reverse-msg" className={`rounded-lg border p-3 text-sm ${notice[0]}`}>{notice[1]}</p> : null}
      <div>
        <Link href="/customers" className="text-xs text-muted-foreground hover:underline">
          {t('back')}
        </Link>
        <h1 className="page-title mt-1 flex flex-wrap items-center gap-2">
          {profile.name || t('noName')}
          {profile.member ? <Badge variant="secondary">{t('member')}</Badge> : null}
        </h1>
        <p className="page-subtitle">
          <span className="num" dir="ltr">{profile.phone}</span>
          {profile.member?.email ? <span className="ms-3" dir="ltr">{profile.member.email}</span> : null}
        </p>
        {profile.member ? (
          <p className="text-xs text-muted-foreground">
            {t('memberSince', { date: formatDate(profile.member.created_at, locale, merchant.timezone) })}
            {profile.member.marketing_opt_in ? ` · ${t('optedIn')}` : ''}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="customer-stats">
        {stat(t('statOrders'), formatNumber(profile.stats.served), 'stat-orders')}
        {stat(t('statSpent'), money(profile.stats.spent), 'stat-spent')}
        {stat(t('statAverage'), profile.stats.served ? money(profile.stats.average) : '—')}
        {stat(t('statLast'), profile.stats.last_order ? formatDate(profile.stats.last_order, locale, merchant.timezone) : '—')}
      </div>
      <p className="text-xs text-muted-foreground">
        {t('statsNote', { open: profile.stats.orders - profile.stats.served - profile.stats.cancelled, cancelled: profile.stats.cancelled, visits: profile.stats.cashier_visits })}
      </p>

      {loyaltyOn ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('cardsTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {profile.cards.length === 0 ? (
              <p className="text-muted-foreground">{profile.member ? t('noCards') : t('notMember')}</p>
            ) : (
              profile.cards.map((card) => (
                <div key={card.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3" data-testid="customer-card">
                  <div>
                    <p className="font-semibold">{card.program_name}</p>
                    <p className="num text-xs text-muted-foreground" dir="ltr">#{card.card_number}</p>
                  </div>
                  <p className="num font-bold">
                    {card.program_type === 'stamps'
                      ? t('stampsOf', { n: card.stamps, of: card.stamps_required ?? 0 })
                      : t('pointsN', { n: formatNumber(card.points) })}
                    {card.status !== 'active' ? <Badge variant="outline" className="ms-2">{card.status}</Badge> : null}
                  </p>
                  <Link href={`/card/${card.card_code}`} target="_blank" className="text-xs text-primary hover:underline">
                    {t('openCard')}
                  </Link>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('ordersTitle', { n: profile.stats.orders })}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {profile.orders.length === 0 ? (
            <p className="px-6 pb-4 text-sm text-muted-foreground">{t('noOrders')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('order')}</TableHead>
                  <TableHead>{t('when')}</TableHead>
                  <TableHead>{t('how')}</TableHead>
                  <TableHead>{t('items')}</TableHead>
                  <TableHead>{t('total')}</TableHead>
                  <TableHead>{t('status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {profile.orders.map((order) => (
                  <TableRow key={order.id} data-testid="customer-order">
                    <TableCell className="num font-medium">
                      <Link href={`/receipt/${order.id}`} target="_blank" className="hover:underline">
                        #{order.order_number}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{formatDateTime(order.created_at, locale, merchant.timezone)}</TableCell>
                    <TableCell className="text-xs">
                      {modeLabel(order.mode, order.table_label)}
                      {order.branch_name ? <span className="text-muted-foreground"> · {order.branch_name}</span> : null}
                    </TableCell>
                    <TableCell className="num">{formatNumber(order.items)}</TableCell>
                    <TableCell className="num">{money(order.total)}</TableCell>
                    <TableCell>
                      <Badge variant={order.status === 'cancelled' ? 'outline' : 'secondary'}>{tOrders(`status.${order.status}` as never)}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {loyaltyOn && profile.member ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('activityTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {profile.activity.length === 0 ? (
              <p className="px-6 pb-4 text-sm text-muted-foreground">{t('noActivity')}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('when')}</TableHead>
                    <TableHead>{t('what')}</TableHead>
                    <TableHead>{t('change')}</TableHead>
                    <TableHead>{t('balanceAfter')}</TableHead>
                    <TableHead>{t('who')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {profile.activity.map((row) => {
                    const stamps = row.program_type === 'stamps';
                    const change = stamps ? row.stamps : row.points;
                    return (
                      <TableRow key={row.id} data-testid="customer-activity">
                        <TableCell className="text-xs text-muted-foreground">{formatDateTime(row.created_at, locale, merchant.timezone)}</TableCell>
                        <TableCell className="text-xs">
                          <span className="font-semibold">{typeLabel(row.type)}</span>
                          {row.note ? <span className="text-muted-foreground"> · {row.note}</span> : null}
                          {row.invoice_number ? <span className="num text-muted-foreground" dir="ltr"> · #{row.invoice_number}</span> : null}
                          {row.amount ? <span className="num text-muted-foreground"> · {money(row.amount)}</span> : null}
                        </TableCell>
                        <TableCell className={`num font-semibold ${change < 0 ? 'text-destructive' : 'text-emerald-700'}`} dir="ltr">
                          {change > 0 ? `+${change}` : change}
                        </TableCell>
                        <TableCell className="num text-xs">{stamps ? row.stamps_after ?? '—' : row.points_after ?? '—'}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {row.staff_name ?? '—'}
                          {row.branch_name ? ` · ${row.branch_name}` : ''}
                          {row.reversible ? <div className="mt-1"><ReverseButton id={row.id} back={`/customers/${encodeURIComponent(key)}`} /></div> : null}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
