'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { SubmitButton } from '@/components/submit-button';
import type { Merchant } from '@/lib/types';
import { updateAppearanceAction, updateMerchantAction, type SettingsState } from './actions';
import { MerchantFields } from './merchant-form';
import { AppearanceFields } from './appearance-form';

const EMPTY: SettingsState = {};

function useErrorText(state: SettingsState) {
  const t = useTranslations('settings');
  const tErrors = useTranslations('errors');
  if (!state?.error) return null;
  return state.error.startsWith('settings.') ? t(state.error.replace('settings.', '') as never) : tErrors(state.error.replace('errors.', '') as never);
}

/** The shop's own details (name, country, currency, phone, time zone), saved on their own. */
export function MerchantDetailsForm({ merchant, locale, nameEn = '' }: { merchant: Merchant; locale: string; nameEn?: string }) {
  const tCommon = useTranslations('common');
  const [state, formAction] = useActionState<SettingsState, FormData>(updateMerchantAction, EMPTY);
  const error = useErrorText(state);
  return (
    <form action={formAction} className="space-y-4" data-testid="merchant-form">
      <MerchantFields merchant={merchant} locale={locale} nameEn={nameEn} />
      {error ? <p className="error-text">{error}</p> : null}
      <div className="flex items-center justify-end gap-3">
        {state?.ok ? <p className="text-xs text-primary">{tCommon('save')} ✓</p> : null}
        <SubmitButton>{tCommon('save')}</SubmitButton>
      </div>
    </form>
  );
}

/** The guests' menu colour and dark or light mode, saved on their own. */
export function MenuColorForm({ merchant, effectiveColor }: { merchant: Merchant; effectiveColor: string }) {
  const tCommon = useTranslations('common');
  const [state, formAction] = useActionState<SettingsState, FormData>(updateAppearanceAction, EMPTY);
  const error = useErrorText(state);
  return (
    <form action={formAction} className="space-y-4" data-testid="menu-color-form">
      <AppearanceFields merchant={merchant} effectiveColor={effectiveColor} />
      {error ? <p className="error-text">{error}</p> : null}
      <div className="flex items-center justify-end gap-3">
        {state?.ok ? <p className="text-xs text-primary">{tCommon('save')} ✓</p> : null}
        <SubmitButton>{tCommon('save')}</SubmitButton>
      </div>
    </form>
  );
}
