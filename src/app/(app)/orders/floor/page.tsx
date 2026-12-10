import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { BellRing, ChefHat, Inbox, ReceiptText } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { orderKpis } from '@/lib/order-metrics';
import { merchantTimeZone } from '@/lib/timezone';
import { getAppSettings, getFloor, listBranches, type FloorState } from '@/lib/repo';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';
import { LiveRefresh } from '@/components/live-refresh';
import { Elapsed } from '@/components/elapsed';

export const dynamic = 'force-dynamic';

const TILE: Record<FloorState, string> = {
  free: 'border-dashed border-border bg-transparent text-muted-foreground',
  busy: 'border-primary/40 bg-primary/10 text-foreground',
  waiter: 'border-amber-400 bg-amber-100 text-amber-950',
  bill: 'border-amber-600 bg-amber-500 text-white',
};

const DOT: Record<FloorState, string> = {
  free: 'border border-dashed border-muted-foreground/60',
  busy: 'bg-primary/40',
  waiter: 'bg-amber-200 border border-amber-400',
  bill: 'bg-amber-500',
};

export default async function FloorPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const { staff, merchant } = await requireRole(['owner', 'manager', 'cashier']);
  const planLock = await featureBlockReason(merchant.id, 'orders');
  if (planLock) return <PlanLocked feature="orders" reason={planLock} />;

  const t = await getTranslations('floor');
  const tOrders = await getTranslations('orders');
  const appLocale = (await getLocale()) === 'en' ? 'en' : 'ar';

  // a cashier sees their own branch; owners and managers pick one
  const branches = (await listBranches(staff.merchant_id)).filter((branch) => branch.is_active);
  const wanted = staff.role === 'cashier' ? staff.branch_id : (await searchParams).branch;
  const branch = branches.find((item) => item.id === wanted) ?? (staff.role === 'cashier' ? null : branches[0]) ?? null;

  if (!branch) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-6 text-center">
        <p className="text-sm font-medium">{t('noTables')}</p>
      </div>
    );
  }

  const [floor, kpis, settings] = await Promise.all([
    getFloor(staff.merchant_id, branch.id),
    orderKpis(staff.merchant_id, merchantTimeZone(merchant), branch.id),
    getAppSettings(staff.merchant_id),
  ]);
  const money = (value: number) => formatMoney(value, merchant.currency, settings.cashier.currencyDisplay === 'code' ? 'en' : appLocale);
  const used = floor.tables.filter((table) => table.state !== 'free');
  const openBillsTotal = used.reduce((sum, table) => sum + (table.bill?.total ?? 0), 0);
  const stateLabel: Record<FloorState, string> = {
    free: t('stateFree'),
    busy: t('stateBusy'),
    waiter: t('stateWaiter'),
    bill: t('stateBill'),
  };

  const stats = [
    { key: 'occupancy', label: t('occupancy'), value: t('occupancyValue', { busy: used.filter((table) => table.bill).length, total: floor.tables.length }) },
    { key: 'sales', label: t('sales'), value: money(kpis.todayRevenue) },
    { key: 'avg', label: t('avgTicket'), value: money(kpis.avgTicket) },
    { key: 'orders', label: t('orders'), value: String(kpis.todayOrders) },
    { key: 'bills', label: t('openBills'), value: money(openBillsTotal) },
  ];

  return (
    <div className="space-y-5">
      <LiveRefresh seconds={15} />

      <div className="page-head">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        {staff.role !== 'cashier' && branches.length > 1 ? (
          <nav className="flex flex-wrap gap-1.5" aria-label={branch.name}>
            {branches.map((item) => (
              <Link
                key={item.id}
                href={`/orders/floor?branch=${item.id}`}
                aria-current={item.id === branch.id ? 'page' : undefined}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  item.id === branch.id ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'
                }`}
              >
                {item.name}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-5" data-testid="floor-stats">
        {stats.map((stat) => (
          <div key={stat.key} className="bg-card px-4 py-3 last:col-span-2 sm:last:col-span-1" data-stat={stat.key}>
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="num mt-1 text-lg font-extrabold">{stat.value}</dd>
          </div>
        ))}
      </dl>

      {floor.waiting_orders > 0 ? (
        <Link
          href="/orders"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
          data-testid="floor-waiting"
        >
          <span className="flex items-center gap-2 font-semibold">
            <Inbox className="h-4 w-4" />
            {t('waiting', { n: floor.waiting_orders })}
          </span>
          <span className="text-xs font-bold underline underline-offset-2">{t('waitingCta')}</span>
        </Link>
      ) : null}

      {floor.tables.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center">
          <p className="text-sm font-medium">{t('noTables')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('noTablesHint')}</p>
          {staff.role === 'owner' ? (
            <Link href="/settings/menu#tables" className="mt-3 inline-block rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">
              {t('noTablesCta')}
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6" data-testid="floor-grid">
            {floor.tables.map((table) => {
              const content = (
                <>
                  <span className="flex items-start justify-between gap-1">
                    <span className="num text-2xl font-black leading-none">{table.label}</span>
                    {table.state === 'bill' ? <ReceiptText className="h-4 w-4" /> : table.state === 'waiter' ? <BellRing className="h-4 w-4" /> : null}
                  </span>
                  <span className="mt-auto block text-[11px] font-semibold">{stateLabel[table.state]}</span>
                  {table.bill ? (
                    <>
                      <span className="num block text-sm font-extrabold">{money(table.bill.total)}</span>
                      <span className="flex items-center justify-between gap-1 text-[11px] opacity-80">
                        <Elapsed
                          since={table.bill.opened_at}
                          warnAfter={180}
                          labels={{ now: tOrders('justNow'), minutes: tOrders('minutesAgo'), late: tOrders('late'), hours: tOrders('hoursAgo') }}
                        />
                        {table.bill.in_kitchen > 0 ? (
                          <span className="flex items-center gap-0.5" title={t('notServed', { n: table.bill.in_kitchen })}>
                            <ChefHat className="h-3.5 w-3.5" />
                            <span className="num">{table.bill.in_kitchen}</span>
                          </span>
                        ) : null}
                      </span>
                    </>
                  ) : null}
                </>
              );
              const tileClass = `flex aspect-square flex-col gap-1 rounded-2xl border-2 p-3 transition ${TILE[table.state]}`;
              return (
                <li key={table.label} data-testid="floor-table" data-table={table.label} data-state={table.state}>
                  {table.bill || table.waiter_call ? (
                    // a plain link: an in-app navigation started right after the page loads could be undone
                    <a
                      href={table.bill ? `/orders/tables#table-${branch.id}-${table.label}` : '/orders'}
                      className={`${tileClass} hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
                      aria-label={`${t('table', { label: table.label })}: ${stateLabel[table.state]}`}
                    >
                      {content}
                    </a>
                  ) : (
                    <div className={tileClass} aria-label={`${t('table', { label: table.label })}: ${stateLabel[table.state]}`}>
                      {content}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label={t('legend')}>
            {(['free', 'busy', 'waiter', 'bill'] as FloorState[]).map((state) => (
              <span key={state} className="flex items-center gap-1.5">
                <span className={`h-3 w-3 rounded ${DOT[state]}`} />
                {stateLabel[state]}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
