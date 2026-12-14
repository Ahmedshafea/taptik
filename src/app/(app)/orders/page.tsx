import { getLocale, getTranslations } from 'next-intl/server';
import { offerInLine } from '@/lib/offer-label';
import { Banknote, Bike, Clock, Download, MapPin, Phone, PlusCircle, Receipt, Utensils } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { merchantTimeZone } from '@/lib/timezone';
import { countOpenTableBills, listFinishedOrders, listLiveOrders } from '@/lib/repo';
import { LiveRefresh } from '@/components/live-refresh';
import { Elapsed } from '@/components/elapsed';
import { OrderSound } from '@/components/order-sound';
import { getAppSettings, listOpenWaiterCalls } from '@/lib/repo';
import { LayoutGrid, Printer } from 'lucide-react';
import { resolveWaiterAction } from './actions';
import { BellRing } from 'lucide-react';
import { ActionMenu, ActionMenuItem } from '@/components/ui/action-menu';
import { setOrderStatusAction } from './actions';
import type { Order, OrderStatus } from '@/lib/types';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';
import { PrintButton } from '@/components/print-button';
import { OrderBoard } from '@/components/order-board';

export const dynamic = 'force-dynamic';

const STATUS_STYLE: Record<OrderStatus, string> = {
  new: 'bg-amber-500/15 text-amber-600',
  preparing: 'bg-sky-500/15 text-sky-600',
  ready: 'bg-emerald-500/15 text-emerald-600',
  served: 'bg-neutral-500/15 text-neutral-500',
  cancelled: 'bg-rose-500/15 text-rose-600',
};

export default async function OrdersPage() {
  const { staff, merchant } = await requireRole(['owner', 'manager', 'cashier']);
  const planLock = await featureBlockReason(merchant.id, 'orders');
  if (planLock) return <PlanLocked feature="orders" reason={planLock} />;
  const t = await getTranslations('orders');
  const locale = (await getLocale()) === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';

  const branchId = staff.role === 'cashier' ? staff.branch_id : null;
  const [live, recent] = await Promise.all([
    listLiveOrders(staff.merchant_id, branchId),
    listFinishedOrders(staff.merchant_id, 8, branchId),
  ]);

  const time = (value: string) =>
    new Date(value).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: merchantTimeZone(merchant) });

  const advance = (order: Order): { status: OrderStatus; label: string } | null => {
    if (order.status === 'new') return { status: 'preparing', label: t('startPreparing') };
    // a delivery order goes out with a driver and is handed over at the door
    const delivery = order.mode === 'delivery';
    if (order.status === 'preparing') return { status: 'ready', label: delivery ? t('markOutForDelivery') : t('markReady') };
    if (order.status === 'ready') return { status: 'served', label: delivery ? t('markDelivered') : t('markServed') };
    return null;
  };

  const statusLabel = (order: Order) =>
    order.mode === 'delivery' && (order.status === 'ready' || order.status === 'served')
      ? t(order.status === 'ready' ? 'status.outForDelivery' : 'status.delivered')
      : t(`status.${order.status}` as never);

  const [waiterCalls, openBills] = await Promise.all([
    listOpenWaiterCalls(staff.merchant_id, branchId),
    countOpenTableBills(staff.merchant_id, branchId),
  ]);
  const settings = await getAppSettings(staff.merchant_id);
  const money = (value: number) => formatMoney(value, merchant.currency, settings.cashier.currencyDisplay === 'code' ? 'en' : locale);

  return (
    <div className="space-y-5 print-plain">
      {waiterCalls.length > 0 ? (
        <div className="no-print mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3" data-testid="waiter-calls">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <BellRing className="h-4 w-4" /> {t('waiterCalls', { n: waiterCalls.length })}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {waiterCalls.map((call) => (
              <li
                key={call.id}
                data-kind={call.kind}
                className="flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <span className="font-semibold">
                  {call.kind === 'bill' && call.table_label
                    ? t('billRequest', { label: call.table_label })
                    : call.table_label
                      ? t('waiterTable', { label: call.table_label })
                      : call.branch_name}
                </span>
                {call.kind === 'bill' && call.table_label ? (
                  <a
                    href={`/orders/tables#table-${call.branch_id}-${call.table_label}`}
                    className="rounded-md bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white"
                  >
                    {t('openBill')}
                  </a>
                ) : null}
                <form action={resolveWaiterAction}>
                  <input type="hidden" name="id" value={call.id} />
                  <button type="submit" className="rounded-md bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white">{t('waiterDone')}</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="no-print">
        <LiveRefresh seconds={15} />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="no-print">
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <a
            href="/orders/floor"
            data-testid="floor-link"
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            {t('floorLink')}
          </a>
          <a
            href="/orders/tables"
            data-testid="table-bills-link"
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5"
          >
            <Utensils className="h-3.5 w-3.5" />
            {t('tableBillsLink')}
            {openBills > 0 ? <span className="num rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{openBills}</span> : null}
          </a>
          <a
            href="/orders/export"
            data-testid="orders-export"
            className="hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-muted md:inline-flex"
          >
            <Download className="h-3.5 w-3.5" />
            {t('exportCsv')}
          </a>
          <OrderSound
            newCount={live.filter((order) => order.status === 'new').length}
            labels={{ enable: t('enableSound'), enabled: t('soundOn') }}
            defaultEnabled={(await getAppSettings(staff.merchant_id)).cashier.sound}
          />
          <p className="hidden text-xs text-muted-foreground md:block">{t('liveCount', { n: live.length })}</p>
          <PrintButton label={t('printDay')} className="hidden items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold md:inline-flex" />
          <ActionMenu label={t('actions')} className="rounded-lg border md:hidden">
            <ActionMenuItem>
              <a href="/orders/export">
                <Download className="h-4 w-4" />
                {t('exportCsv')}
              </a>
            </ActionMenuItem>
            <ActionMenuItem>
              <PrintButton label={t('printDay')} className="flex w-full items-center gap-2" />
            </ActionMenuItem>
          </ActionMenu>
        </div>
      </div>

      {/* on paper: which shop, which day, how many orders */}
      <div className="print-only">
        <p className="text-sm font-extrabold">{merchant.name}</p>
        <p className="text-xs">{t('sheetTitle')}</p>
        <p className="text-xs">{t('sheetCounts', { live: live.length, done: recent.length })}</p>
      </div>

      {live.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center">
          <p className="text-sm font-medium">{t('emptyOrders')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('emptyHint')}</p>
        </div>
      ) : (
        <OrderBoard
          columns={(['new', 'preparing', 'ready'] as OrderStatus[]).map((status) => {
            const column = live.filter((order) => order.status === status);
            return {
              status,
              label: t(`status.${status}` as never),
              count: column.length,
              urgent: status === 'new',
              content: (
              <>
                {column.length === 0 ? <p className="px-2 text-[11px] text-muted-foreground">{t('columnEmpty')}</p> : null}
                {column.map((order) => {
            const next = advance(order);
            return (
              <article key={order.id} id={`order-${order.id}`} className="scroll-mt-28 rounded-2xl border border-border bg-card p-4 target:ring-2 target:ring-primary">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-2 text-sm font-bold">
                      {t('orderNumber', { n: order.order_number })}
                      <span className="text-muted-foreground">·</span>
                      <Elapsed
                        since={order.created_at}
                        warnAfter={10}
                        labels={{ now: t('justNow'), minutes: t('minutesAgo'), late: t('late'), hours: t('hoursAgo'), days: t('daysAgo') }}
                      />
                    </p>
                    {order.branch_name ? (
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{order.branch_name}</p>
                    ) : null}
                    {/* items came in after the order was sent: say so, and when */}
                    {order.items_added_at ? (
                      <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-amber-600" data-testid="order-updated">
                        <PlusCircle className="h-3.5 w-3.5" />
                        {t('updated', { time: time(order.items_added_at) })}
                      </p>
                    ) : null}
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      {order.mode === 'pickup' ? (
                        <Receipt className="h-3.5 w-3.5" />
                      ) : order.mode === 'delivery' ? (
                        <Bike className="h-3.5 w-3.5" />
                      ) : (
                        <Utensils className="h-3.5 w-3.5" />
                      )}
                      {order.mode === 'pickup'
                        ? t('pickup')
                        : order.mode === 'delivery'
                          ? t('delivery')
                          : t('table', { n: order.table_label ?? '' })}
                      <span className="mx-1">·</span>
                      <Clock className="h-3.5 w-3.5" />
                      {time(order.created_at)}
                    </p>
                  </div>
                  <span className="flex flex-col items-end gap-1">
                    <span className={`hidden rounded-full px-2.5 py-1 text-[11px] font-bold md:inline ${STATUS_STYLE[order.status]}`}>
                      {statusLabel(order)}
                    </span>
                    {order.paid_at ? (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700" data-testid="order-paid">
                        {t(order.payment_method === 'card' ? 'paidCard' : 'paidCash')}
                      </span>
                    ) : null}
                  </span>
                </div>

                <ul className="mt-3 space-y-1 text-sm">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {item.name_ar}
                          <span className="ms-1 text-xs text-muted-foreground">× {item.qty}</span>
                          {item.added_later ? (
                            <span className="ms-1 rounded bg-amber-500/15 px-1 text-[10px] font-bold text-amber-600">
                              {t('addedItem')}
                            </span>
                          ) : null}
                        </span>
                        {item.components ? (
                          <span className="block text-xs font-semibold text-foreground/80" data-testid="order-components">
                            {item.components}
                          </span>
                        ) : null}
                        {item.options && item.options.length > 0 ? (
                          <span className="block text-xs font-semibold text-foreground/80">
                            {item.options.map((option) => option.option_name).join(' · ')}
                          </span>
                        ) : null}
                        {item.discount ? (
                          <span className="block text-[11px] font-semibold text-red-600" data-testid="order-discount">
                            {item.is_gift ? t('giftFrom', { offer: item.offer_name ?? '' }) : t('lineDiscount', { offer: offerInLine(item.offer_name), amount: formatMoney(item.discount * item.qty, order.currency ?? merchant.currency, locale) })}
                          </span>
                        ) : null}
                      </span>
                      <span className={`text-xs text-muted-foreground ${order.items.length === 1 ? 'max-md:hidden' : ''}`}>
                        {formatMoney(item.unit_price * item.qty, order.currency ?? merchant.currency, locale)}
                      </span>
                    </li>
                  ))}
                </ul>

                {order.customer_name || order.customer_phone || order.delivery_address ? (
                  <div
                    className={`mt-2 space-y-1 rounded-lg p-2 text-xs ${order.mode === 'delivery' ? 'border border-amber-300 bg-amber-50 text-amber-950' : 'bg-muted/60'}`}
                  >
                    {order.customer_name ? <p className="font-semibold">{order.customer_name}</p> : null}
                    {order.customer_phone ? (
                      <a href={`tel:${order.customer_phone}`} dir="ltr" className="flex items-center gap-1 font-semibold underline">
                        <Phone className="h-3.5 w-3.5" />
                        {order.customer_phone}
                      </a>
                    ) : null}
                    {order.delivery_address ? (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.delivery_address)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-start gap-1 underline-offset-2 hover:underline"
                        data-testid="delivery-address"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{order.delivery_address}</span>
                      </a>
                    ) : null}
                    {order.delivery_fee > 0 ? (
                      <p>
                        {t('deliveryFee')}: <span dir="ltr">{order.delivery_fee}</span>
                      </p>
                    ) : null}
                    {order.delivery_waived ? <p className="font-semibold text-emerald-700">{t('freeDelivery', { name: order.order_offer_name ?? '' })}</p> : null}
                  </div>
                ) : null}
                {order.order_discount ? (
                  <p className="mt-2 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800" data-testid="order-level-discount">
                    {t('orderDiscount', { name: offerInLine(order.order_offer_name), amount: money(order.order_discount) })}
                  </p>
                ) : null}
                {order.reward_status && order.reward_status !== 'released' ? (
                  <p className="mt-2 rounded-lg bg-violet-50 px-2 py-1 text-xs font-semibold text-violet-800" data-testid="order-reward">
                    {t('rewardLine', {
                      title: order.reward_title ?? '',
                      cost: order.reward_stamps ? t('rewardStamps', { n: order.reward_stamps }) : t('rewardPoints', { n: order.reward_points ?? 0 }),
                      amount: money(order.reward_discount ?? 0),
                    })}
                  </p>
                ) : null}
                {order.note ? <p className="mt-2 rounded-lg bg-muted/60 p-2 text-xs">{t('note')}: {order.note}</p> : null}

                <div className="no-print mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                  <span className="flex shrink-0 items-center gap-1 text-sm font-bold">
                    <Banknote className="h-4 w-4 text-muted-foreground" />
                    <span>{money(order.total)}</span>
                  </span>
                  <div className="flex min-w-0 items-center gap-2 max-md:flex-1">
                    {next ? (
                      <form action={setOrderStatusAction} className="max-md:flex-1">
                        <input type="hidden" name="id" value={order.id} />
                        <input type="hidden" name="status" value={next.status} />
                        <button className="rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground max-md:w-full md:py-2">
                          {next.label}
                        </button>
                      </form>
                    ) : null}
                    {settings.cashier.printing !== 'none' ? (
                      <a
                        href={`/receipt/${order.id}?auto=1`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={t('print')}
                        className="hidden h-9 w-9 place-items-center rounded-lg border md:grid"
                      >
                        <Printer className="h-4 w-4" />
                      </a>
                    ) : null}
                    <ActionMenu label={t('actions')} className="shrink-0 rounded-lg border">
                      {settings.cashier.printing !== 'none' ? (
                        <ActionMenuItem className="md:hidden">
                          <a href={`/receipt/${order.id}?auto=1`} target="_blank" rel="noreferrer">
                            <Printer className="h-4 w-4" />
                            {t('print')}
                          </a>
                        </ActionMenuItem>
                      ) : null}
                      <ActionMenuItem className="text-destructive">
                        <form action={setOrderStatusAction}>
                          <input type="hidden" name="id" value={order.id} />
                          <input type="hidden" name="status" value="cancelled" />
                          <button type="submit" className="text-destructive">
                            {t('cancel')}
                          </button>
                        </form>
                      </ActionMenuItem>
                    </ActionMenu>
                  </div>
                </div>
              </article>
                );
              })}
              </>
              ),
            };
          })}
        />
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{t('finishedToday')}</h2>
        <ul className="divide-y divide-border/60 rounded-2xl border border-border bg-card">
          {recent.length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">{t('finishedEmpty')}</li>
          ) : (
            recent.map((order) => (
              <li key={order.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
                  {t('orderNumber', { n: order.order_number })}
                  <span className="text-muted-foreground">·</span>
                  <span className="text-xs text-muted-foreground">{time(order.created_at)}</span>
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[order.status]}`}>
                  {statusLabel(order)}
                </span>
                <span className="text-xs font-semibold">{formatMoney(order.total, order.currency ?? merchant.currency, locale)}</span>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
