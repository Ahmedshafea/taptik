'use client';

import { useTranslations } from 'next-intl';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import type { Merchant } from '@/lib/types';

/** Eight ready colours, plus an optional code. The page owns the form and the save button. */
export const PRESET_COLORS = [
  '#c9a227',
  '#e05d3a',
  '#2f9e6e',
  '#3b82f6',
  '#8b5cf6',
  '#e11d48',
  '#0ea5e9',
  '#f97316',
];

export function AppearanceFields({ merchant, effectiveColor }: { merchant: Merchant; effectiveColor: string }) {
  const t = useTranslations('settings');
  const current = merchant.brand_color;

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{t('appearanceHint')}</p>

      <div className="field">
        <Label>{t('theme')}</Label>
        <div className="flex gap-2">
          {(['dark', 'light'] as const).map((value) => (
            <label
              key={value}
              className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
            >
              <input type="radio" name="menu_theme" value={value} defaultChecked={merchant.menu_theme === value} />
              {value === 'dark' ? t('themeDark') : t('themeLight')}
            </label>
          ))}
        </div>
      </div>

      <div className="field">
        <Label>{t('presetColors')}</Label>
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_COLORS.map((hex) => (
            <label
              key={hex}
              title={hex}
              className="cursor-pointer rounded-full p-0.5 ring-offset-2 ring-offset-background has-[:checked]:ring-2 has-[:checked]:ring-foreground"
            >
              <input
                type="radio"
                name="brand_color"
                value={hex}
                aria-label={hex}
                defaultChecked={current === hex}
                className="sr-only"
              />
              <span className="block h-8 w-8 rounded-full border border-black/10" style={{ backgroundColor: hex }} />
            </label>
          ))}
          <label
            title={t('brandColorFromLogo')}
            className="flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/10"
          >
            <input type="radio" name="brand_color" value="" aria-label={t('brandColorFromLogo')} defaultChecked={!current} />
            {t('brandColorFromLogo')}
          </label>
        </div>
        <p className="hint-text">{t('brandColorHint')}</p>
      </div>

      <div className="field">
        <Label htmlFor="brand_color_hex">{t('customColor')}</Label>
        <Input
          id="brand_color_hex"
          name="brand_color_hex"
          dir="ltr"
          defaultValue=""
          placeholder={current ?? effectiveColor}
          className="max-w-[12rem]"
        />
      </div>
    </div>
  );
}
