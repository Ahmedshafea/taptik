import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { listPlans, planLabel as planName } from '@/lib/billing/entitlements';
import { getBillingConfig } from '@/lib/platform-config';
import { whatsappNumber } from '@/lib/whatsapp';
import { planPoints } from '@/lib/plan-points';
import { getPlatformSetting, planPriceMap } from '@/lib/repo';
import { billingSummary, upgradeQuote } from '@/lib/billing/service';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { changePlanAction, payNowAction } from './actions';
import { SettingsTabs } from '../settings/tabs';

export const dynamic = 'force-dynamic';

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { staff, merchant } = await requireRole(['owner']);
  const t = await getTranslations('billing');
  const locale = await getLocale();
  const isOwner = staff.role === 'owner';

  const { sub, ent, payments, pending, cfg } = await billingSummary(merchant.id);
  const plans = await listPlans();
  const planLabel = (id: string, fallback: string) => {
    const plan = plans.find((row) => row.id === id);
    return plan ? planName(plan, locale) : fallback;
  };
  const rules = await getBillingConfig();
  const pointsByPlan = new Map(await Promise.all(plans.map(async (plan) => [plan.id, await planPoints(plan)] as const)));
  const planPrices = await planPriceMap(merchant.currency);
  const priceOf = (planId: string) => planPrices.get(planId) ?? null;
  const currentPlan = plans.find((plan) => plan.id === ent.planId) ?? null;
  // 0 means "no price in this shop's currency yet", never a real amount.
  const storedPrice = sub && Number(sub.price_per_month) > 0 ? Number(sub.price_per_month) : null;
  // A shop that subscribed earlier can pay less than the plan's price today.
  // When that happens the screen says it in words instead of showing two prices.
  const currentPlanPrice = currentPlan ? priceOf(currentPlan.id) : null;
  // a dearer plan in the middle of a paid month: what moving now costs (only the difference for the days left)
  const quotes = new Map(
    sub && cfg.mode === 'live' && isOwner
      ? plans.flatMap((plan) => {
          const price = priceOf(plan.id);
          const quote = price !== null && plan.id !== ent.planId ? upgradeQuote(sub, price) : null;
          return quote ? [[plan.id, quote] as const] : [];
        })
      : []
  );
  const priceDiffers = Boolean(currentPlan && storedPrice !== null && currentPlanPrice !== null && currentPlanPrice !== storedPrice);
  const whatsapp = whatsappNumber(await getPlatformSetting('support_whatsapp'));
  const days = Math.max(0, Math.ceil(ent.msLeft / 86_400_000));
  const graceDays = Math.max(0, Math.ceil(ent.graceMsLeft / 86_400_000));

  // Paymob sends the owner back here with the outcome in the address (success, data.message)
  const paymobReturn = sp.success === 'true' || sp.success === 'false' ? sp.success === 'true' : null;
  const declineReason = paymobReturn === false ? declineKey(`${sp['data.message'] ?? ''} ${sp.txn_response_code ?? ''}`) : null;
  const banner =
    paymobReturn === false
      ? { ok: false, text: `${t('payFailed')} ${t(`declines.${declineReason}` as never)} ${t('payFailedNext')}` }
      : paymobReturn === true
        ? { ok: true, text: ent.state === 'active' || ent.state === 'trial' ? t('msgs.paid') : t('payProcessing') }
        : sp.msg
          ? { ok: ['changed', 'paid'].includes(sp.msg), text: t.has(`msgs.${sp.msg}` as never) ? t(`msgs.${sp.msg}` as never) : t('msgs.unknown') }
          : null;

  const stateTone = ent.state === 'blocked' ? 'destructive' : ent.state === 'grace' || ent.state === 'pending' ? 'warning' : 'success';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <SettingsTabs />

      <div
        data-testid="billing-mode"
        data-mode={cfg.mode}
        className={`rounded-lg border p-3 text-sm leading-relaxed ${cfg.mode === 'test' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}
      >
        {cfg.mode === 'test' ? (
          <>
            {t('manualMode')}{' '}
            {whatsapp ? (
              <a
                data-testid="billing-whatsapp"
                href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(t('whatsappText', { shop: merchant.name }))}`}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline underline-offset-2"
              >
                {t('whatsappCta')} <span dir="ltr">+{whatsapp}</span>
              </a>
            ) : (
              t('whatsappSoon')
            )}
          </>
        ) : (
          t('liveMode', { mode: t(`renewal.${cfg.billingMode}` as never) })
        )}
        {cfg.mode === 'test' && (rules.payInstapay || rules.payVodafone || rules.payBank) ? (
          <ul data-testid="pay-details" className="mt-2 space-y-1 border-t border-amber-200 pt-2">
            {rules.payInstapay ? (
              <li>
                {t('payInstapay')}: <span dir="ltr" className="num font-semibold select-all">{rules.payInstapay}</span>
              </li>
            ) : null}
            {rules.payVodafone ? (
              <li>
                {t('payVodafone')}: <span dir="ltr" className="num font-semibold select-all">{rules.payVodafone}</span>
              </li>
            ) : null}
            {rules.payBank ? (
              <li className="whitespace-pre-line">
                {t('payBank')}: <span className="font-semibold select-all">{rules.payBank}</span>
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>

      {banner ? (
        <div data-testid="billing-banner" className={`rounded-lg border p-3 text-sm ${banner.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'}`}>
          {banner.text}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            {t('current')}: <span data-testid="plan-name">{ent.planId && ent.state === 'pending' ? t('requested', { plan: planLabel(ent.planId, ent.planName ?? '—') }) : ent.planId ? planLabel(ent.planId, ent.planName ?? '—') : '—'}</span>
            <Badge variant={stateTone} data-testid="access-state" data-state={ent.state}>{t(`state.${ent.state}` as never)}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {ent.state === 'pending' ? (
            <p data-testid="pending-note" className="rounded-md bg-amber-50 p-2 text-amber-900">
              {cfg.mode === 'live' ? t('pendingNotePay') : t('pendingNote')}
            </p>
          ) : null}
          {ent.endsAt ? (
          <p>
            {ent.state === 'trial' ? t('trialEnds') : t('renewsOn')}:{' '}
            <span data-testid="period-end" dir="ltr" className="num font-medium">{ent.endsAt ? formatDate(ent.endsAt, locale, merchant.timezone) : '—'}</span>
            {ent.state === 'trial' || ent.state === 'active' ? <span className="text-muted-foreground"> · {t('daysLeft', { n: days })}</span> : null}
          </p>
          ) : null}
          {/* a stored price matters only once something was paid at it */}
          {sub && (ent.state === 'active' || ent.state === 'grace') ? (
            <div className="space-y-0.5 text-xs" data-testid="price-summary">
              <p className="text-muted-foreground">
                {t('yourPrice')}:{' '}
                {storedPrice === null ? (
                  <span className="font-medium">{t('priceSoon')}</span>
                ) : (
                  <>
                    <span dir="ltr" className="num font-medium">{formatMoney(storedPrice, merchant.currency)}</span> / {t('month')}
                  </>
                )}
              </p>
              {priceDiffers && currentPlan && currentPlanPrice !== null && storedPrice !== null ? (
                <p className="text-muted-foreground">
                  {t('planPriceNow', { price: formatMoney(currentPlanPrice, merchant.currency) })}
                </p>
              ) : null}
            </div>
          ) : null}
          {ent.state === 'grace' ? (
            <p data-testid="grace-note" className="rounded-md bg-amber-50 p-2 text-amber-900">{t('graceNote', { n: graceDays })}</p>
          ) : null}
          {ent.state === 'blocked' ? (
            <p data-testid="blocked-note" className="rounded-md bg-red-50 p-2 text-red-900">{ent.menuOpen ? t('blockedNoteMenu') : t('blockedNote')}</p>
          ) : null}
          {sub?.card_masked ? (
            <p className="text-xs text-muted-foreground">{t('savedCard')}: <span dir="ltr">{sub.card_brand} {sub.card_masked}</span></p>
          ) : null}
          {pending?.payment_url && cfg.mode === 'live' ? (
            <p>
              <a data-testid="pending-pay" href={pending.payment_url} className="inline-block rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground">
                {t('payPending', { amount: formatMoney(pending.amount_cents / 100, pending.currency) })}
              </a>
            </p>
          ) : isOwner && cfg.mode === 'live' ? (
            // no pay button until online payment is switched on
            <form action={payNowAction}>
              <Button type="submit" size="sm" data-testid="pay-now">{t('payNow')}</Button>
            </form>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        {plans.map((plan) => {
          // a shop waiting for activation has no plan yet
          const current = ent.state !== 'pending' && plan.id === ent.planId;
          return (
            <Card key={plan.id} data-plan={plan.id} className={current ? 'border-primary' : ''}>
              <CardHeader>
                <CardTitle className="text-base">{planLabel(plan.id, plan.name)}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="num text-xl font-semibold">
                  {priceOf(plan.id) === null ? (
                    <span className="text-sm font-normal text-muted-foreground">{t('priceSoon')}</span>
                  ) : (
                    <>
                      {formatMoney(priceOf(plan.id) as number, merchant.currency)}{' '}
                      <span className="text-xs font-normal text-muted-foreground">/ {t('month')}</span>
                    </>
                  )}
                </p>
                {current && ent.state !== 'pending' && storedPrice !== null && priceOf(plan.id) !== null && Number(priceOf(plan.id)) !== storedPrice ? (
                  <p className="text-[11px] text-muted-foreground" data-testid="stored-price">
                    {t('yourPrice')}: <span dir="ltr" className="num">{formatMoney(storedPrice, merchant.currency)}</span>
                  </p>
                ) : null}
                <ul className="list-disc space-y-0.5 ps-5 text-xs text-muted-foreground" data-testid="plan-points">
                  {(pointsByPlan.get(plan.id) ?? []).map((point) => <li key={point}>{point}</li>)}
                </ul>
                {current ? (
                  <Badge variant="secondary">{t('yourPlan')}</Badge>
                ) : isOwner && cfg.mode === 'live' ? (
                  <form action={changePlanAction} className="space-y-1.5">
                    <input type="hidden" name="plan_id" value={plan.id} />
                    {quotes.get(plan.id) ? (
                      <p className="rounded-md bg-primary/5 p-2 text-[11px] leading-5" data-testid={`upgrade-quote-${plan.id}`}>
                        {t('upgradeQuote', {
                          amount: formatMoney(quotes.get(plan.id)!.amount, merchant.currency),
                          days: quotes.get(plan.id)!.daysLeft,
                        })}{' '}
                        {t('upgradeRenewal', {
                          price: formatMoney(quotes.get(plan.id)!.toPrice, merchant.currency),
                          date: formatDate(quotes.get(plan.id)!.periodEnd, locale, merchant.timezone),
                        })}
                      </p>
                    ) : null}
                    <Button type="submit" size="sm" variant="outline" data-testid={`change-${plan.id}`}>
                      {quotes.get(plan.id) && quotes.get(plan.id)!.amount >= 1
                        ? t('upgradeAndPay', { amount: formatMoney(quotes.get(plan.id)!.amount, merchant.currency) })
                        : t('changePlan')}
                    </Button>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('history')}</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? <p className="text-sm text-muted-foreground">{t('noPayments')}</p> : null}
          {payments.length > 0 ? (
            <div className="overflow-x-auto">
              <table data-testid="payment-history" className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-1 text-start">{t('date')}</th>
                    <th className="py-1 text-start">{t('plan')}</th>
                    <th className="py-1 text-start">{t('amount')}</th>
                    <th className="py-1 text-start">{t('status')}</th>
                    <th className="py-1 text-start">{t('ref')}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} data-payment={p.status} className="border-b last:border-0">
                      <td className="num py-1.5">{formatDateTime(p.paid_at ?? p.created_at, locale, merchant.timezone)}</td>
                      <td className="py-1.5">
                        {planLabel(p.plan_id, p.plan_id)}
                        {p.kind === 'upgrade' ? <span className="ms-1 text-[11px] text-muted-foreground">{t('upgradeTag')}</span> : null}
                      </td>
                      <td className="num py-1.5">{formatMoney(p.amount_cents / 100, p.currency)}</td>
                      <td className="py-1.5">
                        <Badge variant={p.status === 'paid' ? 'success' : p.status === 'failed' ? 'destructive' : 'secondary'}>{t(`pay.${p.status}` as never)}</Badge>
                        {p.provider === 'test' ? <span className="ms-1 text-[11px] text-muted-foreground">{t('testTag')}</span> : null}
                      </td>
                      <td dir="ltr" className="num py-1.5 text-[11px] text-muted-foreground">{p.invoice_no ? `#${p.invoice_no}` : p.provider_txn_id ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

/** Paymob's decline text (English, free form) to one of our plain reasons. */
function declineKey(raw: string): 'funds' | 'expired' | 'auth' | 'bank' | 'other' {
  const text = raw.toLowerCase();
  if (/insufficient|funds/.test(text)) return 'funds';
  if (/expire/.test(text)) return 'expired';
  if (/3d|secure|authenticat|otp/.test(text)) return 'auth';
  if (/declin|do not honou?r|not permitted|restricted|invalid card|refused|reject/.test(text)) return 'bank';
  return 'other';
}
