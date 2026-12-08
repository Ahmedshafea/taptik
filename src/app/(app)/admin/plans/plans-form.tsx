'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';
import { savePlansAction, type PlansState } from '../actions';
import type { PlanAdminRow } from '@/lib/repo';

const EMPTY: PlansState = {};
/** Same keys as FEATURES in lib/billing/entitlements (that module is server-only). */
const PLAN_FEATURES = ['orders', 'daily_digest', 'loyalty', 'csv_export', 'wallet_messages'] as const;

const inputClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export function PlansForm({ plans, currencies }: { plans: PlanAdminRow[]; currencies: string[] }) {
  const t = useTranslations('admin');
  const tErrors = useTranslations('errors');
  const tFeature = useTranslations('billing.features');
  const [state, formAction] = useActionState<PlansState, FormData>(savePlansAction, EMPTY);

  const errorText = state.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : t(state.error.replace('admin.', '') as never)
    : null;

  return (
    <form action={formAction} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {state.ok ? <p className="text-xs text-primary">{t('planSaved')}</p> : <span />}
        <SubmitButton>{t('planSave')}</SubmitButton>
      </div>

      {errorText ? <p className="error-text">{errorText}</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {plans.map((plan) => (
          <Card key={plan.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2 text-base">
                <span>{plan.name}</span>
                <span className="num text-xs text-muted-foreground" dir="ltr">
                  {plan.id}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="field">
                <Label htmlFor={`plan_${plan.id}_name`}>{t('planName')}</Label>
                <Input id={`plan_${plan.id}_name`} name={`plan_${plan.id}_name`} defaultValue={plan.name} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                {currencies.map((currency) => (
                  <div className="field" key={currency}>
                    <Label htmlFor={`plan_${plan.id}_price_${currency}`}>{t('planPriceFor', { currency })}</Label>
                    <Input
                      id={`plan_${plan.id}_price_${currency}`}
                      name={`plan_${plan.id}_price_${currency}`}
                      dir="ltr"
                      inputMode="decimal"
                      defaultValue={plan.prices[currency] ?? ''}
                      placeholder={t('planSoon')}
                      className="num"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="field">
                  <Label htmlFor={`plan_${plan.id}_branch`}>{t('planBranch')}</Label>
                  <Input
                    id={`plan_${plan.id}_branch`}
                    name={`plan_${plan.id}_branch`}
                    dir="ltr"
                    inputMode="numeric"
                    defaultValue={plan.branch_limit ?? ''}
                    placeholder={t('planUnlimited')}
                    className="num"
                  />
                </div>
                <div className="field">
                  <Label htmlFor={`plan_${plan.id}_sort`}>{t('planSort')}</Label>
                  <Input
                    id={`plan_${plan.id}_sort`}
                    name={`plan_${plan.id}_sort`}
                    dir="ltr"
                    inputMode="numeric"
                    defaultValue={plan.sort_order}
                    className="num"
                  />
                </div>
              </div>

              <fieldset className="field">
                <legend className="text-sm font-medium">{t('planFeatures')}</legend>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {PLAN_FEATURES.map((feature) => (
                    <label key={feature} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                      <input
                        type="checkbox"
                        name={`plan_${plan.id}_features`}
                        value={feature}
                        defaultChecked={plan.features.includes(feature)}
                        className="h-4 w-4"
                      />
                      {tFeature(feature)}
                    </label>
                  ))}
                </div>
                <p className="hint-text">{t('planFeaturesHint')}</p>
              </fieldset>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name={`plan_${plan.id}_active`}
                  defaultChecked={plan.is_active}
                  className="h-4 w-4"
                />
                {t('planActive')}
              </label>
            </CardContent>
          </Card>
        ))}

        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="text-base">{t('planNew')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="hint-text">{t('planNewHint')}</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="field">
                <Label htmlFor="new_id">{t('planId')}</Label>
                <Input id="new_id" name="new_id" dir="ltr" placeholder="growth" />
              </div>
              <div className="field">
                <Label htmlFor="new_name">{t('planName')}</Label>
                <Input id="new_name" name="new_name" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {currencies.map((currency) => (
                <div className="field" key={currency}>
                  <Label htmlFor={`new_price_${currency}`}>{t('planPriceFor', { currency })}</Label>
                  <Input id={`new_price_${currency}`} name={`new_price_${currency}`} dir="ltr" inputMode="decimal" className="num" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="field">
                <Label htmlFor="new_branch">{t('planBranch')}</Label>
                <Input id="new_branch" name="new_branch" dir="ltr" inputMode="numeric" className="num" placeholder={t('planUnlimited')} />
              </div>
              <div className="field">
                <Label htmlFor="new_sort">{t('planSort')}</Label>
                <Input id="new_sort" name="new_sort" dir="ltr" inputMode="numeric" className="num" defaultValue={plans.length + 1} />
              </div>
            </div>
            <div className="field">
              <Label htmlFor="new_features">{t('planFeatures')}</Label>
              <Input id="new_features" name="new_features" dir="ltr" placeholder="loyalty" />
            </div>
          </CardContent>
        </Card>
      </div>

    </form>
  );
}
