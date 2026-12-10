import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { ArrowRight, Banknote, CreditCard, Printer, ReceiptText, Utensils } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { billLines, getAppSettings, listTableBills } from '@/lib/repo';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';
import { LiveRefresh } from '@/components/live-refresh';
import { Elapsed } from '@/components/elapsed';
import { ReadySubmit } from '@/components/ready-submit';
import { closeTableBillAction } from '../actions';

export const dynamic = 'force-dynamic';

const MESSAGES = { paid: 'msgPaid', alreadyClosed: 'msgAlreadyClosed', invalid: 'msgInvalid' } as const;

export default async function TableBillsPage({ searchParams }: { searchParams: Promise<{ msg?: string; table?: string }> }) {
  const { staff, merchant } = await requireRole(['owner', 'manager', 'cashier']);
  const planLock = await featureBlockReason(merchant.id, 'orders');
  if (planLock) return <PlanLocked feature="orders" reason={planLock} />;

  const t = await getTranslations('tableBills');
  const tOrders = await getTranslations('orders');
  const appLocale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const branchId = staff.role === 'cashier' ? staff.branch_id : null;
  const [bills, settings] = await Promise.all([listTableBills(staff.merchant_id, branchId), getAppSettings(staff.merchant_id)]);
  const moneyLocale = settings.cashier.currencyDisplay === 'code' ? 'en' : appLocale;
  const money = (value: number) => formatMoney(value, merchant.currency, moneyLocale);
  const showBranch = new Set(bills.map((bill) => bill.branch_id)).size > 1;

  const query = await searchParams;
  const msgKey = query.msg && query.msg in MESSAGES ? MESSAGES[query.msg as keyof typeof MESSAGES] : null;

  return (
    <div className="space-y-5">
      <div className="no-print">
        <LiveRefresh seconds={20} />
      </div>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <Link href="/orders" className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-muted">
          <ArrowRight className="h-3.5 w-3.5 ltr:rotate-180" />
          {t('backToOrders')}
        </Link>
      </div>

      {msgKey ? (
        <p
          role="status"
          data-testid="bill-message"
          className={`rounded-lg px-3 py-2 text-sm ${msgKey === 'msgInvalid' ? 'bg-destructive/10 text-destructive' : 'bg-emerald-500/10 text-emerald-700'}`}
        >
          {t(msgKey, { table: query.table ?? '' })}
        </p>
      ) : null}

      {bills.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center">
          <p className="text-sm font-medium">{t('empty')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('emptyHint')}</p>
        </div>
      ) : (
        <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
          {bills.map((bill) => {
            const lines = billLines(bill);
            const anchor = `table-${bill.branch_id}-${bill.table_label}`;
            const printHref = `/receipt/bill?branch=${encodeURIComponent(bill.branch_id)}&table=${encodeURIComponent(bill.table_label)}`;
            return (
              <article
                key={anchor}
                id={anchor}
                data-testid="table-bill"
                data-table={bill.table_label}
                className={`scroll-mt-20 rounded-2xl border bg-card p-4 ${bill.bill_requested ? 'border-amber-400 ring-2 ring-amber-300/60' : 'border-border'}`}
              >
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-2 text-base font-bold">
                      <Utensils className="h-4 w-4 text-muted-foreground" />
                      {t('table', { label: bill.table_label })}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                      {showBranch ? <span>{bill.branch_name}</span> : null}
                      <span>{t('ordersCount', { n: bill.orders.length })}</span>
                      <Elapsed
                        since={bill.opened_at}
                        warnAfter={180}
                        labels={{ now: tOrders('justNow'), minutes: tOrders('minutesAgo'), late: tOrders('late'), hours: tOrders('hoursAgo') }}
                      />
                    </p>
                  </div>
                  {bill.bill_requested ? (
                    <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-700" data-testid="bill-requested">
                      <ReceiptText className="h-3.5 w-3.5" />
                      {t('requested')}
                    </span>
                  ) : null}
                </header>

                <ul className="mt-3 space-y-1 text-sm">
                  {lines.map((line, index) => (
                    <li key={index} className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1">
                        <span className="num me-1 text-xs font-semibold text-muted-foreground">{line.qty}×</span>
                        {appLocale === 'en' && line.name_en ? line.name_en : line.name_ar}
                        {line.options ? <span className="block text-xs text-muted-foreground">{line.options}</span> : null}
                      </span>
                      <span className="num text-xs">{money(line.amount)}</span>
                    </li>
                  ))}
                </ul>

                <dl className="mt-3 space-y-1 border-t border-border/70 pt-2 text-xs">
                  {bill.included ? (
                    <p className="text-muted-foreground">{t('includedCharges')}</p>
                  ) : bill.service > 0 || bill.tax > 0 ? (
                    <>
                      <div className="flex justify-between"><dt>{t('subtotal')}</dt><dd className="num">{money(bill.subtotal)}</dd></div>
                      {bill.service > 0 ? (
                        <div className="flex justify-between"><dt>{t('service')}</dt><dd className="num">{money(bill.service)}</dd></div>
                      ) : null}
                      {bill.tax > 0 ? (
                        <div className="flex justify-between"><dt>{t('tax')}</dt><dd className="num">{money(bill.tax)}</dd></div>
                      ) : null}
                    </>
                  ) : null}
                  <div className="flex justify-between pt-1 text-base font-extrabold" data-testid="bill-total">
                    <dt>{t('total')}</dt>
                    <dd className="num">{money(bill.total)}</dd>
                  </div>
                </dl>

                {bill.in_kitchen > 0 ? (
                  <p className="mt-2 rounded-lg bg-sky-500/10 px-2 py-1 text-[11px] text-sky-700">{t('inKitchen', { n: bill.in_kitchen })}</p>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {(['cash', 'card'] as const).map((method) => (
                    <form key={method} action={closeTableBillAction} className="flex-1">
                      <input type="hidden" name="method" value={method} />
                      <input type="hidden" name="branch" value={bill.branch_id} />
                      <input type="hidden" name="table" value={bill.table_label} />
                      {bill.orders.map((order) => (
                        <input key={order.id} type="hidden" name="order" value={order.id} />
                      ))}
                      <ReadySubmit
                        data-testid={`pay-${method}`}
                        pendingLabel={t('saving')}
                        className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-60 ${
                          method === 'cash' ? 'bg-primary text-primary-foreground' : 'border border-primary text-primary'
                        }`}
                      >
                        {method === 'cash' ? <Banknote className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
                        {t(method === 'cash' ? 'payCash' : 'payCard')}
                      </ReadySubmit>
                    </form>
                  ))}
                  <a
                    href={printHref}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t('print')}
                    title={t('print')}
                    className="grid h-9 w-9 place-items-center rounded-lg border hover:bg-muted"
                    data-testid="print-bill"
                  >
                    <Printer className="h-4 w-4" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
