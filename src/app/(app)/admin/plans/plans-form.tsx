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
const LIMITS = [
  { input: 'branch', key: 'branch_limit', label: 'planBranch' },
  { input: 'items', key: 'item_limit', label: 'planItems' },
  { input: 'tables', key: 'table_limit', label: 'planTables' },
  { input: 'staff', key: 'staff_limit', label: 'planStaff' },
  { input: 'customers', key: 'customer_limit', label: 'planCustomers' },
] as const;

type PlanValues = Partial<PlanAdminRow>;

/** The fields of one plan. Existing plans use the prefix plan_<id>_, the new one new_. */
function PlanFields({ prefix, plan, currencies, featuredValue }: { prefix: string; plan: PlanValues; currencies: string[]; featuredValue: string }) {
  const t = useTranslations('admin');
  const tFeature = useTranslations('billing.features');
  const id = (name: string) => `${prefix}${name}`;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <Label htmlFor={id('name')}>{t('planName')}</Label>
          <Input id={id('name')} name={id('name')} defaultValue={plan.name ?? ''} />
        </div>
        <div className="field">
          <Label htmlFor={id('name_en')}>{t('planNameEn')}</Label>
          <Input id={id('name_en')} name={id('name_en')} dir="ltr" defaultValue={plan.name_en ?? ''} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <Label htmlFor={id('tagline')}>{t('planTagline')}</Label>
          <Input id={id('tagline')} name={id('tagline')} defaultValue={plan.tagline ?? ''} placeholder={t('planTaglineHint')} />
        </div>
        <div className="field">
          <Label htmlFor={id('tagline_en')}>{t('planTaglineEn')}</Label>
          <Input id={id('tagline_en')} name={id('tagline_en')} dir="ltr" defaultValue={plan.tagline_en ?? ''} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {currencies.map((currency) => (
          <div className="field" key={currency}>
            <Label htmlFor={id(`price_${currency}`)}>{t('planPriceFor', { currency })}</Label>
            <Input
              id={id(`price_${currency}`)}
              name={id(`price_${currency}`)}
              dir="ltr"
              inputMode="decimal"
              defaultValue={plan.prices?.[currency] ?? ''}
              placeholder={t('planSoon')}
              className="num"
            />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <Label htmlFor={id('trial')}>{t('planTrial')}</Label>
          <Input id={id('trial')} name={id('trial')} type="number" min={0} max={90} dir="ltr" defaultValue={plan.trial_days ?? 0} className="num" />
          <p className="hint-text">{t('planTrialHint')}</p>
        </div>
        <div className="field">
          <Label htmlFor={id('sort')}>{t('planSort')}</Label>
          <Input id={id('sort')} name={id('sort')} dir="ltr" inputMode="numeric" defaultValue={plan.sort_order ?? 0} className="num" />
        </div>
      </div>

      <fieldset className="field">
        <legend className="text-sm font-medium">{t('planLimits')}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {LIMITS.map((limit) => (
            <label key={limit.input} className="field flex flex-col">
              <span className="text-xs text-muted-foreground">{t(limit.label)}</span>
              <Input
                name={id(limit.input)}
                dir="ltr"
                inputMode="numeric"
                defaultValue={plan[limit.key] ?? ''}
                placeholder={t('planUnlimited')}
                className="num"
              />
            </label>
          ))}
        </div>
        <p className="hint-text">{t('planLimitsHint')}</p>
      </fieldset>

      <fieldset className="field">
        <legend className="text-sm font-medium">{t('planFeatures')}</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {PLAN_FEATURES.map((feature) => (
            <label key={feature} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
              <input
                type="checkbox"
                name={id('features')}
                value={feature}
                defaultChecked={plan.features?.includes(feature) ?? false}
                className="h-4 w-4"
              />
              {tFeature(feature)}
            </label>
          ))}
        </div>
        <p className="hint-text">{t('planFeaturesHint')}</p>
      </fieldset>

      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="featured" value={featuredValue} defaultChecked={plan.is_featured ?? false} className="h-4 w-4" />
          {t('planFeatured')}
        </label>
        {prefix !== 'new_' ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={id('active')} defaultChecked={plan.is_active ?? true} className="h-4 w-4" />
            {t('planActive')}
          </label>
        ) : null}
      </div>
    </div>
  );
}

export function PlansForm({ plans, currencies }: { plans: PlanAdminRow[]; currencies: string[] }) {
  const t = useTranslations('admin');
  const tErrors = useTranslations('errors');
  const [state, formAction] = useActionState<PlansState, FormData>(savePlansAction, EMPTY);

  const errorText = state.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : t(state.error.replace('admin.', '') as never)
    : null;

  return (
    <form action={formAction} className="space-y-4" data-testid="plans-form">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {state.ok ? <p className="text-xs text-primary">{t('planSaved')}</p> : <span />}
        <SubmitButton>{t('planSave')}</SubmitButton>
      </div>

      {errorText ? <p className="error-text">{errorText}</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {plans.map((plan) => (
          <Card key={plan.id} data-plan={plan.id} className={plan.is_active ? '' : 'opacity-70'}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2 text-base">
                <span>{plan.name}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {t('planSubscribers', { n: plan.subscribers })} · <span dir="ltr" className="num">{plan.id}</span>
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PlanFields prefix={`plan_${plan.id}_`} plan={plan} currencies={currencies} featuredValue={plan.id} />
            </CardContent>
          </Card>
        ))}

        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="text-base">{t('planNew')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="hint-text">{t('planNewHint')}</p>
            <div className="field">
              <Label htmlFor="new_id">{t('planId')}</Label>
              <Input id="new_id" name="new_id" dir="ltr" placeholder="growth" />
            </div>
            <PlanFields prefix="new_" plan={{ sort_order: plans.length + 1 }} currencies={currencies} featuredValue="__new" />
          </CardContent>
        </Card>
      </div>

      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input type="radio" name="featured" value="" defaultChecked={!plans.some((plan) => plan.is_featured)} className="h-4 w-4" />
        {t('planNoFeatured')}
      </label>

      <div className="flex justify-end">
        <SubmitButton>{t('planSave')}</SubmitButton>
      </div>
    </form>
  );
}
