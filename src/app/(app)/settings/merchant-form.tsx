'use client';

import { useTranslations } from 'next-intl';
import { COUNTRIES, CURRENCIES } from '@/lib/countries';
import { TIME_ZONES, timezoneLabel } from '@/lib/timezone';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Merchant } from '@/lib/types';
import { phonePlaceholder } from '@/lib/phone';

const selectClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

/** Merchant fields only: the page owns the single form and its one save button. */
export function MerchantFields({ merchant, locale, nameEn }: { merchant: Merchant; locale: string; nameEn?: string }) {
  const t = useTranslations('settings');

  return (
    // two columns on wide screens, so the form fills the settings width evenly
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div className="field">
        <Label htmlFor="merchant-name">{t('name')}</Label>
        <Input id="merchant-name" name="name" defaultValue={merchant.name} required />
      </div>
      {nameEn !== undefined ? (
        <div className="field md:order-5">
          <Label htmlFor="merchant-name-en">{t('nameEn')}</Label>
          <Input id="merchant-name-en" name="name_en" dir="ltr" defaultValue={nameEn} maxLength={80} placeholder="Saber Coffee" />
          <p className="hint-text">{t('nameEnHint')}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:order-3">
        <div className="field">
          <Label htmlFor="merchant-country">{t('country')}</Label>
          <select id="merchant-country" name="country" defaultValue={merchant.country} className={selectClass}>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {locale === 'ar' ? c.ar : c.en}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <Label htmlFor="merchant-currency">{t('currency')}</Label>
          <select id="merchant-currency" name="currency" defaultValue={merchant.currency} className={selectClass}>
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field md:order-2">
        <Label htmlFor="merchant-phone">{t('phone')}</Label>
        <Input
          id="merchant-phone"
          name="phone"
          type="tel"
          dir="ltr"
          inputMode="tel"
          autoComplete="tel"
          required
          defaultValue={merchant.phone ?? ''}
          placeholder={phonePlaceholder(merchant.country)}
        />
        <p className="hint-text">{t('phoneHint')}</p>
      </div>

      <div className="field md:order-4">
        <Label htmlFor="merchant-timezone">{t('timezone')}</Label>
        <select id="merchant-timezone" name="timezone" defaultValue={merchant.timezone} className={selectClass}>
          {TIME_ZONES.map((zone) => (
            <option key={zone} value={zone}>
              {timezoneLabel(zone, locale)}
            </option>
          ))}
          {TIME_ZONES.includes(merchant.timezone) ? null : (
            <option value={merchant.timezone}>{timezoneLabel(merchant.timezone, locale)}</option>
          )}
        </select>
        <p className="hint-text">{t('timezoneHint')}</p>
      </div>
    </div>
  );
}
