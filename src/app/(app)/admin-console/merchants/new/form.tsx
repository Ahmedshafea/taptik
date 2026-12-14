'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { COUNTRIES } from '@/lib/countries';
import { SubmitButton } from '@/components/submit-button';
import { createShopAction, type NewShopField, type NewShopState } from './actions';

const input = 'h-10 rounded-md border bg-background px-3 text-sm';

export function NewShopForm({ plans, locale }: { plans: { id: string; label: string }[]; locale: string }) {
  const t = useTranslations('admin.sup');
  const [state, action] = useActionState<NewShopState, FormData>(createShopAction, {});
  const error = (field: NewShopField) =>
    state.error && state.field === field ? (
      <span className="text-xs text-red-700" role="alert">{t.has(`newShopError.${state.error}` as never) ? t(`newShopError.${state.error}` as never) : t('newShopError.failed')}</span>
    ) : null;

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" data-testid="new-shop-form">
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className="text-xs font-medium">{t('shopName')}</span>
        <input name="name" required maxLength={120} className={input} />
        {error('name')}
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium">{t('ownerName')}</span>
        <input name="owner_name" maxLength={120} className={input} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium">{t('ownerEmail')}</span>
        <input name="email" type="email" required dir="ltr" className={input} />
        {error('email')}
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium">{t('country')}</span>
        <select name="country" defaultValue="EG" className={input}>
          {COUNTRIES.map((country) => (
            <option key={country.code} value={country.code}>{locale === 'ar' ? country.ar : country.en} ({country.currency})</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium">{t('ownerPhone')}</span>
        <input name="phone" required dir="ltr" inputMode="tel" className={input} />
        {error('phone')}
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium">{t('menuSlug')}</span>
        <input name="slug" required dir="ltr" placeholder="al-waha" className={input} />
        <span className="hint-text">{t('menuSlugHelp')}</span>
        {error('slug')}
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium">{t('plan')}</span>
        <select name="plan_id" defaultValue="menu" className={input}>
          {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.label}</option>)}
        </select>
        <span className="hint-text">{t('planHelp')}</span>
      </label>
      {error('general')}
      <div className="sm:col-span-2">
        <SubmitButton>{t('createShop')}</SubmitButton>
      </div>
    </form>
  );
}
