import Link from 'next/link';
import { deleteItemAction } from '../actions';
import { getTranslations } from 'next-intl/server';
import { Trash2 } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { listMeals, listMenu, mealExtras } from '@/lib/repo';
import { MenuTabs } from '../tabs';
import { MealPriceField, NewMealPicker } from './meal-tools';
import {
  addChoiceGroupAction,
  addChoiceOptionAction,
  addComponentAction,
  createMealAction,
  removeChoiceGroupAction,
  removeChoiceOptionAction,
  removeComponentAction,
  setMealPriceAction,
} from './actions';

export const dynamic = 'force-dynamic';

/** Meals: one price for fixed items plus choices, like "sandwich + fries + a drink of your choice". */
export default async function MealsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('meals');
  const tErrors = await getTranslations('errors');
  const query = await searchParams;
  const [meals, sections] = await Promise.all([listMeals(merchant.id), listMenu(merchant.id)]);
  const extras = await mealExtras(merchant.id, meals);
  const money = (value: number) => formatMoney(value, merchant.currency);
  const priceOf = new Map(sections.flatMap((section) => section.items.map((item) => [item.id, item.price] as const)));
  const plainItems = sections.map((section) => ({ ...section, items: section.items.filter((item) => item.kind !== 'meal') }));
  const errorText = (code: string) => {
    if (t.has(`errors.${code}` as never)) return t(`errors.${code}` as never);
    const key = code.replace(/^menu\./, '');
    return tErrors.has(key as never) ? tErrors(key as never) : t('errors.other');
  };

  const itemSelect = (name: string, required = true) => (
    <select name={name} required={required} defaultValue="" className="input h-9 min-w-0 flex-1">
      <option value="" disabled={required}>
        {required ? t('pickItem') : t('noItem')}
      </option>
      {plainItems.map((section) =>
        section.items.length ? (
          <optgroup key={section.id} label={section.name_ar}>
            {section.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name_ar} ({money(item.price)})
              </option>
            ))}
          </optgroup>
        ) : null
      )}
    </select>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        {query.saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t('saved')}</span> : null}
      </div>
      <MenuTabs isOwner={staff.role === 'owner'} />
      {query.error ? <p className="error-text" data-testid="meal-error">{errorText(query.error)}</p> : null}

      <details id="new-meal" className="scroll-mt-20 rounded-xl border bg-card p-4" open={meals.length === 0 || Boolean(query.error)} data-testid="meal-new">
        <summary className="cursor-pointer text-base font-semibold">{t('newMeal')}</summary>
        <form action={createMealAction} className="mt-3 grid gap-4 lg:grid-cols-3">
          <div className="space-y-3">
            <label className="field">
              <span className="text-sm font-medium">{t('name')}</span>
              <input name="name" required maxLength={60} placeholder={t('namePlaceholder')} className="input" />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('section')}</span>
              <select name="section_id" required className="input">
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name_ar}
                  </option>
                ))}
              </select>
              <span className="hint-text">{t('sectionHint')}</span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('description')}</span>
              <input name="description" maxLength={200} placeholder={t('descriptionPlaceholder')} className="input" />
              <span className="hint-text">{t('descriptionHint')}</span>
            </label>
          </div>
          <NewMealPicker
            currency={merchant.currency}
            sections={plainItems.map((section) => ({
              id: section.id,
              name_ar: section.name_ar,
              items: section.items.map((item) => ({ id: item.id, name_ar: item.name_ar, price: item.price })),
            }))}
          />
          <div className="flex justify-end lg:col-span-3">
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{t('create')}</button>
          </div>
        </form>
      </details>

      {meals.length === 0 ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}

      {meals.map((meal) => {
        const save = extras.get(meal.id)?.save_amount ?? null;
        return (
          <section key={meal.id} id={`meal-${meal.id}`} className="scroll-mt-20 rounded-xl border bg-card p-4" data-testid="meal-card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <Link href={`/menu/items?open=${meal.id}`} className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted text-[10px] text-muted-foreground" aria-label={t('editNamePhoto')}>
                  {meal.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={meal.image_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    t('addPhoto')
                  )}
                </Link>
              <div>
                <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                  {meal.name_ar}
                  <span className="num text-sm font-bold text-primary">{money(meal.price)}</span>
                  {!meal.is_available ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t('hidden')}</span> : null}
                  {save ? <span className="rounded bg-red-600 px-1.5 py-px text-[11px] font-black text-white">{t('saves', { amount: money(save) })}</span> : null}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {t('inSection', { name: sections.find((section) => section.id === meal.section_id)?.name_ar ?? '' })} ·{' '}
                </p>
              </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/menu/items?open=${meal.id}`} data-testid="meal-edit" className="rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted">
                  {t('editNamePhoto')}
                </Link>
                <details className="relative">
                  <summary className="cursor-pointer list-none rounded-lg border border-destructive/40 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/10" data-testid="meal-delete">
                    {t('deleteMeal')}
                  </summary>
                  <form action={deleteItemAction} className="absolute end-0 z-10 mt-1 w-56 space-y-2 rounded-lg border bg-card p-3 text-xs shadow-lg">
                    <input type="hidden" name="id" value={meal.id} />
                    <p>{t('deleteMealConfirm')}</p>
                    <button type="submit" data-testid="meal-delete-confirm" className="w-full rounded-md bg-destructive px-3 py-1.5 font-semibold text-destructive-foreground">
                      {t('deleteMealYes')}
                    </button>
                  </form>
                </details>
              </div>
            </div>

            <div className="mt-3 grid gap-3 lg:grid-cols-3">
              <form action={setMealPriceAction} className="space-y-2 rounded-lg border p-3" data-testid="meal-price-form">
                <input type="hidden" name="mealId" value={meal.id} />
                <MealPriceField
                  separate={extras.get(meal.id)?.separate ?? null}
                  currency={merchant.currency}
                  initial={meal.price}
                  note={meal.choices.some((choice) => choice.is_required) ? t('mathChoicesCheapest') : undefined}
                />
                <div className="flex justify-end">
                  <button type="submit" className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground">{t('savePrice')}</button>
                </div>
              </form>
              <div className="rounded-lg border p-3">
                <p className="text-sm font-semibold">{t('fixed')}</p>
                <ul className="mt-2 divide-y">
                  {meal.fixed.length === 0 ? <li className="py-1.5 text-xs text-muted-foreground">{t('noFixed')}</li> : null}
                  {meal.fixed.map((component) => (
                    <li key={component.id} className="flex items-center justify-between gap-2 py-1.5 text-sm" data-testid="meal-fixed">
                      <span>
                        {component.name_ar} <span className="text-xs text-muted-foreground">×{component.qty}</span>
                      </span>
                      <span className="num ms-auto text-xs text-muted-foreground">
                        {component.item_id && priceOf.has(component.item_id) ? money(priceOf.get(component.item_id)! * component.qty) : '—'}
                      </span>
                      <form action={removeComponentAction}>
                        <input type="hidden" name="mealId" value={meal.id} />
                        <input type="hidden" name="componentId" value={component.id} />
                        <button type="submit" aria-label={t('remove')} className="grid h-7 w-7 place-items-center rounded-md border text-destructive hover:bg-destructive/10">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
                <form action={addComponentAction} className="mt-2 flex flex-wrap items-center gap-2">
                  <input type="hidden" name="mealId" value={meal.id} />
                  {itemSelect('item_id')}
                  <input name="qty" inputMode="numeric" dir="ltr" defaultValue="1" aria-label={t('qty')} className="input h-9 w-16" />
                  <button type="submit" className="h-9 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground">{t('add')}</button>
                </form>
              </div>

              <div className="rounded-lg border p-3">
                <p className="text-sm font-semibold">{t('choices')}</p>
                <p className="hint-text">{t('choicesHint')}</p>
                {meal.choices.map((choice) => (
                  <div key={choice.id} className="mt-2 rounded-md border p-2" data-testid="meal-choice">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">
                        {choice.name_ar} <span className="text-xs font-normal text-muted-foreground">{choice.is_required ? t('required') : t('optional')}</span>
                      </p>
                      <form action={removeChoiceGroupAction}>
                        <input type="hidden" name="mealId" value={meal.id} />
                        <input type="hidden" name="groupId" value={choice.id} />
                        <button type="submit" aria-label={t('remove')} className="grid h-7 w-7 place-items-center rounded-md border text-destructive hover:bg-destructive/10">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    </div>
                    <ul className="mt-1 space-y-1">
                      {choice.options.map((option) => (
                        <li key={option.id} className="flex items-center justify-between gap-2 text-xs" data-testid="meal-choice-option">
                          <span>
                            {option.name_ar} {option.price_delta ? <span className="num text-muted-foreground">+{money(option.price_delta)}</span> : <span className="text-muted-foreground">{t('noExtra')}</span>}
                            {option.item_id && priceOf.has(option.item_id) ? (
                              <span className="num ms-1 text-[10px] text-muted-foreground">({t('aloneCosts', { price: money(priceOf.get(option.item_id)!) })})</span>
                            ) : null}
                          </span>
                          <form action={removeChoiceOptionAction}>
                            <input type="hidden" name="mealId" value={meal.id} />
                            <input type="hidden" name="optionId" value={option.id} />
                            <button type="submit" aria-label={t('remove')} className="grid h-6 w-6 place-items-center rounded border text-destructive hover:bg-destructive/10">
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </form>
                        </li>
                      ))}
                    </ul>
                    <form action={addChoiceOptionAction} className="mt-2 flex flex-wrap items-center gap-1.5">
                      <input type="hidden" name="mealId" value={meal.id} />
                      <input type="hidden" name="groupId" value={choice.id} />
                      {itemSelect('item_id', false)}
                      <input name="name" maxLength={40} placeholder={t('orName')} className="input h-9 w-28" />
                      <input name="price" inputMode="decimal" dir="ltr" placeholder={t('extraPrice')} className="input h-9 w-20" />
                      <button type="submit" className="h-9 rounded-lg border px-2.5 text-xs font-semibold hover:bg-muted">{t('add')}</button>
                    </form>
                  </div>
                ))}
                <form action={addChoiceGroupAction} className="mt-2 flex flex-wrap items-center gap-2">
                  <input type="hidden" name="mealId" value={meal.id} />
                  <input name="name" required maxLength={40} placeholder={t('choiceName')} className="input h-9 min-w-0 flex-1" />
                  <label className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" name="required" defaultChecked className="h-3.5 w-3.5 accent-[hsl(var(--primary))]" />
                    {t('required')}
                  </label>
                  <button type="submit" className="h-9 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground">{t('addChoice')}</button>
                </form>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
