'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createMerchantAction, type OnboardingState } from './actions';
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
  const [slug, setSlug] = useState('');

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

          <div className="field">
            <Label htmlFor="slug">{t('menuLink')}</Label>
            <div className="flex items-stretch overflow-hidden rounded-md border border-input" dir="ltr">
              <span className="flex items-center bg-muted px-2 text-xs text-muted-foreground">/m/</span>
              <input
                id="slug"
                name="slug"
                required
                minLength={3}
                maxLength={40}
                pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]"
                value={slug}
                onChange={(event) => setSlug(event.target.value.toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, ''))}
                placeholder="saber-cafe"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="h-9 min-w-0 flex-1 bg-background px-2 text-sm outline-none"
              />
            </div>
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
