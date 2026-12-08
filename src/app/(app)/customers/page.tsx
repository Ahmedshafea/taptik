import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatDate, formatNumber } from '@/lib/format';
import { listCustomerRows, type CustomerFilter, type CustomerSort } from '@/lib/insights';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/empty-state';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';

export const dynamic = 'force-dynamic';

const FILTERS: CustomerFilter[] = ['all', 'inactive30', 'active30', 'never'];
const SORTS: CustomerSort[] = ['last', 'visits', 'name', 'balance'];

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; sort?: string }>;
}) {
  const sp = await searchParams;
  const { merchant } = await requireRole(['owner', 'manager']);
  const planLock = await featureBlockReason(merchant.id, 'loyalty');
  if (planLock) return <PlanLocked feature="loyalty" blocked={planLock === 'subscription_blocked'} />;
  const t = await getTranslations('customers');
  const tp = await getTranslations('customersPage');
  const tCommon = await getTranslations('common');
  const tCashier = await getTranslations('cashier');
  const locale = await getLocale();

  const term = (sp.q ?? '').trim();
  const filter = (FILTERS as string[]).includes(sp.filter ?? '') ? (sp.filter as CustomerFilter) : 'all';
  const sort = (SORTS as string[]).includes(sp.sort ?? '') ? (sp.sort as CustomerSort) : 'last';
  const customers = await listCustomerRows(merchant.id, { term, filter, sort });

  const filterLabel: Record<CustomerFilter, string> = {
    all: tp('all'),
    inactive30: tp('inactive30'),
    active30: tp('active30'),
    never: tp('never'),
  };
  const sortLabel: Record<CustomerSort, string> = {
    last: tp('sortLast'),
    visits: tp('sortVisits'),
    name: tp('sortName'),
    balance: tp('sortBalance'),
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <Button asChild size="sm">
          <Link href="/cashier">{tCashier('title')}</Link>
        </Button>
      </div>

      <form className="flex flex-wrap items-end gap-2" action="/customers" data-testid="customer-filters">
        <Input name="q" defaultValue={term} placeholder={t('searchPlaceholder')} className="w-56" />
        <label className="text-xs text-muted-foreground">
          {tp('filter')}
          <select name="filter" defaultValue={filter} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm text-foreground">
            {FILTERS.map((f) => (
              <option key={f} value={f}>
                {filterLabel[f]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">
          {tp('sort')}
          <select name="sort" defaultValue={sort} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm text-foreground">
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {sortLabel[s]}
              </option>
            ))}
          </select>
        </label>
        <Button variant="outline" size="sm" type="submit">
          {tCommon('search')}
        </Button>
        {filter !== 'inactive30' ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/customers?filter=inactive30">{tp('showInactive30')}</Link>
          </Button>
        ) : null}
      </form>
      <p data-testid="customer-count" className="num text-sm">
        <span className="font-semibold">{filter === 'all' ? tp('allCustomers') : filterLabel[filter]}</span>
        <span className="text-muted-foreground"> · {tp('count', { n: customers.length })}</span>
      </p>

      <Card>
        <CardContent className="px-0 pt-2">
          {customers.length === 0 ? (
            <EmptyState
              text={t('empty')}
              hint={t('emptyHint')}
              action={
                <Link href="/programs" className="inline-flex rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">
                  {t('emptyAction')}
                </Link>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tCommon('name')}</TableHead>
                  <TableHead>{tCommon('phone')}</TableHead>
                  <TableHead>{tp('balance')}</TableHead>
                  <TableHead>{t('visits')}</TableHead>
                  <TableHead>{t('lastVisit')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customers.map((c) => (
                  <TableRow key={c.id} data-customer={c.id}>
                    <TableCell className="font-medium">{c.full_name}</TableCell>
                    <TableCell dir="ltr" className="num text-xs">
                      {c.phone}
                    </TableCell>
                    <TableCell>
                      {c.card_number ? (
                        <Badge variant="secondary">
                          <span dir="ltr" className="num">
                            {c.program_type === 'stamps'
                              ? `${c.stamps} / ${c.stamps_required ?? 0} ${tCashier('stamps')}`
                              : `${formatNumber(c.points)} ${tCommon('points')}`}
                          </span>
                        </Badge>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="num">{formatNumber(c.visits)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {c.last_visit ? formatDate(c.last_visit, locale, merchant.timezone) : tp('never_visited')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
