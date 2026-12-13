'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { ruleSentence } from '@/lib/addon-rule';
import { saveAddonGroupAction } from './actions';

type Kind = 'addons' | 'variants';

export interface EditorGroup {
  id: string;
  kind: Kind;
  name_ar: string;
  min_pick: number;
  max_pick: number | null;
  options: { id: string; name_ar: string; price_delta: number; is_available: boolean; is_default: boolean }[];
}

interface Row {
  key: string;
  id: string;
  name: string;
  price: string;
  available: boolean;
  isDefault: boolean;
}

let rowSeq = 0;
const newRow = (): Row => ({ key: `new-${++rowSeq}`, id: '', name: '', price: '', available: true, isDefault: false });
const toNumber = (value: string) => Number(value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(',', '.'));

/**
 * One form for a group of choices, new or existing: what kind it is, how the guest picks,
 * and its choices in a table (name, extra price, starts ticked, available), saved at once.
 * A small preview shows the group as the guest will see it.
 */
export function GroupEditor({ group, currency, onCancelHref }: { group?: EditorGroup; currency: string; onCancelHref?: string }) {
  const t = useTranslations('addons');
  const editing = Boolean(group);
  const [kind, setKind] = useState<Kind>(group?.kind ?? 'addons');
  const [name, setName] = useState(group?.name_ar ?? '');
  const [required, setRequired] = useState((group?.min_pick ?? 0) > 0);
  const [single, setSingle] = useState(group ? group.max_pick === 1 : false);
  const [max, setMax] = useState(group && group.max_pick && group.max_pick > 1 ? String(group.max_pick) : '');
  const [min, setMin] = useState(group && group.min_pick > 1 ? String(group.min_pick) : '1');
  const [rows, setRows] = useState<Row[]>(() =>
    group?.options.length
      ? group.options.map((option) => ({
          key: option.id,
          id: option.id,
          name: option.name_ar,
          price: option.price_delta ? String(option.price_delta) : '',
          available: option.is_available,
          isDefault: option.is_default,
        }))
      : [newRow(), newRow()]
  );

  const variants = kind === 'variants';
  const onlyOne = variants || single;
  const maxPick = variants || single ? 1 : toNumber(max) > 0 ? Math.floor(toNumber(max)) : null;
  const minPick = variants ? 1 : !required ? 0 : single ? 1 : Math.max(1, Math.floor(toNumber(min) || 1));
  const rule = ruleSentence({ kind, min_pick: maxPick ? Math.min(minPick, maxPick) : minPick, max_pick: maxPick });

  const update = (key: string, patch: Partial<Row>) =>
    setRows((list) =>
      list.map((row) => {
        if (row.key === key) return { ...row, ...patch };
        // one size or one single choice starts ticked
        if (patch.isDefault && onlyOne) return { ...row, isDefault: false };
        return row;
      })
    );
  const move = (index: number, by: number) =>
    setRows((list) => {
      const next = [...list];
      const target = index + by;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const shown = rows.filter((row) => row.name.trim() && row.available);
  const money = (value: number) => new Intl.NumberFormat('ar-EG-u-nu-latn', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);

  return (
    <form action={saveAddonGroupAction} className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]" data-testid="group-editor">
      {group ? <input type="hidden" name="groupId" value={group.id} /> : null}
      <input type="hidden" name="kind" value={kind} />
      <div className="min-w-0 space-y-5">
        <fieldset className="space-y-2" data-testid="addon-kind">
          <legend className="mb-2 text-sm font-semibold">{t('kindTitle')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(['addons', 'variants'] as const).map((value) => (
              <label
                key={value}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition ${kind === value ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/40'} ${editing && kind !== value ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                <input
                  type="radio"
                  value={value}
                  checked={kind === value}
                  disabled={editing && kind !== value}
                  onChange={() => setKind(value)}
                  className="mt-1 accent-[hsl(var(--primary))]"
                />
                <span className="min-w-0">
                  <span className="font-semibold">{t(value === 'addons' ? 'kindAddons' : 'kindVariants')}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{t(value === 'addons' ? 'kindAddonsHint' : 'kindVariantsHint')}</span>
                  <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${kind === value ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                    {t(value === 'addons' ? 'kindAddonsBadge' : 'kindVariantsBadge')}
                  </span>
                </span>
              </label>
            ))}
          </div>
          {editing ? <p className="hint-text">{t('kindFixed')}</p> : null}
        </fieldset>

        <label className="field max-w-md">
          <span className="text-sm font-semibold">{t('groupName')}</span>
          <input
            name="name"
            required
            maxLength={40}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t(variants ? 'groupNamePlaceholderVariants' : 'groupNamePlaceholder')}
            className="input"
          />
        </label>

        <div className="space-y-2" data-testid="addon-rule">
          <p className="text-sm font-semibold">{t('rulesTitle')}</p>
          {variants ? (
            <p className="rounded-lg bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">{t('variantsLocked')}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">{t('mustPickTitle')}</span>
                <div className="inline-flex w-full rounded-lg border p-0.5 text-sm">
                  {[false, true].map((value) => (
                    <button
                      key={String(value)}
                      type="button"
                      onClick={() => setRequired(value)}
                      aria-pressed={required === value}
                      className={`flex-1 rounded-md px-3 py-1.5 font-medium ${required === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                    >
                      {t(value ? 'mustPick' : 'optionalPick')}
                    </button>
                  ))}
                </div>
                {required ? <input type="hidden" name="required" value="on" /> : null}
              </div>
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">{t('howMany')}</span>
                <div className="inline-flex w-full rounded-lg border p-0.5 text-sm">
                  {[true, false].map((value) => (
                    <button
                      key={String(value)}
                      type="button"
                      onClick={() => setSingle(value)}
                      aria-pressed={single === value}
                      className={`flex-1 rounded-md px-3 py-1.5 font-medium ${single === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                    >
                      {t(value ? 'modeSingle' : 'modeMulti')}
                    </button>
                  ))}
                </div>
                <input type="hidden" name="mode" value={single ? 'single' : 'multi'} />
              </div>
              {!single ? (
                <>
                  <label className="field">
                    <span className="text-xs font-medium text-muted-foreground">{t('maxLabel')}</span>
                    <input name="max" inputMode="numeric" dir="ltr" value={max} onChange={(event) => setMax(event.target.value)} placeholder={t('maxPlaceholder')} className="input" />
                  </label>
                  {required ? (
                    <label className="field">
                      <span className="text-xs font-medium text-muted-foreground">{t('minLabel')}</span>
                      <input name="min" inputMode="numeric" dir="ltr" value={min} onChange={(event) => setMin(event.target.value)} className="input" />
                    </label>
                  ) : null}
                </>
              ) : null}
            </div>
          )}
          <p className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm font-medium text-primary" data-testid="addon-rule-sentence">
            {t(`rule.${rule.key}`, rule.values)}
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-semibold">{t('optionsTitle')}</p>
          {variants ? <p className="hint-text">{t('pricePerItemHint')}</p> : null}
          <div className="relative rounded-xl border sm:overflow-x-auto">
            <table className="w-full text-sm max-sm:block sm:min-w-[34rem]">
              <thead className="bg-muted/50 text-xs text-muted-foreground max-sm:hidden">
                <tr>
                  <th className="w-16 p-2" />
                  <th className="p-2 text-start font-medium">{t('colName')}</th>
                  <th className="w-32 p-2 text-start font-medium">{t(variants ? 'colPriceVariants' : 'colPrice')}</th>
                  <th className="w-20 p-2 font-medium">{t('colDefault')}</th>
                  <th className="w-16 p-2 font-medium">{t('colAvailable')}</th>
                  <th className="w-12 p-2 font-medium">
                    <span className="sr-only">{t('colDelete')}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y max-sm:block">
                {rows.map((row, index) => (
                  <tr
                    key={row.key}
                    className={`max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] max-sm:items-center max-sm:gap-x-1 max-sm:gap-y-1 max-sm:p-1.5 ${row.available ? '' : 'bg-muted/40'}`}
                    data-testid="editor-row"
                  >
                    <td className="p-1.5 max-sm:col-start-1 max-sm:row-span-2 max-sm:row-start-1 max-sm:p-0">
                      <div className="flex justify-center gap-0.5 max-sm:flex-col">
                        <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={t('moveUp')} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-30">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => move(index, 1)} disabled={index === rows.length - 1} aria-label={t('moveDown')} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-30">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input type="hidden" name="opt_id" value={row.id} />
                      <input type="hidden" name="opt_on" value={row.available ? '1' : '0'} />
                      <input type="hidden" name="opt_default" value={row.isDefault ? '1' : '0'} />
                    </td>
                    <td className="p-1.5 max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-1 max-sm:p-0">
                      <input
                        name="opt_name"
                        value={row.name}
                        maxLength={40}
                        onChange={(event) => update(row.key, { name: event.target.value })}
                        placeholder={t(variants ? 'optionNamePhVariants' : 'optionNamePh')}
                        aria-label={t('colName')}
                        className={`input h-9 ${row.available ? '' : 'line-through'}`}
                      />
                    </td>
                    <td className="p-1.5 max-sm:col-start-2 max-sm:row-start-2 max-sm:p-0">
                      {variants ? (
                        <>
                          <span className="text-xs text-muted-foreground">{t('pricePerItem')}</span>
                          <input type="hidden" name="opt_price" value="" />
                        </>
                      ) : (
                        <input
                          name="opt_price"
                          value={row.price}
                          inputMode="decimal"
                          dir="ltr"
                          onChange={(event) => update(row.key, { price: event.target.value })}
                          placeholder={t('free')}
                          aria-label={t('colPrice')}
                          className="input h-9"
                        />
                      )}
                    </td>
                    <td className="p-1.5 text-center max-sm:col-start-3 max-sm:row-start-2 max-sm:p-0">
                      <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <input
                        type={onlyOne ? 'radio' : 'checkbox'}
                        checked={row.isDefault}
                        disabled={!row.available}
                        onChange={(event) => update(row.key, { isDefault: onlyOne ? true : event.target.checked })}
                        onClick={() => {
                          // a ticked radio clicked again lets go, so no choice starts ticked
                          if (onlyOne && row.isDefault) update(row.key, { isDefault: false });
                        }}
                        aria-label={t('colDefault')}
                        className="h-4 w-4 accent-[hsl(var(--primary))]"
                        data-testid="editor-default"
                      />
                      <span className="sm:hidden">{t('colDefault')}</span>
                      </label>
                    </td>
                    <td className="p-1.5 text-center max-sm:col-start-4 max-sm:row-start-2 max-sm:p-0 max-sm:ps-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={row.available}
                        aria-label={t('colAvailable')}
                        onClick={() => update(row.key, { available: !row.available, isDefault: row.available ? false : row.isDefault })}
                        className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full px-0.5 transition ${row.available ? 'justify-end bg-primary' : 'justify-start bg-muted-foreground/30'}`}
                        data-testid="editor-available"
                      >
                        <span className="inline-block h-4 w-4 rounded-full bg-white shadow" />
                      </button>
                      <span className="block text-[10px] text-muted-foreground sm:hidden">{t('colAvailable')}</span>
                    </td>
                    <td className="p-1.5 text-center max-sm:col-start-4 max-sm:row-start-1 max-sm:p-0">
                      <button
                        type="button"
                        onClick={() => setRows((list) => list.filter((entry) => entry.key !== row.key))}
                        aria-label={t('colDelete')}
                        className="grid h-8 w-8 place-items-center rounded-md text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button
              type="button"
              onClick={() => setRows((list) => [...list, newRow()])}
              className="flex w-full items-center justify-center gap-1.5 border-t border-dashed p-2.5 text-sm font-medium text-muted-foreground hover:bg-muted/40 hover:text-foreground"
              data-testid="editor-add-row"
            >
              <Plus className="h-4 w-4" />
              {t('addRow')}
            </button>
          </div>
          <p className="hint-text">{t('tableHint')}</p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t pt-4">
          {onCancelHref ? (
            <a href={onCancelHref} className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-muted">
              {t('cancel')}
            </a>
          ) : null}
          <button type="submit" className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground">
            {t('saveGroup')}
          </button>
        </div>
      </div>

      <aside className="h-fit rounded-xl border bg-muted/30 p-3 lg:sticky lg:top-20" data-testid="editor-preview">
        <p className="mb-2 text-xs font-semibold text-muted-foreground">{t('previewTitle')}</p>
        <div className="rounded-lg bg-background p-3 shadow-sm">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-semibold">{name.trim() || t(variants ? 'groupNamePlaceholderVariants' : 'groupNamePlaceholder')}</p>
            <span className="shrink-0 text-[11px] text-muted-foreground">{t(minPick > 0 ? 'previewRequired' : 'previewOptional')}</span>
          </div>
          <ul className="mt-2 space-y-1.5">
            {shown.length === 0 ? <li className="text-xs text-muted-foreground">{t('previewEmpty')}</li> : null}
            {shown.map((row) => {
              const price = toNumber(row.price);
              return (
                <li key={row.key} className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm ${row.isDefault ? 'border-primary bg-primary/5' : ''}`}>
                  <span className={`grid h-4 w-4 shrink-0 place-items-center border ${onlyOne ? 'rounded-full' : 'rounded'} ${row.isDefault ? 'border-primary bg-primary' : ''}`}>
                    {row.isDefault ? <span className={`h-1.5 w-1.5 bg-white ${onlyOne ? 'rounded-full' : 'rounded-sm'}`} /> : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{row.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {variants ? t('previewPriceByItem') : price > 0 ? `+${money(price)}` : t('free')}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{t('previewHint')}</p>
      </aside>
    </form>
  );
}
