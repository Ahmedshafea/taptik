import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { all } from '@/lib/db';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { listMerchantsOverview, listPlansAdmin, supportCounts } from '@/lib/repo';
import { countOpenRequests } from '@/lib/billing/requests';
import { planLabel } from '@/lib/billing/entitlements';
import { getBillingConfig } from '@/lib/platform-config';
import { PLAN_CURRENCIES } from '@/lib/plan-currencies';
import { shopState, type ShopState } from '@/lib/shop-state';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { adminTrialAction } from './merchants/actions';
import { adminGrantDays } from '@/lib/billing/trial';

export const dynamic = 'force-dynamic';

const DAY = 86_400_000;

/** The console's home: the numbers that matter and the shops waiting on the admin. */
export default async function AdminHomePage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { staff } = await requirePlatformAdmin();
  const sp = await searchParams;
  const t = await getTranslations('admin');
  const locale = await getLocale();
  const now = Date.now();
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

  const full = staff.admin_role === 'full';
  const [merchants, plans, rules, revenue, desk] = await Promise.all([
    listMerchantsOverview(),
    listPlansAdmin([...PLAN_CURRENCIES]),
    getBillingConfig(),
    all<{ currency: string; total: number; n: number }>(
      `select currency, sum(amount_cents) / 100.0 as total, count(*) as n from payments
        where status = 'paid' and coalesce(paid_at, created_at) >= ? group by currency order by currency`,
      [monthStart]
    ),
    supportCounts(),
  ]);
  const payQueue = await countOpenRequests();
  const shops = merchants.map((merchant) => ({ merchant, state: shopState(merchant, rules.graceDays, now) }));
  const count = (state: ShopState) => shops.filter((shop) => shop.state === state).length;
  const newThisMonth = merchants.filter((merchant) => merchant.created_at >= monthStart).length;
  const planName = (id: string | null) => {
    const plan = plans.find((row) => row.id === id);
    return plan ? planLabel(plan, locale) : id ?? '—';
  };
  // the quick "start a trial" button offers the platform trial length
  const trialDefault = adminGrantDays(rules.trialDays);
  const endOf = (shop: (typeof shops)[number]) =>
    shop.merchant.sub_status === 'trialing' ? shop.merchant.sub_trial_ends_at : shop.merchant.sub_period_end;

  const pending = shops.filter((shop) => shop.state === 'pending');
  const endingSoon = shops.filter((shop) => {
    const end = endOf(shop);
    return (shop.state === 'trial' || shop.state === 'active') && end && new Date(end).getTime() - now <= 3 * DAY;
  });
  const overdue = shops.filter((shop) => shop.state === 'grace' || shop.state === 'ended');

  const stats = [
    { key: 'active', value: count('active'), href: '/admin-console/merchants?state=active', tone: 'text-emerald-700' },
    { key: 'trial', value: count('trial'), href: '/admin-console/trial', tone: 'text-sky-700' },
    { key: 'pending', value: count('pending'), href: '/admin-console/merchants?state=pending', tone: 'text-amber-700' },
    { key: 'overdue', value: overdue.length, href: '/admin-console/merchants?state=grace', tone: 'text-red-700' },
  ];

  const Row = ({ shop, note, trial }: { shop: (typeof shops)[number]; note: string; trial?: boolean }) => (
    <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5" data-todo={shop.merchant.id}>
      <span className="min-w-0">
        <Link href={`/admin-console/merchants/${shop.merchant.id}`} className="font-medium hover:underline">{shop.merchant.name}</Link>
        <span className="block text-xs text-muted-foreground">{planName(shop.merchant.sub_plan_id)} · {note}</span>
      </span>
      <span className="flex gap-1.5">
        {trial ? (
          <form action={adminTrialAction}>
            <input type="hidden" name="merchant_id" value={shop.merchant.id} />
            <input type="hidden" name="days" value={trialDefault} />
            <input type="hidden" name="plan_id" value={shop.merchant.sub_plan_id ?? ''} />
            <button type="submit" className="h-8 rounded-md border px-2.5 text-xs font-medium hover:bg-muted">{t('quickTrial', { n: trialDefault })}</button>
          </form>
        ) : null}
        <Link href={`/admin-console/merchants/${shop.merchant.id}`} className="grid h-8 place-items-center rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground">
          {t('open')}
        </Link>
      </span>
    </li>
  );

  return (
    <div className="space-y-5" data-testid="admin-home">
      <div>
        <h1 className="page-title">{t('homeTitle')}</h1>
        <p className="page-subtitle">{t('homeSubtitle')}</p>
      </div>
      {sp.denied ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t('fullOnly')}</p> : null}
      {payQueue.toSend > 0 || payQueue.toConfirm > 0 ? (
        <Link href="/admin-console/pay-requests" className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 hover:border-emerald-300" data-testid="pay-banner">
          {payQueue.toSend > 0 ? <span>{t('payReq.toSendN', { n: payQueue.toSend })}</span> : null}
          {payQueue.toConfirm > 0 ? <span className="font-semibold">{t('payReq.toConfirmN', { n: payQueue.toConfirm })}</span> : null}
        </Link>
      ) : null}
      {desk.waiting > 0 || desk.escalated > 0 ? (
        <Link
          href={desk.escalated > 0 && full ? '/admin-console/support?f=escalated' : '/admin-console/support'}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 hover:border-sky-300"
          data-testid="desk-banner"
        >
          {desk.waiting > 0 ? <span>{t('sup.waitingN', { n: desk.waiting })}</span> : null}
          {desk.escalated > 0 ? <span className="font-semibold text-amber-800">{t('sup.escalatedN', { n: desk.escalated })}</span> : null}
        </Link>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.key} href={stat.href} className="rounded-xl border bg-card p-4 hover:border-primary/50" data-stat={stat.key}>
            <p className="text-xs text-muted-foreground">{t(`stat.${stat.key}`)}</p>
            <p className={`num mt-1 text-3xl font-bold ${stat.tone}`}>{formatNumber(stat.value)}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border bg-card p-4" data-stat="revenue">
          <p className="text-xs text-muted-foreground">{t('stat.revenue')}</p>
          {revenue.length === 0 ? (
            <p className="num mt-1 text-2xl font-bold">0</p>
          ) : (
            revenue.map((row) => (
              <p key={row.currency} className="num mt-1 text-2xl font-bold">
                {formatMoney(Number(row.total), row.currency)}{' '}
                <span className="text-xs font-normal text-muted-foreground">{t('paymentsN', { n: Number(row.n) })}</span>
              </p>
            ))
          )}
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">{t('stat.new')}</p>
          <p className="num mt-1 text-2xl font-bold">{formatNumber(newThisMonth)}</p>
          <p className="text-xs text-muted-foreground">{t('stat.total', { n: merchants.length })}</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('todoTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {pending.length + endingSoon.length + overdue.length === 0 ? <p className="text-sm text-muted-foreground">{t('todoEmpty')}</p> : null}
          {pending.length > 0 ? (
            <section>
              <p className="mb-1.5 text-sm font-semibold text-amber-800">{t('todoPending', { n: pending.length })}</p>
              <ul className="divide-y rounded-lg border" data-testid="todo-pending">
                {pending.slice(0, 10).map((shop) => (
                  <Row key={shop.merchant.id} shop={shop} note={t('signedUpOn', { date: formatDate(shop.merchant.created_at, locale) })} trial={full} />
                ))}
              </ul>
            </section>
          ) : null}
          {endingSoon.length > 0 ? (
            <section>
              <p className="mb-1.5 text-sm font-semibold text-sky-800">{t('todoEnding', { n: endingSoon.length })}</p>
              <ul className="divide-y rounded-lg border">
                {endingSoon.map((shop) => (
                  <Row key={shop.merchant.id} shop={shop} note={`${t(`shopState.${shop.state}`)} · ${formatDate(endOf(shop) ?? '', locale)}`} />
                ))}
              </ul>
            </section>
          ) : null}
          {overdue.length > 0 ? (
            <section>
              <p className="mb-1.5 text-sm font-semibold text-red-800">{t('todoOverdue', { n: overdue.length })}</p>
              <ul className="divide-y rounded-lg border">
                {overdue.slice(0, 10).map((shop) => (
                  <Row key={shop.merchant.id} shop={shop} note={`${t(`shopState.${shop.state}`)} · ${formatDate(endOf(shop) ?? '', locale)}`} />
                ))}
              </ul>
            </section>
          ) : null}
        </CardContent>
      </Card>

      {staff.admin_role === 'full' ? null : <p className="hint-text">{t('supportNote')}</p>}
    </div>
  );
}
