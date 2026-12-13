'use client';

import { shrinkInputFile } from '@/lib/client-image';
import { formatMoney } from '@/lib/format';

import Link from 'next/link';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ImagePlus, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { IconPicker } from '@/components/icon-picker';
import type { MenuItem } from '@/lib/types';
import { saveItemAction, type MenuState } from '../actions';

const EMPTY: MenuState = {};

const fieldClass =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary';

/**
 * Add or edit an item without leaving the items page: a dialog with the
 * essentials up front (name, price, section, photo with a live preview) and
 * the optional details folded underneath.
 */
export interface AddonGroupChoice {
  id: string;
  /** 'variants': sizes and types, priced on each item */
  kind?: 'addons' | 'variants';
  name_ar: string;
  options: string[];
  choices?: { id: string; name_ar: string; price: number }[];
  item_ids: string[];
  section_ids: string[];
}

export function ItemModal({
  sections,
  currency,
  item,
  defaultSectionId,
  addonGroups = [],
  variantPrices = {},
  onClose,
}: {
  sections: { id: string; name_ar: string }[];
  currency: string;
  item?: MenuItem | null;
  defaultSectionId?: string;
  addonGroups?: AddonGroupChoice[];
  /** this item's size/type prices: option id → price */
  variantPrices?: Record<string, number>;
  onClose: () => void;
}) {
  const t = useTranslations('menu');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const [state, formAction, pending] = useActionState(saveItemAction, EMPTY);
  const [preview, setPreview] = useState<string | null>(item?.image_url ?? null);
  const [nameValue, setNameValue] = useState(item?.name_ar ?? '');
  const [priceValue, setPriceValue] = useState(item ? String(item.price) : '');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [sectionValue, setSectionValue] = useState(item?.section_id ?? defaultSectionId ?? sections[0]?.id ?? '');
  // the add-on groups this item has on its own; groups of its section show ticked and fixed
  const [addonIds, setAddonIds] = useState<string[]>(() => (item ? addonGroups.filter((group) => group.item_ids.includes(item.id)).map((group) => group.id) : []));
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(variantPrices).map(([id, price]) => [id, String(price)]))
  );
  const formRef = useRef<HTMLFormElement>(null);
  const variantGroups = addonGroups.filter((group) => group.kind === 'variants');
  const extraGroups = addonGroups.filter((group) => group.kind !== 'variants');
  const chosenVariants = variantGroups.filter((group) => addonIds.includes(group.id));
  const fromSectionExtras = extraGroups.filter((group) => group.section_ids.includes(sectionValue));
  const chosenExtras = extraGroups.filter((group) => !group.section_ids.includes(sectionValue) && addonIds.includes(group.id));
  const addGroup = (id: string) => id && setAddonIds((current) => (current.includes(id) ? current : [...current, id]));
  const dropGroup = (id: string) => setAddonIds((current) => current.filter((entry) => entry !== id));

  useEffect(() => {
    if (state.ok) {
      router.refresh();
      onClose();
    }
  }, [state.ok, router, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const errorText = state.error ? t(state.error.replace('menu.', '') as never) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-6" role="dialog" aria-modal="true">
      <div className="my-auto w-full max-w-lg rounded-2xl border border-border bg-background shadow-xl">
        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
          <h2 className="text-sm font-bold">{item ? t('editItemTitle') : t('newItemTitle')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-md border text-muted-foreground hover:bg-accent"
            aria-label={tCommon('cancel')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form ref={formRef} action={formAction} className="flex max-h-[calc(100vh-5rem)] flex-col">
          <div className="min-w-0 flex-1 space-y-3 overflow-y-auto p-4">
          {item ? <input type="hidden" name="id" value={item.id} /> : null}
          {item ? (
            <div className="px-4 pt-3">
              <Link
                href={`/menu/items/${item.id}/options`}
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium"
              >
                {t('optionsLinkOwn')}
              </Link>
            </div>
          ) : null}

          <div className="flex items-start gap-3">
            <label
              className="relative grid h-24 w-24 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-xl border border-dashed border-border bg-muted text-muted-foreground"
              title={t('image')}
            >
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex flex-col items-center gap-1 px-2 text-center text-[10px] leading-tight">
                  <ImagePlus className="h-5 w-5" />
                  {t('uploadHint')}
                </span>
              )}
              <input
                type="file"
                name="image"
                accept="image/png,image/jpeg,image/webp"
                className="absolute inset-0 cursor-pointer opacity-0"
                onChange={async (event) => {
                  const input = event.currentTarget;
                  // shrunk in the browser first; still checked, so a file over the host's limit never reaches the server
                  const file = await shrinkInputFile(input, 1000);
                  if (file && file.size > 4_000_000) {
                    window.alert(t('imageTooLarge'));
                    input.value = '';
                    return;
                  }
                  if (file) {
                    setPreview(URL.createObjectURL(file));
                    setRemovePhoto(false);
                  }
                }}
              />
            </label>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="field">
                <Label htmlFor="name_ar">{t('itemNameAr')}</Label>
                <Input
                  id="name_ar"
                  name="name_ar"
                  defaultValue={item?.name_ar ?? ''}
                  required
                  placeholder={t('placeholderNameAr')}
                  onChange={(event) => setNameValue(event.target.value)}
                />
              </div>
              <div className="field">
                <Label htmlFor="price">{t('price', { currency })}</Label>
                <Input
                  id="price"
                  name="price"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  dir="ltr"
                  defaultValue={item ? String(item.price) : ''}
                  required
                  placeholder={t('placeholderPrice')}
                  onChange={(event) => setPriceValue(event.target.value)}
                />
              </div>
            </div>
          </div>

          {preview ? (
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setRemovePhoto(true);
                const input = formRef.current?.querySelector<HTMLInputElement>('input[type=file][name=image]');
                if (input) input.value = '';
              }}
              className="text-[11px] text-destructive hover:underline"
            >
              {t('removeImage')}
            </button>
          ) : null}
          {removePhoto ? <input type="hidden" name="remove_image" value="1" /> : null}

          <div>
            <IconPicker defaultValue={item?.icon ?? null} allowNone noneLabel={t('itemIconNone')} label={t('itemIcon')} />
            <p className="hint-text mt-1">{t('itemIconHint')}</p>
          </div>

          <div className="field">
            <Label htmlFor="section_id">{t('sectionFilter')}</Label>
            <select
              id="section_id"
              name="section_id"
              value={sectionValue}
              onChange={(event) => setSectionValue(event.target.value)}
              required
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            >
              {sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.name_ar}
                </option>
              ))}
            </select>
          </div>

          {/* Sizes and types: picked from a closed list, then priced for this item */}
          <div className="rounded-xl border border-border/70 p-3" data-testid="item-variants">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-semibold">{t('variantsTitle')}</p>
              <Link href="/menu/addons" className="text-[11px] text-primary hover:underline">
                {variantGroups.length ? t('addonsManage') : t('variantsCreate')}
              </Link>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{variantGroups.length ? t('variantsHint') : t('variantsNone')}</p>
            {chosenVariants.map((group) => (
              <div key={group.id} className="mt-2 rounded-lg border border-primary/40 bg-primary/5 p-2.5" data-testid="item-variant-group">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{group.name_ar}</span>
                  <button type="button" onClick={() => dropGroup(group.id)} aria-label={t('groupRemove')} className="grid h-6 w-6 place-items-center rounded border text-muted-foreground hover:bg-accent">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2 space-y-1.5">
                  {(group.choices ?? []).map((choice) => (
                    <label key={choice.id} className="flex items-center gap-2 text-xs">
                      <span className="min-w-0 flex-1 truncate">{choice.name_ar}</span>
                      <input
                        name={`variant_price:${choice.id}`}
                        value={prices[choice.id] ?? ''}
                        onChange={(event) => setPrices((current) => ({ ...current, [choice.id]: event.target.value }))}
                        inputMode="decimal"
                        dir="ltr"
                        placeholder={t('variantPricePh')}
                        aria-label={t('variantPrice', { name: choice.name_ar })}
                        data-testid="variant-price"
                        className="h-8 w-24 rounded-md border border-border bg-background px-2 text-center text-xs"
                      />
                      <span className="w-8 text-[10px] text-muted-foreground">{currency}</span>
                    </label>
                  ))}
                </div>
                <p className="mt-1.5 text-[10px] text-muted-foreground">{t('variantBlankHint')}</p>
              </div>
            ))}
            {variantGroups.some((group) => !addonIds.includes(group.id)) ? (
              <select
                value=""
                onChange={(event) => addGroup(event.target.value)}
                data-testid="add-variant-group"
                className="mt-2 w-full rounded-lg border border-dashed border-border bg-background px-3 py-2 text-xs font-semibold"
              >
                <option value="">{t('variantsAdd')}</option>
                {variantGroups.filter((group) => !addonIds.includes(group.id)).map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name_ar} ({group.options.join('، ')})
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          {/* Add-ons: picked from a closed list; the ones of the item's section come with it */}
          <div className="rounded-xl border border-border/70 p-3" data-testid="item-addons">
            <input type="hidden" name="addons_shown" value="1" />
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-semibold">{t('addonsTitle')}</p>
              <Link href="/menu/addons" className="text-[11px] text-primary hover:underline">
                {extraGroups.length ? t('addonsManage') : t('addonsCreate')}
              </Link>
            </div>
            {extraGroups.length === 0 ? <p className="mt-1 text-[11px] text-muted-foreground">{t('addonsNone')}</p> : null}
            {fromSectionExtras.length + chosenExtras.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {fromSectionExtras.map((group) => (
                  <span key={group.id} className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-1 text-[11px]" title={group.options.join('، ')}>
                    {group.name_ar}
                    <span className="text-muted-foreground">({t('addonsFromSection')})</span>
                  </span>
                ))}
                {chosenExtras.map((group) => (
                  <span key={group.id} data-testid="item-addon-chip" className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/5 px-2.5 py-1 text-[11px] font-semibold" title={group.options.join('، ')}>
                    {group.name_ar}
                    <button type="button" onClick={() => dropGroup(group.id)} aria-label={t('groupRemove')} className="text-muted-foreground hover:text-foreground">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            {extraGroups.some((group) => !addonIds.includes(group.id) && !group.section_ids.includes(sectionValue)) ? (
              <select
                value=""
                onChange={(event) => addGroup(event.target.value)}
                data-testid="add-addon-group"
                className="mt-2 w-full rounded-lg border border-dashed border-border bg-background px-3 py-2 text-xs font-semibold"
              >
                <option value="">{t('addonsAdd')}</option>
                {extraGroups.filter((group) => !addonIds.includes(group.id) && !group.section_ids.includes(sectionValue)).map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name_ar}
                  </option>
                ))}
              </select>
            ) : null}
            {addonIds.filter((id) => !addonGroups.find((group) => group.id === id)?.section_ids.includes(sectionValue)).map((id) => (
              <input key={id} type="hidden" name="addon_ids" value={id} />
            ))}
          </div>

          <details className="rounded-xl border border-border/70 p-3" open={Boolean(item)}>
            <summary className="cursor-pointer text-xs font-semibold">{t('optionalDetails')}</summary>
            <div className="mt-3 space-y-2">
              <div className="field">
                <Label htmlFor="name_en">{t('itemNameEn')}</Label>
                <Input id="name_en" name="name_en" dir="ltr" defaultValue={item?.name_en ?? ''} placeholder={t('placeholderNameEn')} />
              </div>
              <div className="field">
                <Label htmlFor="description_ar">{t('descriptionAr')}</Label>
                <textarea id="description_ar" name="description_ar" rows={2} defaultValue={item?.description_ar ?? ''} className={fieldClass} />
              </div>
              <div className="field">
                <Label htmlFor="description_en">{t('descriptionEn')}</Label>
                <textarea
                  id="description_en"
                  name="description_en"
                  rows={2}
                  dir="ltr"
                  defaultValue={item?.description_en ?? ''}
                  className={fieldClass}
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="field">
                  <Label htmlFor="badge">{t('badge')}</Label>
                  <select
                    id="badge"
                    name="badge"
                    defaultValue={item?.badge ?? ''}
                    className="w-full rounded-lg border border-border bg-background px-2 py-2 text-xs"
                  >
                    <option value="">{t('badgeNone')}</option>
                    <option value="new">{t('badgeNew')}</option>
                    <option value="featured">{t('badgeFeatured')}</option>
                  </select>
                </div>
                <div className="field">
                  <Label htmlFor="prep_minutes">{t('prepMinutes')}</Label>
                  <Input
                    id="prep_minutes"
                    name="prep_minutes"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    dir="ltr"
                    defaultValue={item?.prep_minutes != null ? String(item.prep_minutes) : ''}
                  />
                </div>
                <div className="field">
                  <Label htmlFor="calories">{t('calories')}</Label>
                  <Input
                    id="calories"
                    name="calories"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    dir="ltr"
                    defaultValue={item?.calories != null ? String(item.calories) : ''}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="is_available" defaultChecked={item ? item.is_available : true} className="h-4 w-4" />
                {t('available')}
              </label>
            </div>
          </details>

          <div className="rounded-xl border border-dashed border-border bg-muted/30 p-3">
            <p className="mb-2 text-[11px] font-semibold text-muted-foreground">{t('cardPreview')}</p>
            <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-2">
              <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-muted">
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full w-full place-items-center text-muted-foreground">
                    <ImagePlus className="h-4 w-4" />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-sm font-semibold">{nameValue || t('placeholderNameAr')}</span>
                  <span dir="ltr" className="num shrink-0 text-sm font-bold text-primary">
                    {formatMoney(Number(priceValue || 0), currency)}
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  {sections.find((section) => section.id === (item?.section_id ?? defaultSectionId ?? sections[0]?.id))?.name_ar ?? ''}
                </span>
              </span>
            </div>
          </div>

          {errorText ? <p className="error-text">{errorText}</p> : null}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/60 bg-background px-4 py-3">
            <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 text-sm">
              {tCommon('cancel')}
            </button>
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {pending ? tCommon('saving') : tCommon('save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
