'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { formatMoney } from '@/lib/format';

/** Prices rounded the way a menu shows them: to the nearest 5 above 50, to the pound below. */
function niceRound(value: number): number {
  if (value >= 50) return Math.max(5, Math.round(value / 5) * 5);
  return Math.max(1, Math.round(value));
}

/**
 * The meal price with what it means for the guest, as the owner types it:
 * the items ordered one by one, the saving in money and in percent, a warning
 * when the meal costs more, and suggested prices one tap away.
 */
export function MealPriceField({
  separate,
  currency,
  initial,
  note,
}: {
  separate: number | null;
  currency: string;
  initial?: number;
  /** shown under the total, like "choices count from their cheapest pick" */
  note?: string;
}) {
  const t = useTranslations('meals');
  const [price, setPrice] = useState(initial ? String(initial) : '');
  const money = (value: number) => formatMoney(value, currency);
  const value = Number(price.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(',', '.'));
  const valid = Number.isFinite(value) && value > 0;
  const save = separate !== null && valid ? Math.round((separate - value) * 100) / 100 : null;
  const percent = separate && save !== null ? Math.round((save / separate) * 100) : null;
  const suggestions = separate && separate > 0 ? [10, 15, 20].map((cut) => ({ cut, price: niceRound(separate * (1 - cut / 100)) })) : [];

  return (
    <div className="space-y-2" data-testid="meal-price">
      <label className="field">
        <span className="text-sm font-medium">{t('price')}</span>
        <input
          name="price"
          required
          inputMode="decimal"
          dir="ltr"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          placeholder={suggestions[1] ? String(suggestions[1].price) : '85'}
          className="input"
        />
      </label>
      <div className="rounded-lg bg-muted/50 p-2.5 text-xs" data-testid="meal-math">
        {separate === null ? (
          <p className="text-muted-foreground">{t('mathNone')}</p>
        ) : (
          <>
            <p>
              {t('mathSeparate')} <span className="num font-bold">{money(separate)}</span>
            </p>
            {note ? <p className="text-[11px] text-muted-foreground">{note}</p> : null}
            {save !== null ? (
              save > 0 ? (
                <p className="mt-1 font-semibold text-emerald-700" data-testid="meal-saving">
                  {t('mathSaves', { amount: money(save), percent: percent ?? 0 })}
                </p>
              ) : (
                <p className="mt-1 font-semibold text-amber-700" data-testid="meal-saving">
                  {save === 0 ? t('mathSame') : t('mathDearer', { amount: money(-save) })}
                </p>
              )
            ) : null}
            {suggestions.length ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">{t('suggest')}</span>
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion.cut}
                    type="button"
                    onClick={() => setPrice(String(suggestion.price))}
                    className="rounded-full border bg-background px-2.5 py-0.5 text-[11px] font-semibold hover:border-primary"
                  >
                    <span className="num">{money(suggestion.price)}</span> <span className="text-muted-foreground">(-{suggestion.cut}%)</span>
                  </button>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The new-meal form's item picker and price together: ticking an item adds its
 * price to the total and the saving follows, before the meal exists.
 */
export function NewMealPicker({
  sections,
  currency,
}: {
  sections: { id: string; name_ar: string; items: { id: string; name_ar: string; price: number }[] }[];
  currency: string;
}) {
  const t = useTranslations('meals');
  const [picked, setPicked] = useState<string[]>([]);
  const money = (value: number) => formatMoney(value, currency);
  const priceOf = useMemo(() => new Map(sections.flatMap((section) => section.items.map((item) => [item.id, item.price] as const))), [sections]);
  const separate = picked.length ? picked.reduce((sum, id) => sum + (priceOf.get(id) ?? 0), 0) : null;

  return (
    <div className="grid gap-4 lg:col-span-2 lg:grid-cols-2">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t('fixedPick')}</legend>
        <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border p-2">
          {sections.map((section) =>
            section.items.length ? (
              <div key={section.id}>
                <p className="text-xs font-semibold text-muted-foreground">{section.name_ar}</p>
                <div className="mt-1 grid gap-1">
                  {section.items.map((item) => (
                    <label
                      key={item.id}
                      className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs ${picked.includes(item.id) ? 'border-primary bg-primary/5' : 'border-transparent'}`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          name="item_ids"
                          value={item.id}
                          checked={picked.includes(item.id)}
                          onChange={(event) => setPicked((current) => (event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id)))}
                          className="h-3.5 w-3.5 accent-[hsl(var(--primary))]"
                        />
                        {item.name_ar}
                      </span>
                      <span className="num text-muted-foreground">{money(item.price)}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null
          )}
        </div>
        <p className="hint-text">{t('fixedPickHint')}</p>
      </fieldset>
      <MealPriceField separate={separate} currency={currency} note={picked.length ? t('mathChoicesLater') : undefined} />
    </div>
  );
}
