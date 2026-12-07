'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createBranchAction, createMerchantAction, type OnboardingState } from './actions';
import { COUNTRIES, CURRENCIES } from '@/lib/countries';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';

const selectClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

function ErrorBox({ code }: { code?: string | null }) {
  const tErrors = useTranslations('errors');
  const tBranches = useTranslations('branches');
  if (!code) return null;
  if (code.startsWith('errors.')) {
    return <p className="error-text">{tErrors(code.replace('errors.', '') as never)}</p>;
  }
  return <p className="error-text">{tBranches('name')}</p>;
}

export function MerchantForm({ defaultName, locale }: { defaultName: string; locale: string }) {
  const t = useTranslations('onboarding');
  const tAuth = useTranslations('auth');
  const [state, formAction] = useActionState<OnboardingState, FormData>(createMerchantAction, {});
  const [country, setCountry] = useState('SA');
  const [currency, setCurrency] = useState('SAR');

  return (
    <Card>
      <form action={formAction}>
        <CardContent className="space-y-4 pt-5">
          <div className="field">
            <Label htmlFor="name">{t('merchantName')}</Label>
            <Input
              id="name"
              name="name"
              required
              placeholder={locale === 'ar' ? 'مثال: مقهى الواحة' : 'e.g. Oasis Cafe'}
            />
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
            <Label htmlFor="full_name">{tAuth('yourName')}</Label>
            <Input id="full_name" name="full_name" defaultValue={defaultName} />
          </div>

          <ErrorBox code={state?.error} />
        </CardContent>
        <CardFooter>
          <SubmitButton className="w-full">{t('create')}</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}

export function BranchForm({ merchantName }: { merchantName: string }) {
  const t = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const [state, formAction] = useActionState<OnboardingState, FormData>(createBranchAction, {});

  return (
    <Card>
      <form action={formAction}>
        <CardContent className="space-y-4 pt-5">
          <p className="rounded-md bg-accent px-3 py-2 text-sm text-accent-foreground">{merchantName}</p>

          <div className="field">
            <Label htmlFor="branch-name">{t('branchName')}</Label>
            <Input id="branch-name" name="name" required />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="field">
              <Label htmlFor="branch-city">{t('branchCity')}</Label>
              <Input id="branch-city" name="city" />
            </div>
            <div className="field">
              <Label htmlFor="branch-phone">{t('branchPhone')}</Label>
              <Input id="branch-phone" name="phone" dir="ltr" />
            </div>
          </div>

          <div className="field">
            <Label htmlFor="branch-address">
              {t('branchAddress')} <span className="hint-text">({tCommon('optional')})</span>
            </Label>
            <Input id="branch-address" name="address" />
          </div>

          <ErrorBox code={state?.error} />
        </CardContent>
        <CardFooter>
          <SubmitButton className="w-full">{t('finish')}</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}
