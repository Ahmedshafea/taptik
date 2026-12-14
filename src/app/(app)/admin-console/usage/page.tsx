import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { listPlans, planLabel } from '@/lib/billing/entitlements';
import { listShopUsage, usageLevel, USAGE_KINDS, type ShopUsage } from '@/lib/shop-usage';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

const FILTERS = ['all', 'over', 'near', 'idle', 'trialEnding'] as const;
type Filter = (typeof FILTERS)[number];
const SORTS = ['newest', 'orders', 'sales', 'usage', 'lastOrder'] as const;
type Sort = (typeof SORTS)[number];

const LEVEL_TONE = {
  over: 'bg-red-50 text-red-800 ring-1 ring-red-200',
  near: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  ok: 'bg-emerald-50 text-emerald-800',
  none: 'text-muted-foreground',
} as const;

const DAY = 86_400_000;
const worst = (shop: ShopUsage) => {
  const levels = USAGE_KINDS.map((kind) => usageLevel(shop.used[kind], shop.limits[kind]));
  return levels.includes('over') ? 'over' : levels.includes('near') ? 'near' : 'ok';
};
const usageRatio = (shop: ShopUsage) =>
  Math.max(0, ...USAGE_KINDS.map((kind) => (shop.limits[kind] ? shop.used[kind] / shop.limits[kind]! : 0)));
const idle = (shop: ShopUsage, now: number) => !shop.lastOrderAt || now - new Date(shop.lastOrderAt).getTime() > 14 * DAY;
const trialEnding = (shop: ShopUsage, now: number) =>
  shop.status === 'trialing' && Boolean(shop.trial_ends_at) && new Date(shop.trial_ends_at!).getTime() - now < 7 * DAY;

/** Every shop on one table: its plan's limits against what it uses, and how much it sells. */
export default async function ShopUsagePage({ searchParams }: { searchParams: Promise<{ f?: string; sort?: string }> }) {
  await requirePlatformAdmin();
  const t = await getTranslations('adminUsage');
  const locale = await getLocale();
  const sp = await searchParams;
  const filter: Filter = (FILTERS as readonly string[]).includes(sp.f ?? '') ? (sp.f as Filter) : 'all';
  const sort: Sort = (SORTS as readonly string[]).includes(sp.sort ?? '') ? (sp.sort as Sort) : 'newest';

  const [shops, plans] = await Promise.all([listShopUsage(), listPlans()]);
  const now = Date.now();
  const planName = (id: string | null) => {
    const plan = plans.find((row) => row.id === id);
    return plan ? planLabel(plan, locale) : id ?? '—';
  };
  const counts: Record<Filter, number> = {
    all: shops.length,
    over: shops.filter((shop) => worst(shop) === 'over').length,
    near: shops.filter((shop) => worst(shop) === 'near').length,
    idle: shops.filter((shop) => idle(shop, now)).length,
    trialEnding: shops.filter((shop) => trialEnding(shop, now)).length,
  };
  const shown = shops
    .filter((shop) =>
      filter === 'all' ? true : filter === 'over' ? worst(shop) === 'over' : filter === 'near' ? worst(shop) === 'near' : filter === 'idle' ? idle(shop, now) : trialEnding(shop, now)
    )
    .sort((a, b) =>
      sort === 'orders'
        ? b.orders30 - a.orders30
        : sort === 'sales'
          ? b.sales30 - a.sales30
          : sort === 'usage'
            ? usageRatio(b) - usageRatio(a)
            : sort === 'lastOrder'
              ? (b.lastOrderAt ?? '').localeCompare(a.lastOrderAt ?? '')
              : b.created_at.localeCompare(a.created_at)
    );
  const href = (next: { f?: Filter; sort?: Sort }) => {
    const params = new URLSearchParams();
    const f = next.f ?? filter;
    const s = next.sort ?? sort;
    if (f !== 'all') params.set('f', f);
    if (s !== 'newest') params.set('sort', s);
    const query = params.toString();
    return `/admin-console/usage${query ? `?${query}` : ''}`;
  };
  const trend = (now30: number, before: number) => {
    if (before === 0) return now30 > 0 ? { text: t('trendNew'), tone: 'text-emerald-700' } : null;
    const pct = Math.round(((now30 - before) / before) * 100);
    return { text: `${pct >= 0 ? '↑' : '↓'} ${Math.abs(pct)}%`, tone: pct >= 0 ? 'text-emerald-700' : 'text-red-700' };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <a href={`/admin-console/usage/export`} className="rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-muted" data-testid="usage-export">
          {t('export')}
        </a>
      </div>

      <div className="flex flex-wrap gap-2" data-testid="usage-filters">
        {FILTERS.map((key) => (
          <Link
            key={key}
            href={href({ f: key })}
            className={`rounded-full border px-3 py-1.5 text-sm ${filter === key ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'bg-card hover:bg-muted'}`}
            data-testid={`usage-filter-${key}`}
          >
            {t(`filter.${key}`)} <span className="num opacity-80">({counts[key]})</span>
          </Link>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table data-testid="usage-table">
            <TableHeader>
              <TableRow>
                <TableHead>
                  <Link href={href({ sort: 'newest' })} className={sort === 'newest' ? 'font-bold text-foreground' : ''}>{t('col.shop')}</Link>
                </TableHead>
                {USAGE_KINDS.map((kind) => (
                  <TableHead key={kind} className="text-center">{t(`col.${kind}`)}</TableHead>
                ))}
                <TableHead className="text-center">
                  <Link href={href({ sort: 'orders' })} className={sort === 'orders' ? 'font-bold text-foreground' : ''}>{t('col.orders')}</Link>
                </TableHead>
                <TableHead className="text-center">
                  <Link href={href({ sort: 'sales' })} className={sort === 'sales' ? 'font-bold text-foreground' : ''}>{t('col.sales')}</Link>
                </TableHead>
                <TableHead className="text-center">{t('col.cards')}</TableHead>
                <TableHead className="text-center">
                  <Link href={href({ sort: 'lastOrder' })} className={sort === 'lastOrder' ? 'font-bold text-foreground' : ''}>{t('col.lastOrder')}</Link>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={USAGE_KINDS.length + 5} className="py-8 text-center text-sm text-muted-foreground">{t('empty')}</TableCell>
                </TableRow>
              ) : null}
              {shown.map((shop) => {
                const orders = trend(shop.orders30, shop.ordersPrev30);
                const sales = trend(shop.sales30, shop.salesPrev30);
                return (
                  <TableRow key={shop.id} data-testid="usage-row" data-shop={shop.id} data-level={worst(shop)}>
                    <TableCell className="min-w-[11rem]">
                      <Link href={`/admin-console/merchants/${shop.id}`} className="font-semibold hover:underline">{shop.name}</Link>
                      <p className="text-xs text-muted-foreground">
                        {planName(shop.plan_id)} · {t(`status.${shop.status ?? 'none'}` as never)}
                        {trialEnding(shop, now) ? <span className="ms-1 text-amber-700">· {t('trialEndsOn', { date: formatDate(shop.trial_ends_at, locale) })}</span> : null}
                      </p>
                    </TableCell>
                    {USAGE_KINDS.map((kind) => {
                      const level = usageLevel(shop.used[kind], shop.limits[kind]);
                      return (
                        <TableCell key={kind} className="text-center">
                          <span className={`num inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium ${LEVEL_TONE[level]}`} data-testid={`usage-${kind}`} data-level={level}>
                            {formatNumber(shop.used[kind])}
                            {shop.limits[kind] === null ? '' : ` / ${formatNumber(shop.limits[kind])}`}
                          </span>
                        </TableCell>
                      );
                    })}
                    <TableCell className="text-center">
                      <span className="num font-medium" data-testid="usage-orders">{formatNumber(shop.orders30)}</span>
                      {orders ? <span className={`num block text-[11px] ${orders.tone}`}>{orders.text}</span> : null}
                    </TableCell>
                    <TableCell className="text-center">
                      <span className="num whitespace-nowrap font-medium">{formatMoney(shop.sales30, shop.currency, locale)}</span>
                      {sales ? <span className={`num block text-[11px] ${sales.tone}`}>{sales.text}</span> : null}
                    </TableCell>
                    <TableCell className="num text-center">{formatNumber(shop.cards)}</TableCell>
                    <TableCell className="text-center text-xs">
                      {shop.lastOrderAt ? (
                        <span className={idle(shop, now) ? 'text-red-700' : ''}>{formatDate(shop.lastOrderAt, locale)}</span>
                      ) : (
                        <span className="text-muted-foreground">{t('never')}</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <p className="hint-text">{t('legend')}</p>
    </div>
  );
}
