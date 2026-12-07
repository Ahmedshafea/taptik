'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';
import type { Merchant } from '@/lib/types';
import { saveSettingsAction, type SettingsState } from './actions';
import { MerchantFields } from './merchant-form';
import { AppearanceFields } from './appearance-form';

const EMPTY: SettingsState = {};

/** One form, one save: merchant details and menu look are saved together. */
export function SettingsForm({
  merchant,
  locale,
  effectiveColor,
}: {
  merchant: Merchant;
  locale: string;
  effectiveColor: string;
}) {
  const t = useTranslations('settings');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const [state, formAction] = useActionState<SettingsState, FormData>(saveSettingsAction, EMPTY);

  const errorText = state?.error
    ? state.error.startsWith('settings.')
      ? t(state.error.replace('settings.', '') as never)
      : tErrors(state.error.replace('errors.', '') as never)
    : null;

  return (
    <form action={formAction} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        {state?.ok ? <p className="text-xs text-primary">{tCommon('save')} ✓</p> : <span />}
        <SubmitButton>{tCommon('save')}</SubmitButton>
      </div>

      {errorText ? <p className="error-text">{errorText}</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('merchant')}</CardTitle>
          </CardHeader>
          <CardContent>
            <MerchantFields merchant={merchant} locale={locale} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('appearance')}</CardTitle>
          </CardHeader>
          <CardContent>
            <AppearanceFields merchant={merchant} effectiveColor={effectiveColor} />
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
