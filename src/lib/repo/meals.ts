import { all, newId, one, run } from '../db';
import type { MenuItem } from '../types';
import { RepoError, ts } from './core';
import { createMenuItem, createOption, createOptionGroup, mapMenuItem } from './menu';

/**
 * Meals (combos). A meal is a menu item of kind 'meal': it has one price, fixed
 * items (meal_components) and choices, which are its own option groups whose
 * options may point at the menu item they stand for.
 */

export interface MealComponent {
  id: string;
  item_id: string | null;
  name_ar: string;
  name_en: string | null;
  qty: number;
}

export interface MealChoice {
  id: string;
  name_ar: string;
  is_required: boolean;
  options: { id: string; name_ar: string; price_delta: number; item_id: string | null }[];
}

export interface Meal extends MenuItem {
  fixed: MealComponent[];
  choices: MealChoice[];
}

async function ownMeal(merchantId: string, mealId: string) {
  const row = await one<{ id: string }>("select id from menu_items where id = ? and merchant_id = ? and kind = 'meal'", [mealId, merchantId]);
  if (!row) throw new RepoError('meals.missing');
}

export async function listMeals(merchantId: string): Promise<Meal[]> {
  const [rows, components, groups, options] = await Promise.all([
    all<Record<string, unknown>>("select * from menu_items where merchant_id = ? and kind = 'meal' order by created_at asc", [merchantId]),
    all<Record<string, unknown>>('select * from meal_components where merchant_id = ? order by sort_order asc', [merchantId]),
    all<Record<string, unknown>>(
      `select g.* from menu_item_option_groups g join menu_items i on i.id = g.item_id
        where g.merchant_id = ? and i.kind = 'meal' order by g.sort_order asc`,
      [merchantId]
    ),
    all<Record<string, unknown>>(
      `select o.* from menu_item_options o join menu_item_option_groups g on g.id = o.group_id join menu_items i on i.id = g.item_id
        where o.merchant_id = ? and i.kind = 'meal' order by o.sort_order asc`,
      [merchantId]
    ),
  ]);
  return rows.map((row) => {
    const meal = mapMenuItem(row);
    return {
      ...meal,
      fixed: components
        .filter((component) => String(component.meal_id) === meal.id)
        .map((component) => ({
          id: String(component.id),
          item_id: (component.item_id as string) ?? null,
          name_ar: String(component.name_ar),
          name_en: (component.name_en as string) ?? null,
          qty: Number(component.qty ?? 1),
        })),
      choices: groups
        .filter((group) => String(group.item_id) === meal.id)
        .map((group) => ({
          id: String(group.id),
          name_ar: String(group.name_ar),
          is_required: Number(group.is_required ?? 0) === 1,
          options: options
            .filter((option) => String(option.group_id) === String(group.id))
            .map((option) => ({
              id: String(option.id),
              name_ar: String(option.name_ar),
              price_delta: Number(option.price_delta ?? 0),
              item_id: (option.item_id as string) ?? null,
            })),
        })),
    };
  });
}

export async function createMeal(
  merchantId: string,
  input: { section_id: string; name_ar: string; name_en: string | null; description_ar: string | null; price: number }
): Promise<string> {
  const id = await createMenuItem(merchantId, {
    section_id: input.section_id,
    name_ar: input.name_ar,
    name_en: input.name_en,
    description_ar: input.description_ar,
    description_en: null,
    price: input.price,
    is_available: true,
  });
  await run("update menu_items set kind = 'meal' where id = ? and merchant_id = ?", [id, merchantId]);
  return id;
}

export async function setMealPrice(merchantId: string, mealId: string, price: number): Promise<void> {
  await ownMeal(merchantId, mealId);
  await run('update menu_items set price = ?, updated_at = ? where id = ? and merchant_id = ?', [price, ts(), mealId, merchantId]);
}

export async function addMealComponent(merchantId: string, mealId: string, itemId: string, qty: number): Promise<void> {
  await ownMeal(merchantId, mealId);
  const item = await one<{ id: string; name_ar: string; name_en: string | null }>(
    "select id, name_ar, name_en from menu_items where id = ? and merchant_id = ? and kind = 'item'",
    [itemId, merchantId]
  );
  if (!item) throw new RepoError('meals.itemMissing');
  const last = await one<{ n: number }>('select coalesce(max(sort_order), 0) as n from meal_components where meal_id = ?', [mealId]);
  await run(
    'insert into meal_components (id, merchant_id, meal_id, item_id, name_ar, name_en, qty, sort_order) values (?, ?, ?, ?, ?, ?, ?, ?)',
    [newId(), merchantId, mealId, item.id, item.name_ar, item.name_en, Math.max(1, Math.min(20, Math.floor(qty) || 1)), Number(last?.n ?? 0) + 1]
  );
}

export async function removeMealComponent(merchantId: string, componentId: string): Promise<void> {
  await run('delete from meal_components where id = ? and merchant_id = ?', [componentId, merchantId]);
}

/** A choice: "pick a drink", required or not, one option only. */
export async function addMealChoiceGroup(merchantId: string, mealId: string, name: string, required: boolean): Promise<void> {
  await ownMeal(merchantId, mealId);
  await createOptionGroup(merchantId, mealId, { name, kind: 'single', is_required: required });
}

/** An option of a choice: a menu item (named after it) or free text, with an optional extra price. */
export async function addMealChoiceOption(
  merchantId: string,
  mealId: string,
  groupId: string,
  input: { item_id: string | null; name: string | null; price_delta: number }
): Promise<void> {
  await ownMeal(merchantId, mealId);
  let name = (input.name ?? '').trim();
  let itemId: string | null = null;
  if (input.item_id) {
    const item = await one<{ id: string; name_ar: string }>("select id, name_ar from menu_items where id = ? and merchant_id = ? and kind = 'item'", [input.item_id, merchantId]);
    if (!item) throw new RepoError('meals.itemMissing');
    itemId = item.id;
    name = name || item.name_ar;
  }
  if (!name) throw new RepoError('meals.nameMissing');
  await createOption(merchantId, mealId, groupId, { name: name.slice(0, 40), price_delta: input.price_delta });
  if (itemId) {
    await run(
      `update menu_item_options set item_id = ? where id = (
         select id from menu_item_options where group_id = ? and merchant_id = ? order by sort_order desc limit 1)`,
      [itemId, groupId, merchantId]
    );
  }
}

export interface MealExtra {
  components: { name_ar: string; name_en: string | null; qty: number }[];
  save_amount: number | null;
  /** the items ordered one by one (fixed items plus the cheapest pick of each required choice), when known */
  separate: number | null;
}

/**
 * What the guest menu shows for meals: the fixed items, and what the meal saves
 * against its items ordered one by one (fixed items, plus the cheapest pick of
 * each required choice), when every part is a menu item with a price.
 */
export async function mealExtras(
  merchantId: string,
  items: MenuItem[]
): Promise<Map<string, MealExtra>> {
  const result = new Map<string, MealExtra>();
  const meals = items.filter((item) => item.kind === 'meal');
  if (meals.length === 0) return result;
  const [components, prices, choiceRows] = await Promise.all([
    all<Record<string, unknown>>('select meal_id, item_id, name_ar, name_en, qty from meal_components where merchant_id = ? order by sort_order asc', [merchantId]),
    all<{ id: string; price: number }>("select id, price from menu_items where merchant_id = ? and kind = 'item'", [merchantId]),
    all<Record<string, unknown>>(
      `select g.item_id as meal_id, g.id as group_id, g.is_required, o.item_id, o.price_delta
         from menu_item_option_groups g join menu_item_options o on o.group_id = g.id
        where g.merchant_id = ?`,
      [merchantId]
    ),
  ]);
  const priceOf = new Map(prices.map((row) => [String(row.id), Number(row.price)]));
  for (const meal of meals) {
    const mine = components.filter((component) => String(component.meal_id) === meal.id);
    let separate: number | null = 0;
    for (const component of mine) {
      const price = component.item_id ? priceOf.get(String(component.item_id)) : undefined;
      separate = separate === null || price === undefined ? null : separate + price * Number(component.qty ?? 1);
    }
    const groups = new Map<string, { required: boolean; prices: (number | null)[] }>();
    for (const row of choiceRows.filter((entry) => String(entry.meal_id) === meal.id)) {
      const group = groups.get(String(row.group_id)) ?? { required: Number(row.is_required ?? 0) === 1, prices: [] };
      const price = row.item_id ? priceOf.get(String(row.item_id)) : undefined;
      // what that pick costs on its own, against what it adds to the meal
      group.prices.push(price === undefined ? null : price - Number(row.price_delta ?? 0));
      groups.set(String(row.group_id), group);
    }
    for (const group of groups.values()) {
      if (!group.required || separate === null) continue;
      if (group.prices.some((price) => price === null)) separate = null;
      else separate += Math.min(...(group.prices as number[]));
    }
    const save = separate !== null && mine.length > 0 ? Math.round((separate - meal.price) * 100) / 100 : null;
    result.set(meal.id, {
      components: mine.map((component) => ({
        name_ar: String(component.name_ar),
        name_en: (component.name_en as string) ?? null,
        qty: Number(component.qty ?? 1),
      })),
      save_amount: save !== null && save > 0 ? save : null,
      separate: separate !== null && mine.length > 0 ? Math.round(separate * 100) / 100 : null,
    });
  }
  return result;
}

/** A meal's contents as one line for the order: "Club sandwich ×1 · Fries ×1". */
export async function mealContents(merchantId: string, mealIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (mealIds.length === 0) return result;
  const rows = await all<Record<string, unknown>>(
    `select meal_id, name_ar, qty from meal_components where merchant_id = ? and meal_id in (${mealIds.map(() => '?').join(',')}) order by sort_order asc`,
    [merchantId, ...mealIds]
  );
  for (const id of mealIds) {
    const parts = rows.filter((row) => String(row.meal_id) === id).map((row) => `${String(row.name_ar)} ×${Number(row.qty ?? 1)}`);
    if (parts.length) result.set(id, parts.join(' · '));
  }
  return result;
}
