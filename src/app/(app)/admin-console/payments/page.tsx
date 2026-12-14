import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { listPlans, planLabel } from '@/lib/billing/entitlements';
import {
  cleanLedgerFilter,
  ledgerTotals,
  listLedger,
  LEDGER_KINDS,
  LEDGER_PROVIDERS,
  LEDGER_STATUSES,
  type LedgerRow,
} from '@/lib/repo/admin-payments';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

const STATUS_TONE: Record<string, string> = {
  paid: 'bg-emerald-50 text-emerald-800',
  pending: 'bg-amber-50 text-amber-800',
  failed: 'bg-red-50 text-red-800',
};

/** Every payment on the platform, with its outcome, not only the subscriptions that went through. */
export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePlatformAdmin();
  const t = await getTranslations('admin');
  const locale = await getLocale();
  const filter = cleanLedgerFilter(await searchParams);
  const [rows, plans] = await Promise.all([listLedger(filter), listPlans()]);
  const totals = ledgerTotals(rows);
  const planName = (id: string) => {
    const plan = plans.find((row) => row.id === id);
    return plan ? planLabel(plan, locale) : id;
  };
  const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value) as [string, string][]);

  const select = (name: 'status' | 'provider' | 'kind', values: readonly string[]) => (
    <select name={name} defaultValue={filter[name] ?? ''} className="h-9 rounded-md border bg-background px-2 text-sm" data-testid={`ledger-${name}`}>
      <option value="">{t(`ledger.all.${name}`)}</option>
      {values.map((value) => (
        <option key={value} value={value}>{t(`ledger.${name}.${value}` as never)}</option>
      ))}
    </select>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('ledger.title')}</h1>
        <p className="page-subtitle">{t('ledger.subtitle')}</p>
      </div>

      <form className="flex flex-wrap items-end gap-2" action="/admin-console/payments">
        <input
          name="q"
          defaultValue={filter.q ?? ''}
          placeholder={t('ledger.search')}
          className="h-9 w-full max-w-xs rounded-md border bg-background px-3 text-sm"
          data-testid="ledger-q"
        />
        {select('status', LEDGER_STATUSES)}
        {select('provider', LEDGER_PROVIDERS)}
        {select('kind', LEDGER_KINDS)}
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          {t('ledger.from')}
          <input type="date" name="from" defaultValue={filter.from ?? ''} className="h-9 rounded-md border bg-background px-2 text-sm" />
        </label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          {t('ledger.to')}
          <input type="date" name="to" defaultValue={filter.to ?? ''} className="h-9 rounded-md border bg-background px-2 text-sm" />
        </label>
        <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">{t('search')}</button>
        {query.size ? <Link href="/admin-console/payments" className="h-9 px-2 text-sm leading-9 text-muted-foreground hover:underline">{t('ledger.clear')}</Link> : null}
        <a href={`/admin-console/payments/csv${query.size ? `?${query}` : ''}`} className="ms-auto h-9 rounded-md border px-3 text-sm leading-9 hover:bg-muted" data-testid="ledger-csv">
          {t('ledger.csv')}
        </a>
      </form>

      <div className="grid gap-3 sm:grid-cols-4" data-testid="ledger-totals">
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">{t('ledger.collected')}</p>
            {totals.collected.length === 0 ? <p className="num text-xl font-semibold">0</p> : null}
            {totals.collected.map(([currency, amount]) => (
              <p key={currency} className="num text-xl font-semibold">{formatMoney(amount, currency)}</p>
            ))}
          </CardContent>
        </Card>
        {LEDGER_STATUSES.map((status) => (
          <Card key={status}>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">{t(`ledger.status.${status}`)}</p>
              <p className="num text-xl font-semibold" data-count={status}>{formatNumber(totals.counts[status] ?? 0)}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="overflow-x-auto px-0 pt-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('ledger.date')}</TableHead>
                <TableHead>{t('ledger.shop')}</TableHead>
                <TableHead>{t('ledger.plan')}</TableHead>
                <TableHead>{t('ledger.amount')}</TableHead>
                <TableHead>{t('ledger.statusCol')}</TableHead>
                <TableHead>{t('ledger.how')}</TableHead>
                <TableHead>{t('ledger.ref')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">{t('ledger.empty')}</TableCell>
                </TableRow>
              ) : null}
              {rows.map((row) => (
                <TableRow key={row.id} data-ledger={row.status} data-kind={row.kind}>
                  <TableCell className="num whitespace-nowrap text-xs">
                    {formatDateTime(row.paid_at ?? row.created_at, locale)}
                  </TableCell>
                  <TableCell className="text-sm">
                    {row.shop_deleted ? (
                      <span data-testid="ledger-deleted-shop">
                        {row.merchant_name ?? '—'}
                        <span className="block text-[11px] text-muted-foreground">{t('ledger.deletedShop')}</span>
                      </span>
                    ) : (
                      <Link href={`/admin-console/merchants/${row.merchant_id}`} className="hover:underline">{row.merchant_name}</Link>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    {planName(row.plan_id)}
                    <span className="block text-muted-foreground">{t(`ledger.kind.${row.kind}` as never)}{upgradeDetail(row, t)}</span>
                  </TableCell>
                  <TableCell className="num whitespace-nowrap font-medium">{formatMoney(Number(row.amount_cents) / 100, row.currency)}</TableCell>
                  <TableCell className="text-xs">
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS_TONE[row.status] ?? ''}`}>{t(`ledger.status.${row.status}` as never)}</span>
                    {row.status === 'failed' && row.error ? (
                      <span className="mt-1 block max-w-[16rem] text-[11px] text-red-700" dir="auto">{row.error}</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-xs">
                    {t(`ledger.provider.${row.provider}` as never)}
                    {row.method ? <span className="block text-muted-foreground">{row.method}</span> : null}
                    {row.recorded_by_email ? <span className="block text-muted-foreground" dir="ltr">{row.recorded_by_email}</span> : null}
                  </TableCell>
                  <TableCell dir="ltr" className="num text-start text-[11px] text-muted-foreground">
                    {row.invoice_no ? <span className="block">#{row.invoice_no}</span> : null}
                    {row.provider_txn_id ? <span className="block">txn {row.provider_txn_id}</span> : null}
                    <span className="block opacity-70">{row.special_reference}</span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {rows.length >= 1000 ? <p className="px-4 pt-2 text-xs text-muted-foreground">{t('ledger.capped')}</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}

/** "20 days left, then 450 a month" for an upgrade payment. */
function upgradeDetail(row: LedgerRow, t: Awaited<ReturnType<typeof getTranslations<'admin'>>>): string {
  if (row.kind !== 'upgrade' || !row.note) return '';
  try {
    const note = JSON.parse(row.note) as { days_left?: number };
    return note.days_left ? ` · ${t('ledger.daysLeft', { days: note.days_left })}` : '';
  } catch {
    return '';
  }
}
