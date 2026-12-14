import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDate, formatNumber } from '@/lib/format';
import { listMerchantsOverview } from '@/lib/repo';
import { Card, CardContent } from '@/components/ui/card';
import { listPlans, planLabel } from '@/lib/billing/entitlements';
import { getBillingConfig } from '@/lib/platform-config';
import { shopState, SHOP_STATES, type ShopState } from '@/lib/shop-state';
import { BulkDelete } from './bulk-delete';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

const TONE: Record<ShopState, string> = {
  pending: 'bg-amber-50 text-amber-800',
  trial: 'bg-sky-50 text-sky-800',
  active: 'bg-emerald-50 text-emerald-800',
  grace: 'bg-orange-50 text-orange-800',
  ended: 'bg-red-50 text-red-800',
  stopped: 'bg-red-50 text-red-800',
  archived: 'bg-muted text-muted-foreground',
};

export default async function AdminMerchantsPage({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; deleted?: string; bulk?: string }> }) {
  const { staff } = await requirePlatformAdmin();
  const canDelete = staff.admin_role === 'full';
  const t = await getTranslations('admin');
  const locale = await getLocale();
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().toLowerCase();
  const filter = (SHOP_STATES as readonly string[]).includes(sp.state ?? '') ? (sp.state as ShopState) : 'all';

  const [merchants, plans, rules] = await Promise.all([listMerchantsOverview(), listPlans(), getBillingConfig()]);
  const planName = (id: string | null) => {
    const plan = plans.find((row) => row.id === id);
    return plan ? planLabel(plan, locale) : id ?? '—';
  };
  const now = Date.now();
  const rows = merchants.map((merchant) => ({ merchant, state: shopState(merchant, rules.graceDays, now) }));
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.state, (counts.get(row.state) ?? 0) + 1);
  const shown = rows.filter(({ merchant, state }) => {
    if (filter === 'all' ? state === 'archived' : state !== filter) return false;
    if (!q) return true;
    return [merchant.name, merchant.slug, merchant.email, merchant.owner_email, merchant.phone]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(q));
  });

  const chip = (value: string, label: string, n: number) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (value !== 'all') params.set('state', value);
    const active = filter === value;
    return (
      <Link
        key={value}
        href={`/admin-console/merchants${params.size ? `?${params}` : ''}`}
        data-filter={value}
        className={`rounded-full border px-3 py-1 text-xs ${active ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
      >
        {label} <span className="num opacity-70">{formatNumber(n)}</span>
      </Link>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">{t('merchants')}</h1>
          <p className="page-subtitle">{t('merchantsSubtitle')}</p>
        </div>
        <Link href="/admin-console/merchants/new" className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground" data-testid="new-shop">
          {t('sup.newShopTitle')}
        </Link>
      </div>
      {sp.deleted ? (
        <p className="rounded-lg border p-3 text-sm" data-testid="deleted-note">
          {Number(sp.deleted) > 1 ? t('shopsDeleted', { n: Number(sp.deleted) }) : t('shopDeleted')}
        </p>
      ) : null}
      {sp.bulk ? (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" data-testid="bulk-error">
          {t.has(`bulkDelete.errors.${sp.bulk}` as never) ? t(`bulkDelete.errors.${sp.bulk}` as never) : t('bulkDelete.errors.none')}
        </p>
      ) : null}

      <form className="flex flex-wrap items-center gap-2" action="/admin-console/merchants">
        {filter !== 'all' ? <input type="hidden" name="state" value={filter} /> : null}
        <input
          name="q"
          defaultValue={sp.q ?? ''}
          placeholder={t('shopSearch')}
          className="h-9 w-full max-w-sm rounded-md border bg-background px-3 text-sm"
          data-testid="shop-search"
        />
        <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">{t('search')}</button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {chip('all', t('stateAll'), rows.filter((row) => row.state !== 'archived').length)}
        {SHOP_STATES.map((state) => chip(state, t(`shopState.${state}`), counts.get(state) ?? 0))}
      </div>

      {canDelete && shown.length > 0 ? (
        <BulkDelete
          text={{
            selectAll: t('bulkDelete.selectAll'),
            selected: t('bulkDelete.selected'),
            open: t('bulkDelete.open'),
            title: t('bulkDelete.title'),
            warning: t('bulkDelete.warning'),
            reason: t('bulkDelete.reason'),
            confirm: t('bulkDelete.confirm'),
            submit: t('bulkDelete.submit'),
            cancel: t('bulkDelete.cancel'),
          }}
        />
      ) : null}

      <Card>
        <CardContent className="px-0 pt-2">
          <Table>
            <TableHeader>
              <TableRow>
                {canDelete ? <TableHead className="w-8" /> : null}
                <TableHead>{t('merchantName')}</TableHead>
                <TableHead>{t('subscription')}</TableHead>
                <TableHead>{t('endsOn')}</TableHead>
                <TableHead>{t('branchesCol')}</TableHead>
                <TableHead>{t('customersCount')}</TableHead>
                <TableHead>{t('createdAt')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canDelete ? 7 : 6} className="py-6 text-center text-sm text-muted-foreground">{t('noShops')}</TableCell>
                </TableRow>
              ) : null}
              {shown.map(({ merchant, state }) => {
                const end = merchant.sub_status === 'trialing' ? merchant.sub_trial_ends_at : merchant.sub_period_end;
                return (
                  <TableRow key={merchant.id} data-shop={merchant.id}>
                    {canDelete ? (
                      <TableCell className="w-8">
                        {merchant.slug === 'platform-console' ? null : (
                          <input type="checkbox" name="ids" value={merchant.id} form="bulk-delete" aria-label={merchant.name} data-testid="bulk-pick" />
                        )}
                      </TableCell>
                    ) : null}
                    <TableCell className="font-medium">
                      <Link href={`/admin-console/merchants/${merchant.id}`} className="hover:underline">{merchant.name}</Link>
                      <span className="block text-xs font-normal text-muted-foreground" dir="ltr">{merchant.owner_email ?? merchant.email ?? ''}</span>
                      {merchant.phone ? (
                        <span className="block text-xs font-normal text-muted-foreground" dir="ltr">{merchant.phone}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${TONE[state]}`} data-testid="sub-state" data-state={state}>
                        {t(`shopState.${state}`)}
                      </span>{' '}
                      {state === 'pending' ? t('wants', { plan: planName(merchant.sub_plan_id) }) : planName(merchant.sub_plan_id)}
                    </TableCell>
                    <TableCell className="num text-xs">
                      {end && !['pending', 'stopped', 'archived'].includes(state) ? formatDate(end, locale) : '—'}
                    </TableCell>
                    <TableCell className="num">{formatNumber(merchant.branch_count)}</TableCell>
                    <TableCell className="num">{formatNumber(merchant.customer_count)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{formatDate(merchant.created_at, locale)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
