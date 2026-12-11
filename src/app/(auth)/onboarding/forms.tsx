'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createMerchantAction, type OnboardingField, type OnboardingState } from './actions';
import { COUNTRIES, CURRENCIES } from '@/lib/countries';
import { phonePlaceholder } from '@/lib/phone';
import { cleanMenuSlug, tidyMenuSlugInput } from '@/lib/slug-text';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';

const selectClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

/** The message for one field, so a wrong phone reads next to the phone and nowhere else. */
function FieldError({ code, field, show }: { code?: string | null; field?: OnboardingField | null; show: OnboardingField }) {
  const tErrors = useTranslations('errors');
  if (!code || field !== show) return null;
  const key = code.startsWith('errors.') ? code.replace('errors.', '') : code;
  return (
    <p className="error-text" role="alert">
      {tErrors(key as never)}
    </p>
  );
}

export interface PlanChoice {
  id: string;
  name: string;
  prices: Record<string, number | null>;
  points: string[];
  trialDays: number;
  featured: boolean;
}

export function MerchantForm({
  defaultName,
  locale,
  plans,
  payOnline = false,
  initialPlan = null,
}: {
  defaultName: string;
  locale: string;
  plans: PlanChoice[];
  /** card payment is switched on: a plan with no trial is paid right after signing up */
  payOnline?: boolean;
  /** the plan picked on the pricing section; shown chosen, the list hidden until "change" */
  initialPlan?: string | null;
}) {
  const [state, formAction] = useActionState<OnboardingState, FormData>(createMerchantAction, {});
  // A rejected submit remounts the fields with what the owner had typed, so a
  // wrong phone never costs him his name, his link or his country.
  return (
    <Fields
      key={state.attempt ?? 0}
      state={state}
      formAction={formAction}
      defaultName={defaultName}
      locale={locale}
      plans={plans}
      payOnline={payOnline}
      initialPlan={initialPlan}
    />
  );
}

function Fields({
  state,
  formAction,
  defaultName,
  locale,
  plans,
  payOnline,
  initialPlan,
}: {
  state: OnboardingState;
  formAction: (formData: FormData) => void;
  defaultName: string;
  locale: string;
  plans: PlanChoice[];
  payOnline: boolean;
  initialPlan: string | null;
}) {
  const t = useTranslations('onboarding');
  const tAuth = useTranslations('auth');
  const sent = state.values;
  const [country, setCountry] = useState(sent?.country ?? 'EG');
  const [currency, setCurrency] = useState(sent?.currency ?? 'EGP');
  const [slug, setSlug] = useState(sent?.slug ?? '');
  const [planId, setPlanId] = useState(
    sent?.plan_id ?? initialPlan ?? plans.find((plan) => plan.featured)?.id ?? plans[0]?.id ?? 'menu'
  );
  // a plan picked on the pricing section is shown alone until the owner asks to change it
  const [showAll, setShowAll] = useState(!initialPlan);
  const trialDays = plans.find((plan) => plan.id === planId)?.trialDays ?? 0;

  return (
    <Card>
      {/* noValidate: the field messages are ours, in Arabic, next to the field that is wrong */}
      <form action={formAction} noValidate>
        <CardContent className="space-y-4 pt-5">
          <div className="field">
            <Label htmlFor="name">{t('merchantName')}</Label>
            <Input
              id="name"
              name="name"
              required
              defaultValue={sent?.name ?? ''}
              placeholder={locale === 'ar' ? 'مثال: مقهى الواحة' : 'e.g. Oasis Cafe'}
            />
            <FieldError code={state.error} field={state.field} show="name" />
          </div>

          <div className="field">
            <Label htmlFor="slug">{t('menuLink')}</Label>
            <div className="flex items-stretch overflow-hidden rounded-md border border-input" dir="ltr">
              <span className="flex items-center bg-muted px-2 text-xs text-muted-foreground">/m/</span>
              <input
                id="slug"
                name="slug"
                required
                maxLength={40}
                value={slug}
                // the field tidies itself with the same rule the server checks, so what is
                // on screen is never something the form would then refuse
                // tidy while typing, then settle on the exact rule when he leaves the field
                onChange={(event) => setSlug(tidyMenuSlugInput(event.target.value))}
                onBlur={(event) => setSlug(cleanMenuSlug(event.target.value))}
                placeholder="saber-cafe"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="h-9 min-w-0 flex-1 bg-background px-2 text-sm outline-none"
              />
            </div>
            <FieldError code={state.error} field={state.field} show="slug" />
            <p className="hint-text">{t('menuLinkHint')}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="field">
              <Label htmlFor="country">{t('country')}</Label>
              <select
                id="country"
                name="country"
                className={selectClass}
                value={country}
                onChange={(event) => {
                  const next = event.target.value;
                  setCountry(next);
                  const match = COUNTRIES.find((c) => c.code === next);
                  if (match) setCurrency(match.currency);
                }}
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {locale === 'ar' ? c.ar : c.en}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <Label htmlFor="currency">{t('currency')}</Label>
              <select
                id="currency"
                name="currency"
                className={selectClass}
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <Label htmlFor="phone">{t('phone')}</Label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              dir="ltr"
              inputMode="tel"
              autoComplete="tel"
              required
              defaultValue={sent?.phone ?? ''}
              placeholder={phonePlaceholder(country)}
            />
            <FieldError code={state.error} field={state.field} show="phone" />
            <p className="hint-text">{t('phoneHint')}</p>
          </div>

          <fieldset className="field" data-testid="plan-picker">
            <legend className="text-sm font-medium">{t('choosePlan')}</legend>
            <div className="grid gap-2">
              {plans.filter((plan) => showAll || plan.id === planId).map((plan) => {
                const price = plan.prices[currency];
                const chosen = plan.id === planId;
                return (
                  <label
                    key={plan.id}
                    data-plan={plan.id}
                    className={`cursor-pointer rounded-lg border p-3 text-sm transition ${chosen ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-accent'}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold">
                        <input type="radio" name="plan_id" value={plan.id} checked={chosen} onChange={() => setPlanId(plan.id)} className="h-4 w-4" />
                        {plan.name}
                        {plan.trialDays > 0 ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{t('trialBadge', { n: plan.trialDays })}</span>
                        ) : null}
                      </span>
                      <span className="text-xs font-semibold text-muted-foreground" dir="ltr">
                        {price ? `${price} ${currency} / ${t('month')}` : t('priceSoon')}
                      </span>
                    </span>
                    {chosen ? (
                      <ul className="mt-2 list-disc space-y-0.5 ps-9 text-xs text-muted-foreground">
                        {plan.points.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                    ) : null}
                  </label>
                );
              })}
            </div>
            {!showAll ? (
              <button type="button" onClick={() => setShowAll(true)} className="text-xs font-semibold text-primary underline underline-offset-2" data-testid="change-plan">
                {t('changePlan')}
              </button>
            ) : null}
            <FieldError code={state.error} field={state.field} show="plan" />
            <p className="hint-text" data-testid="signup-plan-note">
              {trialDays > 0 ? t('trialNote', { n: trialDays }) : payOnline ? t('payNote') : t('activationNote')}
            </p>
          </fieldset>

          <div className="field">
            <Label htmlFor="full_name">{tAuth('yourName')}</Label>
            <Input id="full_name" name="full_name" defaultValue={sent?.full_name ?? defaultName} />
          </div>

          <FieldError code={state.error} field={state.field} show="general" />
        </CardContent>
        <CardFooter>
          <SubmitButton className="w-full">{trialDays === 0 && payOnline ? t('createAndPay') : t('create')}</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}
