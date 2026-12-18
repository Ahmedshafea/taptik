'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';
import { savePlansAction, type PlansState } from '../actions';
import type { PlanAdminRow } from '@/lib/repo';
import { resolveTrial, type PlatformTrial, type TrialDecision } from '@/lib/billing/trial';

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

type TAdmin = ReturnType<typeof useTranslations<'admin'>>;

/** The trial in words for one plan, from the same rule the sign-up uses. */
function trialWords(decision: TrialDecision, t: TAdmin): string {
  if (decision.days > 0) return t('trialDaysN', { n: decision.days });
  return decision.source === 'off' ? t('trialOffShort') : t('trialNoneShort');
}

/** The fields of one plan. Existing plans use the prefix plan_<id>_, the new one new_. */
function PlanFields({ prefix, plan, currencies, featuredValue, platform }: { prefix: string; plan: PlanValues; currencies: string[]; featuredValue: string; platform: PlatformTrial }) {
  const t = useTranslations('admin');
  const trial = resolveTrial(platform, plan.trial_days ?? null);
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
        {currencies.map((currency) => (
          <div className="field" key={`intro_${currency}`}>
            <Label htmlFor={id(`intro_price_${currency}`)}>{t('planIntroPrice', { currency })}</Label>
            <Input
              id={id(`intro_price_${currency}`)}
              name={id(`intro_price_${currency}`)}
              dir="ltr"
              inputMode="decimal"
              defaultValue={plan.intro_prices?.[currency] ?? ''}
              placeholder={t('planNoIntro')}
              className="num"
            />
          </div>
        ))}
        <div className="field">
          <Label htmlFor={id('intro_months')}>{t('planIntroMonths')}</Label>
          <Input
            id={id('intro_months')}
            name={id('intro_months')}
            dir="ltr"
            inputMode="numeric"
            defaultValue={plan.intro_months ? String(plan.intro_months) : ''}
            placeholder="0"
            className="num"
          />
        </div>
      </div>
      <p className="hint-text">{t('planIntroHint')}</p>

      <div className="grid grid-cols-2 gap-3">
        <div className="field flex flex-col">
          <span className="text-sm font-medium">{t('planTrial')}</span>
          {/* the trial is set on its own page; kept here as it is */}
          <input type="hidden" name={id('trial')} value={plan.trial_days ?? ''} />
          <p className="flex h-9 items-center text-sm">
            {trialWords(trial, t)}
            <a href="/admin-console/trial" className="ms-2 text-xs text-primary hover:underline">{t('trialChange')}</a>
          </p>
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

export function PlansForm({ plans, currencies, platform }: { plans: PlanAdminRow[]; currencies: string[]; platform: PlatformTrial }) {
  const t = useTranslations('admin');
  const tFeature = useTranslations('billing.features');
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
            <CardHeader className="pb-3">
              <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                <span className="flex items-center gap-2">
                  {plan.name}
                  {plan.is_featured ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{t('planFeatured')}</span> : null}
                  {plan.is_active ? null : <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t('planHidden')}</span>}
                </span>
                <span className="text-xs font-normal text-muted-foreground">{t('planSubscribers', { n: plan.subscribers })}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                {currencies.map((currency) => (
                  <span key={currency} className="num">
                    <span className="text-lg font-bold">{plan.prices[currency] ?? '—'}</span> <span className="text-xs text-muted-foreground">{currency}</span>
                  </span>
                ))}
                <span className="text-xs text-muted-foreground">
                  {trialWords(resolveTrial(platform, plan.trial_days ?? null), t)}
                </span>
              </div>
              <p className="flex flex-wrap gap-1">
                {plan.features.length === 0 ? <span className="text-xs text-muted-foreground">{t('planMenuOnly')}</span> : null}
                {plan.features.map((feature) => (
                  <span key={feature} className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{tFeature(feature as never)}</span>
                ))}
              </p>
              <details className="group rounded-lg border" data-edit={plan.id}>
                <summary className="cursor-pointer list-none px-3 py-2 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
                  {t('planEdit')}
                </summary>
                <div className="border-t p-3">
                  <PlanFields prefix={`plan_${plan.id}_`} plan={plan} currencies={currencies} featuredValue={plan.id} platform={platform} />
                </div>
              </details>
            </CardContent>
          </Card>
        ))}

        <Card className="border-dashed">
          <details>
          <summary className="cursor-pointer list-none p-5 text-base font-semibold text-primary [&::-webkit-details-marker]:hidden">+ {t('planNew')}</summary>
          <CardContent className="space-y-3">
            <p className="hint-text">{t('planNewHint')}</p>
            <div className="field">
              <Label htmlFor="new_id">{t('planId')}</Label>
              <Input id="new_id" name="new_id" dir="ltr" placeholder="growth" />
            </div>
            <PlanFields prefix="new_" plan={{ sort_order: plans.length + 1 }} currencies={currencies} featuredValue="__new" platform={platform} />
          </CardContent>
          </details>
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
