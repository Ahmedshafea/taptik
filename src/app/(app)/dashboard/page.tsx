import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { getLocale, getTranslations } from 'next-intl/server';
import { alertText } from '@/lib/alert-text';
import { requireRole } from '@/lib/auth';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { countUnreadAlerts, dashboardStats, listAlerts, listBranches, listCashierAttempts, listTransactions, menuUrlFor } from '@/lib/repo';
import { listBranchOptions, loadMetrics, parsePeriod, PERIODS } from '@/lib/insights';
import { orderKpis } from '@/lib/order-metrics';
import { AutoForm } from '@/components/auto-form';
import { VisitsChart } from '@/components/visits-chart';
import { markAlertsReadAction } from './actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; branch?: string }>;
}) {
  const sp = await searchParams;
  const { staff, merchant } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('dashboard');
  const tAlert = (await getTranslations('alertText')) as unknown as Parameters<typeof alertText>[1];
  const tCashier = await getTranslations('cashier');
  const tErrors = await getTranslations('errors');
  const locale = await getLocale();

  const tI = await getTranslations('insights');
  const branches = await listBranchOptions(merchant.id);
  const branchId = branches.some((b) => b.id === sp.branch) ? (sp.branch as string) : '';
  const days = parsePeriod(sp.days);
  const metrics = await loadMetrics(merchant.id, merchant.timezone, days, branchId);
  const openAlerts = await countUnreadAlerts(merchant.id);

  const kpis = await orderKpis(merchant.id, merchant.timezone, branchId || null);
  const allBranches = await listBranches(merchant.id);
  const menuBranch = allBranches.find((branch) => branch.is_active && branch.menu_slug) ?? allBranches[0];
  const publicMenuUrl = menuBranch?.menu_slug ? await menuUrlFor(menuBranch.menu_slug) : '';
  const stats = await dashboardStats(merchant.id);
  const transactions = await listTransactions(merchant.id, 8);
  const alerts = await listAlerts(merchant.id, 8);
  const attempts = await listCashierAttempts(merchant.id, 5);
  const unread = alerts.filter((alert) => !alert.is_read).length;

  const cards = [
    { label: t('branches'), value: formatNumber(stats.branches) },
    { label: t('staff'), value: formatNumber(stats.staff) },
    { label: t('customers'), value: formatNumber(stats.customers) },
    { label: t('cards'), value: formatNumber(stats.cards) },
    { label: t('pointsToday'), value: formatNumber(stats.pointsToday) },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('welcome', { name: staff.full_name ?? staff.email })}</p>
        </div>
        <div className="flex gap-2">
          <Button asChild size="sm">
            <Link href="/orders">{t('quickOrders')}</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/menu">{t('quickMenu')}</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/reports" data-testid="dashboard-reports">{t('quickReports')}</Link>
          </Button>
        </div>
      </div>

      <AutoForm action="/dashboard" className="flex flex-wrap items-end gap-3" data-testid="dashboard-filters">
        <label className="text-xs text-muted-foreground">
          {tI('period')}
          <select name="days" defaultValue={String(days)} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm text-foreground">
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {tI('days', { n: p })}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">
          {tI('branch')}
          <select name="branch" defaultValue={branchId} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm text-foreground">
            <option value="">{tI('allBranches')}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      </AutoForm>


      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="order-kpis">
        {(() => {
          const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
          const trend = (value: number | null) =>
            value === null ? t('noComparison') : `${value >= 0 ? '↑' : '↓'} ${Math.abs(value)}% ${t('vsLastWeek')}`;
          return [
            { id: 'ordersToday', label: t('ordersToday'), value: formatNumber(kpis.todayOrders), hint: trend(pct(kpis.todayOrders, kpis.lastWeekOrders)) },
            {
              id: 'salesToday',
              label: t('salesToday'),
              value: formatMoney(kpis.todayRevenue, merchant.currency, locale),
              hint: trend(pct(kpis.todayRevenue, kpis.lastWeekRevenue)),
            },
            { id: 'avgTicket', label: t('avgTicket'), value: formatMoney(kpis.avgTicket, merchant.currency, locale), hint: t('avgTicketHint') },
            { id: 'openNow', label: t('openNow'), value: formatNumber(kpis.openOrders), hint: t('openNowHint') },
          ];
        })().map((kpi) => (
          <Card key={kpi.id}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{kpi.label}</p>
              <p data-kpi={kpi.id} className="num mt-1 text-2xl font-semibold">
                {kpi.value}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">{kpi.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>


      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-muted-foreground">{t('publicMenuCard')}</p>
            <p dir="ltr" className="mt-1 truncate text-sm font-medium">
              {publicMenuUrl || t('noMenuLink')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {publicMenuUrl ? (
              <>
                <CopyButton value={publicMenuUrl} />
                <a
                  href={publicMenuUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <ExternalLink className="h-4 w-4" />
                  {t('openPublicMenu')}
                </a>
              </>
            ) : (
              <Link href="/branches" className="text-xs font-medium text-primary hover:underline">
                {t('addBranchFirst')}
              </Link>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{t('topItems')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {kpis.topItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('noOrdersToday')}</p>
            ) : (
              kpis.topItems.map((item) => (
                <div key={item.name} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{item.name}</span>
                  <span className="num text-muted-foreground">{item.qty}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{t('ordersByHour')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex h-24 items-end gap-1">
              {kpis.byHour.map((slot) => {
                const max = Math.max(1, ...kpis.byHour.map((x) => x.orders));
                return (
                  <div key={slot.hour} className="flex flex-1 flex-col items-center gap-1" title={`${slot.hour}:00 · ${slot.orders}`}>
                    <div className="w-full rounded-sm bg-primary/70" style={{ height: `${Math.round((slot.orders / max) * 72)}px` }} />
                    {slot.hour % 6 === 0 ? <span className="text-[10px] text-muted-foreground">{slot.hour}</span> : <span className="text-[10px] text-transparent">.</span>}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center justify-between gap-2 pt-2">
        <h2 className="text-base font-semibold">{t('loyaltySection')}</h2>
        <Link href="/programs" className="text-xs font-medium text-primary hover:underline">
          {t('loyaltyLink')}
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="metrics">
        {[
          { id: 'newCustomers', label: tI('newCustomers'), value: formatNumber(metrics.newCustomers) },
          { id: 'returning', label: tI('returning'), value: formatNumber(metrics.returning) },
          { id: 'returnRate', label: tI('returnRate'), value: `${metrics.returnRate}%` },
          { id: 'visitors', label: tI('visitors'), value: formatNumber(metrics.visitors) },
          { id: 'visits', label: tI('visits'), value: formatNumber(metrics.visits) },
          { id: 'stampsIssued', label: tI('stampsIssued'), value: formatNumber(metrics.stampsIssued) },
          { id: 'pointsIssued', label: tI('pointsIssued'), value: formatNumber(metrics.pointsIssued) },
          { id: 'rewards', label: tI('rewards'), value: formatNumber(metrics.rewardsRedeemed) },
          { id: 'amount', label: tI('amount'), value: formatMoney(metrics.amountTotal, merchant.currency, locale) },
        ].map((m) => (
          <Card key={m.id}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{m.label}</p>
              <p data-metric={m.id} className="num mt-1 text-2xl font-semibold">
                {m.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{tI('chartTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {metrics.visits === 0 ? (
            <p className="text-sm text-muted-foreground">{tI('chartEmpty')}</p>
          ) : (
            <>
              <div className="sm:hidden">
                <VisitsChart series={metrics.series} locale={locale} compact />
              </div>
              <div className="hidden sm:block">
                <VisitsChart series={metrics.series} locale={locale} />
              </div>
            </>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{tI('definitions')}</p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {cards.map((card) => (
          <Card key={card.label}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{card.label}</p>
              <p className="num mt-1 text-2xl font-semibold">{card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">
            {t('alerts')}
            <span data-metric="openAlerts" className="num ms-2 text-xs text-muted-foreground">({openAlerts})</span>
          </CardTitle>
          {unread > 0 ? (
            <form action={markAlertsReadAction}>
              <Button type="submit" variant="ghost" size="sm">
                {t('markRead')}
              </Button>
            </form>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2">
          {alerts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('noAlerts')}</p>
          ) : (
            alerts.map((alert) => (
              <div key={alert.id} className="flex items-start gap-2 border-b pb-2 last:border-0 last:pb-0">
                <Badge
                  variant={
                    alert.severity === 'critical' ? 'destructive' : alert.severity === 'warning' ? 'warning' : 'secondary'
                  }
                >
                  {t(`alertTypes.${alert.type}` as never)}
                </Badge>
                <div className="min-w-0 flex-1">
                  <p className={alert.is_read ? 'text-sm text-muted-foreground' : 'text-sm font-medium'}>{alertText(alert, tAlert).title}</p>
                  {alertText(alert, tAlert).body ? <p className="text-xs text-muted-foreground">{alertText(alert, tAlert).body}</p> : null}
                </div>
                <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                  {formatDateTime(alert.created_at, locale, merchant.timezone)}
                </span>
              </div>
            ))
          )}

          {attempts.length > 0 ? (
            <div className="border-t pt-2">
              <p className="mb-1 text-xs font-medium text-muted-foreground">{t('rejectedToday')}</p>
              {attempts.map((attempt) => (
                <div key={attempt.id} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate">
                    {attempt.staff_name ?? '—'} ·{' '}
                    {tErrors(attempt.reason.replace(/^errors\./, '') as never)}
                  </span>
                  <span className="num whitespace-nowrap">{formatDateTime(attempt.created_at, locale, merchant.timezone)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('recent')}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {transactions.length === 0 ? (
            <p className="px-5 pb-2 text-sm text-muted-foreground">{t('noTransactions')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tCashier('customerName')}</TableHead>
                  <TableHead>{tCashier('card')}</TableHead>
                  <TableHead>{tCashier('amount')}</TableHead>
                  <TableHead>{t('change')}</TableHead>
                  <TableHead>{t('balanceAfter')}</TableHead>
                  <TableHead>{tCashier('done')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => {
                  // a stamps card moves stamps, a points card moves points: show the change and the
                  // balance after it in the unit that card actually uses
                  const isStamps = tx.program_type === 'stamps';
                  const change = isStamps ? tx.stamps : tx.points;
                  const after = isStamps ? tx.stamps_after : tx.points_after;
                  const unit = isStamps ? t('stampsUnit') : t('pointsUnit');
                  return (
                    <TableRow key={tx.id}>
                      <TableCell className="font-medium">{tx.customer_name ?? '—'}</TableCell>
                      <TableCell dir="ltr" className="num text-xs text-muted-foreground">
                        {tx.card_number ?? '—'}
                      </TableCell>
                      <TableCell className="num">{formatMoney(tx.amount, merchant.currency)}</TableCell>
                      <TableCell>
                        <Badge variant={change >= 0 ? 'success' : 'destructive'} className="whitespace-nowrap">
                          <span dir="ltr" className="num">
                            {change > 0 ? `+${change}` : change}
                          </span>
                          <span className="text-[11px]"> {unit}</span>
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {after === null || after === undefined ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <span dir="ltr" className="num whitespace-nowrap text-sm">
                            {after}
                            <span className="text-xs text-muted-foreground"> {unit}</span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(tx.created_at, locale, merchant.timezone)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
