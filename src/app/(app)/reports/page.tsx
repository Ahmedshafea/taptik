import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatMoney, formatNumber } from '@/lib/format';
import { listBranchOptions } from '@/lib/insights';
import { parseReportPeriod, REPORT_PERIODS, shopReport } from '@/lib/reports';
import { AutoForm } from '@/components/auto-form';
import { VisitsChart } from '@/components/visits-chart';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

/** What sold, when, how, where and to whom, over a chosen period. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ period?: string; branch?: string }> }) {
  const sp = await searchParams;
  const { merchant } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('reports');
  const tModes = await getTranslations('orders');
  const locale = await getLocale();
  const branches = await listBranchOptions(merchant.id);
  const branchId = branches.some((b) => b.id === sp.branch) ? (sp.branch as string) : '';
  const period = parseReportPeriod(sp.period);
  const timeZone = merchant.timezone || 'Africa/Cairo';
  const r = await shopReport(merchant.id, timeZone, period, branchId || null);

  const money = (value: number) => formatMoney(value, merchant.currency, locale);
  const dateFmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayName = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { weekday: 'long', timeZone: 'UTC' });
  const monthFmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const at = (day: string) => new Date(`${day}T12:00:00Z`);
  const change = (now: number, before: number) => {
    if (before === 0) return now > 0 ? { text: t('vsNew'), tone: 'text-emerald-700' } : null;
    const pct = Math.round(((now - before) / before) * 100);
    return { text: t('vsBefore', { pct: `${pct >= 0 ? '+' : '−'}${Math.abs(pct)}%` }), tone: pct >= 0 ? 'text-emerald-700' : 'text-red-700' };
  };
  const salesChange = change(r.totals.sales, r.totals.prevSales);
  const ordersChange = change(r.totals.orders, r.totals.prevOrders);
  const empty = r.totals.orders === 0;

  // the heat map shows the hours the shop works in (the busy hours ± one)
  const hoursUsed = r.heat.flatMap((row) => row.map((value, hour) => (value > 0 ? hour : -1))).filter((hour) => hour >= 0);
  const firstHour = hoursUsed.length ? Math.max(0, Math.min(...hoursUsed) - 1) : 8;
  const lastHour = hoursUsed.length ? Math.min(23, Math.max(...hoursUsed) + 1) : 23;
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);
  const heatMax = Math.max(1, ...r.heat.flat());
  // Saturday first, as the week reads here
  const weekOrder = [6, 0, 1, 2, 3, 4, 5];
  const weekdayLabel = (dow: number) => dayName.format(new Date(Date.UTC(2026, 0, 4 + dow, 12)));
  const busiest = weekOrder
    .map((dow) => ({ dow, orders: r.heat[dow]!.reduce((sum, value) => sum + value, 0) }))
    .sort((a, b) => b.orders - a.orders)[0];
  const hourLabel = (hour: number) => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'ar-EG-u-nu-latn', { hour: 'numeric', hour12: true, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 1, hour)));

  const modeLabel = (mode: string) => (mode === 'dine_in' ? t('mode.dine_in') : mode === 'pickup' ? t('mode.pickup') : mode === 'delivery' ? t('mode.delivery') : tModes('title'));
  const modeTotal = Math.max(1, r.modes.reduce((sum, row) => sum + row.orders, 0));
  const zoneMax = Math.max(1, ...r.zones.map((row) => row.orders));
  const qtyMax = Math.max(1, ...r.topByQty.map((row) => row.qty));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">
            {t('range', { from: dateFmt.format(at(r.range.from)), to: dateFmt.format(at(r.range.to)) })}
          </p>
        </div>
        <AutoForm action="/reports" className="flex flex-wrap items-end gap-2" data-testid="report-filters">
          <label className="text-xs text-muted-foreground">
            {t('period')}
            <select name="period" defaultValue={period} className="input mt-1 block h-9">
              {REPORT_PERIODS.map((key) => (
                <option key={key} value={key}>{t(`periods.${key}`)}</option>
              ))}
            </select>
          </label>
          {branches.length > 1 ? (
            <label className="text-xs text-muted-foreground">
              {t('branch')}
              <select name="branch" defaultValue={branchId} className="input mt-1 block h-9">
                <option value="">{t('allBranches')}</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </select>
            </label>
          ) : null}
        </AutoForm>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="report-totals">
        {[
          { id: 'sales', label: t('sales'), value: money(r.totals.sales), hint: salesChange },
          { id: 'orders', label: t('orders'), value: formatNumber(r.totals.orders), hint: ordersChange },
          { id: 'avg', label: t('avgTicket'), value: money(r.totals.avg), hint: null },
          { id: 'perDay', label: t('perDay'), value: money(r.totals.sales / r.range.days), hint: null },
        ].map((kpi) => (
          <Card key={kpi.id} data-testid={`report-${kpi.id}`}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{kpi.label}</p>
              <p className="num mt-1 text-xl font-bold">{kpi.value}</p>
              {kpi.hint ? <p className={`num mt-0.5 text-[11px] ${kpi.hint.tone}`}>{kpi.hint.text}</p> : null}
            </CardContent>
          </Card>
        ))}
      </div>

      {empty ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground" data-testid="report-empty">
            {t('empty')}{' '}
            <Link href="/orders" className="font-medium text-primary hover:underline">{t('emptyCta')}</Link>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t('salesByDay')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="hidden sm:block">
            <VisitsChart series={r.byDay.map((row) => ({ day: row.day, visits: Math.round(row.sales) }))} locale={locale} />
          </div>
          <div className="sm:hidden">
            <VisitsChart series={r.byDay.map((row) => ({ day: row.day, visits: Math.round(row.sales) }))} locale={locale} compact />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-3" data-testid="report-best">
        {[
          { id: 'bestDay', label: t('bestDay'), main: r.bestDay ? `${dayName.format(at(r.bestDay.day))} ${dateFmt.format(at(r.bestDay.day))}` : null, sales: r.bestDay?.sales, orders: r.bestDay?.orders, note: t('inPeriod') },
          { id: 'bestWeek', label: t('bestWeek'), main: r.bestWeek ? t('weekOf', { date: dateFmt.format(at(r.bestWeek.week)) }) : null, sales: r.bestWeek?.sales, orders: r.bestWeek?.orders, note: t('inYear') },
          { id: 'bestMonth', label: t('bestMonth'), main: r.bestMonth ? monthFmt.format(at(`${r.bestMonth.month}-15`)) : null, sales: r.bestMonth?.sales, orders: r.bestMonth?.orders, note: t('inYear') },
        ].map((best) => (
          <Card key={best.id} data-testid={`report-${best.id}`}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {best.label} <span className="opacity-70">· {best.note}</span>
              </p>
              {best.main ? (
                <>
                  <p className="mt-1 font-bold">{best.main}</p>
                  <p className="num text-xs text-muted-foreground">
                    {money(best.sales ?? 0)} · {t('ordersCount', { n: best.orders ?? 0 })}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">—</p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card data-testid="report-heat">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t('whenBusy')}</CardTitle>
          {busiest && busiest.orders > 0 ? <p className="text-xs text-muted-foreground">{t('busiestDay', { day: weekdayLabel(busiest.dow) })}</p> : null}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[36rem] border-separate border-spacing-0.5 text-[11px]">
            <thead>
              <tr>
                <th />
                {hours.map((hour) => (
                  <th key={hour} className="num px-0.5 font-normal text-muted-foreground">{hour % 2 === firstHour % 2 ? hourLabel(hour) : ''}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weekOrder.map((dow) => (
                <tr key={dow}>
                  <th className="whitespace-nowrap pe-2 text-start font-medium">{weekdayLabel(dow)}</th>
                  {hours.map((hour) => {
                    const value = r.heat[dow]![hour]!;
                    const level = value / heatMax;
                    return (
                      <td
                        key={hour}
                        title={`${weekdayLabel(dow)} ${hourLabel(hour)}: ${value}`}
                        className="num h-7 min-w-[1.6rem] rounded text-center"
                        style={{
                          backgroundColor: value ? `hsl(var(--primary) / ${(0.12 + level * 0.88).toFixed(2)})` : 'hsl(var(--muted))',
                          color: level > 0.55 ? 'hsl(var(--primary-foreground))' : undefined,
                        }}
                      >
                        {value || ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card data-testid="report-modes">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('howOrdered')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {r.modes.length === 0 ? <p className="text-sm text-muted-foreground">—</p> : null}
            {r.modes.map((row) => {
              const share = Math.round((row.orders / modeTotal) * 100);
              return (
                <div key={row.mode}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{modeLabel(row.mode)}</span>
                    <span className="num text-xs text-muted-foreground">
                      {t('ordersCount', { n: row.orders })} · {money(row.sales)} · <b className="text-foreground">{share}%</b>
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-muted">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${share}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card data-testid="report-customers">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('customers')}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 text-center">
            {[
              { label: t('newGuests'), value: r.customers.newGuests },
              { label: t('returning'), value: r.customers.returning },
              { label: t('newCards'), value: r.customers.newCards },
            ].map((cell) => (
              <div key={cell.label} className="rounded-lg bg-muted/50 p-3">
                <p className="num text-xl font-bold">{formatNumber(cell.value)}</p>
                <p className="text-[11px] text-muted-foreground">{cell.label}</p>
              </div>
            ))}
            <p className="col-span-3 text-start text-[11px] text-muted-foreground">{t('customersHint')}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card data-testid="report-items">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('topItems')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {r.topByQty.length === 0 ? <p className="text-sm text-muted-foreground">—</p> : null}
            {r.topByQty.map((row, index) => (
              <div key={row.name} className="flex items-center gap-2 text-sm">
                <span className="num w-5 shrink-0 text-xs text-muted-foreground">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2">
                    <span className="truncate font-medium">{row.name}</span>
                    <span className="num shrink-0 text-xs text-muted-foreground">
                      {formatNumber(row.qty)} · {money(row.sales)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted">
                    <div className="h-1.5 rounded-full bg-primary/70" style={{ width: `${Math.round((row.qty / qtyMax) * 100)}%` }} />
                  </div>
                </div>
              </div>
            ))}
            {r.topBySales[0] && r.topBySales[0].name !== r.topByQty[0]?.name ? (
              <p className="pt-1 text-xs text-muted-foreground">{t('mostMoney', { name: r.topBySales[0].name, sales: money(r.topBySales[0].sales) })}</p>
            ) : null}
          </CardContent>
        </Card>

        <Card data-testid="report-slow">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('slowItems')}</CardTitle>
            <p className="text-xs text-muted-foreground">{t('slowHint')}</p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {r.slowest.map((row) => (
                <li key={row.name} className="flex justify-between py-1.5">
                  <span>{row.name}</span>
                  <span className={`num text-xs ${row.qty === 0 ? 'font-semibold text-red-700' : 'text-muted-foreground'}`}>
                    {row.qty === 0 ? t('notSold') : formatNumber(row.qty)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card data-testid="report-offers">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('offers')}</CardTitle>
          </CardHeader>
          <CardContent>
            {r.offers.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('noOffers')}{' '}
                <Link href="/menu/offers" className="text-primary hover:underline">{t('noOffersCta')}</Link>
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {r.offers.slice(0, 8).map((row) => (
                  <li key={`${row.kind}-${row.name}`} className="flex items-baseline justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate">
                      {row.name} <span className="text-[11px] text-muted-foreground">· {t(row.kind === 'order' ? 'offerOnOrder' : 'offerOnItem')}</span>
                    </span>
                    <span className="num shrink-0 text-xs text-muted-foreground">
                      {t('usedTimes', { n: row.uses })} · {t('discountTotal', { amount: money(row.discount) })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {r.offers.length > 8 ? <p className="pt-1 text-xs text-muted-foreground">{t('moreOffers', { n: r.offers.length - 8 })}</p> : null}
          </CardContent>
        </Card>

        <Card data-testid="report-zones">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('zones')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {r.zones.length === 0 ? <p className="text-sm text-muted-foreground">{t('noZones')}</p> : null}
            {r.zones.map((row) => (
              <div key={row.zone} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{row.zone}</span>
                  <span className="num text-xs text-muted-foreground">
                    {t('ordersCount', { n: row.orders })} · {money(row.sales)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-muted">
                  <div className="h-1.5 rounded-full bg-primary/70" style={{ width: `${Math.round((row.orders / zoneMax) * 100)}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
