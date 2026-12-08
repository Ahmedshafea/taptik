'use client';

import { shrinkInputFile } from '@/lib/client-image';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ProductIdentity } from '@/lib/product';
import { saveProductIdentityAction, type AdminState } from '../actions';

const EMPTY: AdminState = {};

const fieldClass =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary';

export function BrandForm({
  product,
  defaults,
}: {
  product: ProductIdentity;
  defaults: { nameAr: string; nameEn: string; taglineAr: string; taglineEn: string };
}) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const [state, formAction, pending] = useActionState(saveProductIdentityAction, EMPTY);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="field">
          <Label htmlFor="name_ar">{t('brandNameAr')}</Label>
          <Input id="name_ar" name="name_ar" defaultValue={product.nameAr} placeholder={defaults.nameAr} />
        </div>
        <div className="field">
          <Label htmlFor="name_en">{t('brandNameEn')}</Label>
          <Input id="name_en" name="name_en" dir="ltr" defaultValue={product.nameEn} placeholder={defaults.nameEn} />
        </div>
      </div>

      <div className="field">
        <Label htmlFor="tagline_ar">{t('brandTaglineAr')}</Label>
        <textarea id="tagline_ar" name="tagline_ar" rows={2} defaultValue={product.taglineAr} placeholder={defaults.taglineAr} className={fieldClass} />
      </div>

      <div className="field">
        <Label htmlFor="tagline_en">{t('brandTaglineEn')}</Label>
        <textarea
          id="tagline_en"
          name="tagline_en"
          rows={2}
          dir="ltr"
          defaultValue={product.taglineEn}
          placeholder={defaults.taglineEn}
          className={fieldClass}
        />
      </div>

      <div className="field">
        <Label htmlFor="logo">{t('brandLogo')}</Label>
        <div className="flex items-center gap-3">
          {product.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.logoUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg border border-border/60 bg-background object-contain" />
          ) : (
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-primary text-lg font-bold text-primary-foreground">
              {product.nameAr.slice(0, 1)}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <input
              id="logo"
              name="logo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => void shrinkInputFile(event.currentTarget, 1000)}
              className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs file:me-2 file:rounded file:border-0 file:bg-accent file:px-2 file:py-1 file:text-xs"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">{t('brandLogoHint')}</p>
            {product.logoUrl ? (
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" name="remove_logo" className="h-4 w-4" />
                {t('brandRemoveLogo')}
              </label>
            ) : null}
          </div>
        </div>
      </div>

      {state.error === 'admin.brandLogoTooLarge' ? (
        <p className="error-text">{t('brandLogoTooLarge')}</p>
      ) : state.error ? (
        <p className="error-text">{t('brandLogoType')}</p>
      ) : null}
      {state.ok ? <p className="text-xs text-primary">{t('brandSaved')}</p> : null}

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {pending ? tCommon('saving') : tCommon('save')}
      </button>
    </form>
  );
}
