import { getLocale, getTranslations } from 'next-intl/server';
import { formatDateTime, formatMoney } from '@/lib/format';
import { REQUEST_METHODS, REQUEST_MONTHS, type PaymentRequest } from '@/lib/billing/requests';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cancelPaymentRequestAction, requestPaymentAction, submitPaymentAction } from './actions';

const input = 'h-10 rounded-md border bg-background px-3 text-sm';

/**
 * Paying by hand: ask for where to pay, get it privately, pay, send the transaction
 * number. One card that follows the request through its steps.
 */
export async function PayRequestCard({
  open,
  last,
  plans,
  planId,
  currency,
  timezone,
}: {
  open: PaymentRequest | null;
  last: PaymentRequest | null;
  plans: { id: string; label: string; price: number | null }[];
  planId: string | null;
  currency: string;
  timezone: string;
}) {
  const t = await getTranslations('billing.req');
  const locale = await getLocale();
  const priced = plans.filter((plan) => plan.price !== null);
  const planName = (id: string) => plans.find((plan) => plan.id === id)?.label ?? id;
  const money = (value: number, cur = currency) => formatMoney(value, cur, locale);

  if (open) {
    const steps = ['requested', 'details_sent', 'submitted'] as const;
    const at = steps.indexOf(open.status as (typeof steps)[number]);
    return (
      <Card className="border-primary" data-testid="pay-request" data-status={open.status}>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span>{t('title')}</span>
            <span dir="ltr" className="num rounded-md bg-muted px-2 py-0.5 text-xs font-semibold" data-testid="pay-reference">{open.reference}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <ol className="grid grid-cols-3 gap-2 text-[11px] font-semibold">
            {steps.map((step, index) => (
              <li key={step} className={`rounded-md border px-2 py-1.5 text-center ${index <= at ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground'}`}>
                {index + 1}. {t(`step.${step}`)}
              </li>
            ))}
          </ol>
          <p>
            {t('summary', { plan: planName(open.plan_id), months: open.months, method: t(`method.${open.method}`) })}:{' '}
            <span dir="ltr" className="num font-semibold">{money(open.amount, open.currency)}</span>
          </p>

          {open.status === 'requested' ? <p className="rounded-md bg-amber-50 p-3 text-amber-900">{t('waiting')}</p> : null}

          {open.status !== 'requested' && open.pay_details ? (
            <div className="space-y-2 rounded-lg border bg-muted/40 p-3" data-testid="pay-details-private">
              <p className="text-xs font-semibold text-muted-foreground">{t('payTo')}</p>
              <p className="select-all whitespace-pre-line font-semibold" dir="auto">{open.pay_details}</p>
              <p className="text-xs">{t('putReference', { ref: open.reference })}</p>
            </div>
          ) : null}

          {open.status === 'details_sent' ? (
            <form action={submitPaymentAction} className="space-y-2" data-testid="pay-submit">
              <input type="hidden" name="request_id" value={open.id} />
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium">{t('payerRef')}</span>
                <input name="payer_ref" required maxLength={120} dir="ltr" className={input} placeholder={t('payerRefPlaceholder')} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium">{t('payerNote')}</span>
                <input name="payer_note" maxLength={500} className={input} />
              </label>
              <Button type="submit">{t('submit')}</Button>
            </form>
          ) : null}

          {open.status === 'submitted' ? (
            <p className="rounded-md bg-sky-50 p-3 text-sky-900" data-testid="pay-submitted">
              {t('submitted', { ref: open.payer_ref ?? '' })}
            </p>
          ) : null}

          {open.status !== 'submitted' ? (
            <form action={cancelPaymentRequestAction}>
              <input type="hidden" name="request_id" value={open.id} />
              <button type="submit" className="text-xs text-muted-foreground underline-offset-2 hover:underline">{t('cancel')}</button>
            </form>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="pay-request" data-status="none">
      <CardHeader>
        <CardTitle className="text-base">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {last?.status === 'rejected' ? (
          <p className="rounded-md bg-red-50 p-3 text-red-900" data-testid="pay-rejected">
            {t('rejected', { ref: last.reference, reason: last.reject_reason ?? '' })}
          </p>
        ) : null}
        {last?.status === 'paid' && last.decided_at ? (
          <p className="rounded-md bg-emerald-50 p-3 text-emerald-900">{t('lastPaid', { ref: last.reference, when: formatDateTime(last.decided_at, locale, timezone) })}</p>
        ) : null}
        <p className="text-muted-foreground">{t('intro')}</p>
        {priced.length === 0 ? (
          <p className="text-muted-foreground">{t('noPrices')}</p>
        ) : (
          <form action={requestPaymentAction} className="grid gap-3 md:grid-cols-2" data-testid="pay-request-form">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium">{t('plan')}</span>
              <select name="plan_id" defaultValue={priced.some((plan) => plan.id === planId) ? planId ?? undefined : priced[0]!.id} className={input}>
                {priced.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.label} · {money(plan.price as number)} / {t('month')}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-xs font-medium">{t('months')}</legend>
              <div className="flex flex-wrap gap-1.5">
                {REQUEST_MONTHS.map((months) => (
                  <label key={months} className="cursor-pointer rounded-md border px-3 py-1.5 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:font-semibold">
                    <input type="radio" name="months" value={months} defaultChecked={months === 1} className="sr-only" />
                    {t('monthsN', { n: months })}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="md:col-span-2">
              <legend className="mb-1 text-xs font-medium">{t('how')}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {REQUEST_METHODS.map((method, index) => (
                  <label key={method} className="flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input type="radio" name="method" value={method} required defaultChecked={index === 0} className="mt-1" />
                    <span>
                      <span className="block font-semibold">{t(`method.${method}`)}</span>
                      <span className="text-xs text-muted-foreground">{t(`methodHint.${method}`)}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="hint-text md:col-span-2">{t('amountNote')}</p>
            <div className="md:col-span-2">
              <Button type="submit" data-testid="pay-request-send">{t('send')}</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
