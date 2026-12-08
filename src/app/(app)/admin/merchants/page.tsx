import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDate, formatNumber } from '@/lib/format';
import { listMerchantsOverview } from '@/lib/repo';
import { Card, CardContent } from '@/components/ui/card';
import { LinkMaker } from '@/components/link-maker';
import { activateMerchantAction, ownerResetLinkAction, startTrialAction, stopMerchantAction } from '../actions';
import { getPlatformSetting } from '@/lib/repo';
import { ConfirmSubmit } from '@/components/confirm-submit';
import { listPlans } from '@/lib/billing/entitlements';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

export default async function AdminMerchantsPage({ searchParams }: { searchParams: Promise<{ activated?: string; stopped?: string; trial?: string }> }) {
  await requirePlatformAdmin();
  const t = await getTranslations('admin');
  const locale = await getLocale();
  const sp = await searchParams;

  const merchants = await listMerchantsOverview();
  const plans = await listPlans();
  const planName = (id: string | null) => plans.find((plan) => plan.id === id)?.name ?? id ?? '—';
  const now = Date.now();
  const defaultTrial = Number((await getPlatformSetting('trial_days')) ?? 0) || 14;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('merchants')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>
      {sp.activated === '1' ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{t('activated')}</p> : null}
      {sp.activated === 'failed' ? <p className="error-text">{t('activateFailed')}</p> : null}
      {sp.stopped ? <p className="rounded-lg border p-3 text-sm">{t('stopped')}</p> : null}
      {sp.trial ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{t('trialStarted')}</p> : null}

      <Card>
        <CardContent className="px-0 pt-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('merchantName')}</TableHead>
                <TableHead>{t('staffCount')}</TableHead>
                <TableHead>{t('customersCount')}</TableHead>
                <TableHead>{t('cardsCount')}</TableHead>
                <TableHead>{t('createdAt')}</TableHead>
                <TableHead>{t('subscription')}</TableHead>
                <TableHead>{t('ownerAccess')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {merchants.map((merchant) => (
                <TableRow key={merchant.id}>
                  <TableCell className="font-medium">
                    {merchant.name}
                    <span dir="ltr" className="ms-2 text-xs text-muted-foreground">
                      {merchant.currency}
                    </span>
                  </TableCell>
                  <TableCell className="num">{formatNumber(merchant.staff_count)}</TableCell>
                  <TableCell className="num">{formatNumber(merchant.customer_count)}</TableCell>
                  <TableCell className="num">{formatNumber(merchant.card_count)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatDate(merchant.created_at, locale)}
                  </TableCell>
                  <TableCell className="min-w-64 text-xs">
                    {(() => {
                      const status = merchant.sub_status;
                      const end = status === 'trialing' ? merchant.sub_trial_ends_at : merchant.sub_period_end;
                      const over = end ? new Date(end).getTime() < now : false;
                      const label =
                        status === 'pending' ? t('subPending') : status === 'canceled' ? t('subStopped') : status === 'trialing' ? t('subTrial') : over ? t('subEnded') : t('subPaid');
                      const tone = status === 'pending' ? 'text-amber-700' : status === 'canceled' || over ? 'text-red-700' : 'text-emerald-700';
                      return (
                        <p className={tone} data-testid="sub-state" data-status={status ?? ''}>
                          {status === 'pending' ? `${label} · ${t('wants', { plan: planName(merchant.sub_plan_id) })}` : `${planName(merchant.sub_plan_id)} · ${label}`}{' '}
                          {end && status !== 'pending' && status !== 'canceled' ? <span dir="ltr" className="num">{formatDate(end, locale)}</span> : null}
                        </p>
                      );
                    })()}
                    {plans
                      .filter((plan) => plan.branch_limit !== null && Number(merchant.branch_count) > Number(plan.branch_limit))
                      .map((plan) => plan.name).length > 0 ? (
                      <p className="mt-1 text-[11px] text-muted-foreground" data-testid="branch-warning">
                        {t('branchCount', { n: Number(merchant.branch_count) })}{' '}
                        {t('branchTooMany', {
                          plans: plans
                            .filter((plan) => plan.branch_limit !== null && Number(merchant.branch_count) > Number(plan.branch_limit))
                            .map((plan) => plan.name)
                            .join('، '),
                        })}
                      </p>
                    ) : null}
                    <form action={activateMerchantAction} className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <input type="hidden" name="merchant_id" value={merchant.id} />
                      <select name="plan_id" defaultValue={merchant.sub_plan_id ?? plans[0]?.id} className="h-8 rounded-md border bg-background px-2 text-xs" aria-label={t('plan')}>
                        {plans.map((plan) => (
                          <option key={plan.id} value={plan.id}>{plan.name} ({plan.price})</option>
                        ))}
                      </select>
                      <select name="months" defaultValue="1" className="h-8 rounded-md border bg-background px-2 text-xs" aria-label={t('months')}>
                        {[1, 3, 6, 12].map((n) => (
                          <option key={n} value={n}>{t('monthsN', { n })}</option>
                        ))}
                      </select>
                      <input name="amount" inputMode="decimal" dir="ltr" placeholder={t('amountPaid')} className="h-8 w-24 rounded-md border bg-background px-2 text-xs" />
                      <button type="submit" className="h-8 rounded-md bg-primary px-2.5 text-xs font-semibold text-primary-foreground">{t('activate')}</button>
                    </form>
                    {merchant.sub_status !== 'active' ? (
                      <form action={startTrialAction} className="mt-1 flex items-center gap-1.5">
                        <input type="hidden" name="merchant_id" value={merchant.id} />
                        <input type="hidden" name="plan_id" value={merchant.sub_plan_id ?? ''} />
                        <input name="days" type="number" min={1} max={90} dir="ltr" defaultValue={defaultTrial} aria-label={t('trialDays')} className="h-7 w-14 rounded-md border bg-background px-1.5 text-xs" />
                        <button type="submit" className="text-[11px] font-semibold text-primary hover:underline">{t('startTrial')}</button>
                      </form>
                    ) : null}
                    {merchant.sub_status === 'active' || merchant.sub_status === 'trialing' ? (
                      <form action={stopMerchantAction} className="mt-1">
                        <input type="hidden" name="merchant_id" value={merchant.id} />
                        <ConfirmSubmit
                          message={t('stopConfirm', { name: merchant.name })}
                          confirmLabel={t('stop')}
                          className="text-[11px] font-medium text-destructive hover:underline"
                        >
                          {t('stop')}
                        </ConfirmSubmit>
                      </form>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <LinkMaker
                      action={ownerResetLinkAction}
                      id={merchant.id}
                      label={t('ownerResetLink')}
                      note={t('ownerResetNote')}
                      copyLabel={t('copyLink')}
                      copiedLabel={t('copied')}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
