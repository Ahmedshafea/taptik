import { all, newId, one, run } from '../db';
import type { MenuOptionGroup } from '../types';
import { ownMenuIds, RepoError, ts } from './core';

/**
 * The add-ons library: a group made once (say "sandwich extras": tahini +5,
 * salad +10) and linked to items or to whole sections. On the guest menu and in
 * order pricing a linked group is just one more option group of the item.
 */

export interface AddonOption {
  id: string;
  name_ar: string;
  name_en: string | null;
  price_delta: number;
  is_available: boolean;
  /** starts ticked when the guest opens the item */
  is_default: boolean;
}

/** 'addons': each choice adds its price; 'variants' (sizes, types): each choice is the item's price, set per item */
export type AddonKind = 'addons' | 'variants';

export interface AddonGroup {
  id: string;
  kind: AddonKind;
  name_ar: string;
  name_en: string | null;
  min_pick: number;
  max_pick: number | null;
  options: AddonOption[];
  item_ids: string[];
  section_ids: string[];
}

export const MAX_ADDON_PICK = 20;

function clampPick(min: number, max: number | null): { min: number; max: number | null } {
  const low = Math.max(0, Math.min(MAX_ADDON_PICK, Math.floor(Number(min) || 0)));
  if (max === null || !Number.isFinite(max) || max <= 0) return { min: low, max: null };
  const high = Math.max(1, Math.min(MAX_ADDON_PICK, Math.floor(max)));
  return { min: Math.min(low, high), max: high };
}

export async function listAddonGroups(merchantId: string): Promise<AddonGroup[]> {
  const [groups, options, links] = await Promise.all([
    all<Record<string, unknown>>('select * from addon_groups where merchant_id = ? order by sort_order asc, created_at asc', [merchantId]),
    all<Record<string, unknown>>('select * from addon_options where merchant_id = ? order by sort_order asc', [merchantId]),
    all<Record<string, unknown>>('select group_id, item_id, section_id from addon_links where merchant_id = ?', [merchantId]),
  ]);
  return groups.map((group) => {
    const id = String(group.id);
    return {
      id,
      kind: group.kind === 'variants' ? ('variants' as const) : ('addons' as const),
      name_ar: String(group.name_ar),
      name_en: (group.name_en as string) ?? null,
      min_pick: Number(group.min_pick ?? 0),
      max_pick: group.max_pick === null || group.max_pick === undefined ? null : Number(group.max_pick),
      options: options
        .filter((option) => String(option.group_id) === id)
        .map((option) => ({
          id: String(option.id),
          name_ar: String(option.name_ar),
          name_en: (option.name_en as string) ?? null,
          price_delta: Number(option.price_delta ?? 0),
          is_available: Number(option.is_available ?? 1) === 1,
          is_default: Number(option.is_default ?? 0) === 1,
        })),
      item_ids: links.filter((link) => String(link.group_id) === id && link.item_id).map((link) => String(link.item_id)),
      section_ids: links.filter((link) => String(link.group_id) === id && link.section_id).map((link) => String(link.section_id)),
    };
  });
}

async function ownGroup(merchantId: string, groupId: string) {
  const row = await one<{ id: string }>('select id from addon_groups where id = ? and merchant_id = ?', [groupId, merchantId]);
  if (!row) throw new RepoError('addons.missing');
}

export async function createAddonGroup(
  merchantId: string,
  input: { name_ar: string; name_en: string | null; min_pick: number; max_pick: number | null; kind?: AddonKind }
): Promise<string> {
  const kind: AddonKind = input.kind === 'variants' ? 'variants' : 'addons';
  // a size or type: exactly one is picked
  const pick = kind === 'variants' ? { min: 1, max: 1 } : clampPick(input.min_pick, input.max_pick);
  const last = await one<{ n: number }>('select coalesce(max(sort_order), 0) as n from addon_groups where merchant_id = ?', [merchantId]);
  const id = newId();
  const time = ts();
  await run(
    `insert into addon_groups (id, merchant_id, kind, name_ar, name_en, min_pick, max_pick, sort_order, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, merchantId, kind, input.name_ar, input.name_en, pick.min, pick.max, Number(last?.n ?? 0) + 1, time, time]
  );
  return id;
}

export async function updateAddonGroup(
  merchantId: string,
  groupId: string,
  input: { name_ar: string; name_en: string | null; min_pick: number; max_pick: number | null }
): Promise<void> {
  await ownGroup(merchantId, groupId);
  const row = await one<{ kind: string }>('select kind from addon_groups where id = ? and merchant_id = ?', [groupId, merchantId]);
  const pick = row?.kind === 'variants' ? { min: 1, max: 1 } : clampPick(input.min_pick, input.max_pick);
  await run('update addon_groups set name_ar = ?, name_en = ?, min_pick = ?, max_pick = ?, updated_at = ? where id = ? and merchant_id = ?', [
    input.name_ar,
    input.name_en,
    pick.min,
    pick.max,
    ts(),
    groupId,
    merchantId,
  ]);
}

export interface AddonOptionRow {
  /** the choice's id, or '' for a new one */
  id: string;
  name_ar: string;
  price_delta: number;
  is_available: boolean;
  is_default: boolean;
}

/**
 * Saves a whole group as the editor shows it: its name and rule, and its choices in order.
 * Choices left out are removed; sizes and types carry no price here (it is set on each item)
 * and at most one starts ticked, as does a group where only one is picked.
 */
export async function saveAddonGroup(
  merchantId: string,
  input: { id: string | null; kind: AddonKind; name_ar: string; min_pick: number; max_pick: number | null; options: AddonOptionRow[] }
): Promise<string> {
  let groupId = input.id;
  let kind = input.kind;
  if (groupId) {
    await ownGroup(merchantId, groupId);
    // a group keeps its kind: the item prices of sizes depend on it
    const row = await one<{ kind: string; name_en: string | null }>('select kind, name_en from addon_groups where id = ? and merchant_id = ?', [groupId, merchantId]);
    kind = row?.kind === 'variants' ? 'variants' : 'addons';
    await updateAddonGroup(merchantId, groupId, { name_ar: input.name_ar, name_en: row?.name_en ?? null, min_pick: input.min_pick, max_pick: input.max_pick });
  } else {
    groupId = await createAddonGroup(merchantId, { name_ar: input.name_ar, name_en: null, min_pick: input.min_pick, max_pick: input.max_pick, kind });
  }
  const group = await one<{ max_pick: number | null }>('select max_pick from addon_groups where id = ?', [groupId]);
  const onlyOne = kind === 'variants' || Number(group?.max_pick ?? 0) === 1;

  const existing = new Set((await all<{ id: string }>('select id from addon_options where group_id = ? and merchant_id = ?', [groupId, merchantId])).map((row) => row.id));
  const kept = new Set<string>();
  let defaultTaken = false;
  for (const [index, option] of input.options.entries()) {
    const isDefault = option.is_default && option.is_available && !(onlyOne && defaultTaken);
    if (isDefault) defaultTaken = true;
    const price = kind === 'variants' ? 0 : option.price_delta;
    if (option.id && existing.has(option.id)) {
      kept.add(option.id);
      await run(
        'update addon_options set name_ar = ?, price_delta = ?, is_available = ?, is_default = ?, sort_order = ? where id = ? and merchant_id = ?',
        [option.name_ar, price, option.is_available ? 1 : 0, isDefault ? 1 : 0, index + 1, option.id, merchantId]
      );
    } else {
      await run(
        `insert into addon_options (id, merchant_id, group_id, name_ar, name_en, price_delta, is_available, is_default, sort_order)
         values (?, ?, ?, ?, null, ?, ?, ?, ?)`,
        [newId(), merchantId, groupId, option.name_ar, price, option.is_available ? 1 : 0, isDefault ? 1 : 0, index + 1]
      );
    }
  }
  for (const id of existing) {
    if (!kept.has(id)) await run('delete from addon_options where id = ? and merchant_id = ?', [id, merchantId]);
  }
  return groupId;
}

export async function deleteAddonGroup(merchantId: string, groupId: string): Promise<void> {
  await run('delete from addon_groups where id = ? and merchant_id = ?', [groupId, merchantId]);
}

export async function addAddonOption(
  merchantId: string,
  groupId: string,
  input: { name_ar: string; name_en: string | null; price_delta: number }
): Promise<void> {
  await ownGroup(merchantId, groupId);
  const last = await one<{ n: number }>('select coalesce(max(sort_order), 0) as n from addon_options where group_id = ?', [groupId]);
  await run(
    `insert into addon_options (id, merchant_id, group_id, name_ar, name_en, price_delta, is_available, sort_order)
     values (?, ?, ?, ?, ?, ?, 1, ?)`,
    [newId(), merchantId, groupId, input.name_ar, input.name_en, input.price_delta, Number(last?.n ?? 0) + 1]
  );
}

export async function updateAddonOption(
  merchantId: string,
  optionId: string,
  input: { name_ar: string; name_en: string | null; price_delta: number }
): Promise<void> {
  await run('update addon_options set name_ar = ?, name_en = ?, price_delta = ? where id = ? and merchant_id = ?', [
    input.name_ar,
    input.name_en,
    input.price_delta,
    optionId,
    merchantId,
  ]);
}

export async function setAddonOptionAvailable(merchantId: string, optionId: string, available: boolean): Promise<void> {
  await run('update addon_options set is_available = ? where id = ? and merchant_id = ?', [available ? 1 : 0, optionId, merchantId]);
}

export async function deleteAddonOption(merchantId: string, optionId: string): Promise<void> {
  await run('delete from addon_options where id = ? and merchant_id = ?', [optionId, merchantId]);
}

/** Replaces where a group shows: the items and the sections ticked, only the shop's own. */
export async function setAddonLinks(merchantId: string, groupId: string, itemIds: string[], sectionIds: string[]): Promise<void> {
  await ownGroup(merchantId, groupId);
  const items = await ownMenuIds(merchantId, 'menu_items', itemIds);
  const sections = await ownMenuIds(merchantId, 'menu_sections', sectionIds);
  await run('delete from addon_links where group_id = ? and merchant_id = ?', [groupId, merchantId]);
  for (const itemId of items) {
    await run('insert into addon_links (id, merchant_id, group_id, item_id, section_id) values (?, ?, ?, ?, null)', [newId(), merchantId, groupId, itemId]);
  }
  for (const sectionId of sections) {
    await run('insert into addon_links (id, merchant_id, group_id, item_id, section_id) values (?, ?, ?, null, ?)', [newId(), merchantId, groupId, sectionId]);
  }
}

/**
 * Which library groups an item has on its own (not through its section),
 * replaced from the item's screen. Groups linked to the item's section are
 * left as they are.
 */
export async function setItemAddonGroups(merchantId: string, itemId: string, groupIds: string[]): Promise<void> {
  const owned = groupIds.length
    ? (await all<{ id: string }>(`select id from addon_groups where merchant_id = ? and id in (${groupIds.map(() => '?').join(',')})`, [merchantId, ...groupIds])).map((row) => row.id)
    : [];
  await run('delete from addon_links where merchant_id = ? and item_id = ?', [merchantId, itemId]);
  for (const groupId of owned) {
    await run('insert into addon_links (id, merchant_id, group_id, item_id, section_id) values (?, ?, ?, ?, null)', [newId(), merchantId, groupId, itemId]);
  }
}

/**
 * The library groups each item gets, linked to the item itself or to its
 * section, with only the add-ons that are available. A group with nothing left
 * to pick is dropped, so a required group never makes an item impossible to order.
 */
export async function libraryGroupsForItems(
  merchantId: string,
  items: { id: string; section_id: string }[]
): Promise<Map<string, MenuOptionGroup[]>> {
  const result = new Map<string, MenuOptionGroup[]>();
  if (items.length === 0) return result;
  const links = await all<Record<string, unknown>>('select group_id, item_id, section_id from addon_links where merchant_id = ?', [merchantId]);
  if (links.length === 0) return result;
  const groupIds = [...new Set(links.map((link) => String(link.group_id)))];
  const [groups, options] = await Promise.all([
    all<Record<string, unknown>>(
      `select * from addon_groups where merchant_id = ? and id in (${groupIds.map(() => '?').join(',')}) order by sort_order asc, created_at asc`,
      [merchantId, ...groupIds]
    ),
    all<Record<string, unknown>>(
      `select * from addon_options where merchant_id = ? and is_available = 1 and group_id in (${groupIds.map(() => '?').join(',')}) order by sort_order asc`,
      [merchantId, ...groupIds]
    ),
  ]);
  // sizes and types: each item's own price for each choice
  const variantIds = groups.filter((group) => group.kind === 'variants').map((group) => String(group.id));
  const priceRows = variantIds.length
    ? await all<{ item_id: string; option_id: string; price: number }>(
        `select item_id, option_id, price from addon_item_prices where merchant_id = ? and item_id in (${items.map(() => '?').join(',')})`,
        [merchantId, ...items.map((item) => item.id)]
      )
    : [];
  const priceOf = new Map(priceRows.map((row) => [`${row.item_id}|${row.option_id}`, Number(row.price)]));
  const variantGroups = new Map<string, Record<string, unknown>>();
  const shaped = new Map<string, MenuOptionGroup>();
  for (const group of groups) {
    const id = String(group.id);
    if (group.kind === 'variants') {
      variantGroups.set(id, group);
      continue;
    }
    const groupOptions = options
      .filter((option) => String(option.group_id) === id)
      .map((option) => ({
        id: String(option.id),
        name_ar: String(option.name_ar),
        name_en: (option.name_en as string) ?? null,
        price_delta: Number(option.price_delta ?? 0),
        is_default: Number(option.is_default ?? 0) === 1,
      }));
    if (groupOptions.length === 0) continue;
    const min = Math.min(Number(group.min_pick ?? 0), groupOptions.length);
    const max = group.max_pick === null || group.max_pick === undefined ? null : Number(group.max_pick);
    shaped.set(id, {
      id,
      name_ar: String(group.name_ar),
      name_en: (group.name_en as string) ?? null,
      kind: max === 1 ? 'single' : 'multi',
      is_required: min > 0,
      min_pick: min,
      max_pick: max,
      options: groupOptions,
    });
  }
  for (const item of items) {
    const ids = new Set(
      links.filter((link) => String(link.item_id ?? '') === item.id || String(link.section_id ?? '') === item.section_id).map((link) => String(link.group_id))
    );
    // in the library's order; sizes and types first, each with this item's prices
    const list: MenuOptionGroup[] = [];
    for (const [id, group] of variantGroups) {
      if (!ids.has(id)) continue;
      const priced = options
        .filter((option) => String(option.group_id) === id && priceOf.has(`${item.id}|${String(option.id)}`))
        .map((option) => ({
          id: String(option.id),
          name_ar: String(option.name_ar),
          name_en: (option.name_en as string) ?? null,
          price_delta: priceOf.get(`${item.id}|${String(option.id)}`) ?? 0,
          is_default: Number(option.is_default ?? 0) === 1,
        }));
      // no price on this item for any choice: the group isn't offered on it
      if (priced.length === 0) continue;
      list.push({
        id,
        name_ar: String(group.name_ar),
        name_en: (group.name_en as string) ?? null,
        kind: 'single',
        is_required: true,
        min_pick: 1,
        max_pick: 1,
        sets_price: true,
        options: priced,
      });
    }
    list.push(...[...shaped.values()].filter((group) => ids.has(group.id)));
    if (list.length) result.set(item.id, list);
  }
  return result;
}

/** Every item's size/type prices: item id → option id → price. */
export async function allVariantPrices(merchantId: string): Promise<Record<string, Record<string, number>>> {
  const rows = await all<{ item_id: string; option_id: string; price: number }>('select item_id, option_id, price from addon_item_prices where merchant_id = ?', [merchantId]);
  const out: Record<string, Record<string, number>> = {};
  for (const row of rows) (out[row.item_id] ??= {})[row.option_id] = Number(row.price);
  return out;
}

/** This item's price for each size or type choice (option id → price). */
export async function itemVariantPrices(merchantId: string, itemId: string): Promise<Record<string, number>> {
  const rows = await all<{ option_id: string; price: number }>('select option_id, price from addon_item_prices where merchant_id = ? and item_id = ?', [merchantId, itemId]);
  return Object.fromEntries(rows.map((row) => [row.option_id, Number(row.price)]));
}

/**
 * Replaces this item's size/type prices. Only the shop's own variant choices are
 * kept; a choice left without a price is not offered on this item.
 */
export async function setItemVariantPrices(merchantId: string, itemId: string, prices: { option_id: string; price: number }[]): Promise<void> {
  const owned = prices.length
    ? new Set(
        (
          await all<{ id: string }>(
            `select o.id from addon_options o join addon_groups g on g.id = o.group_id
              where o.merchant_id = ? and g.kind = 'variants' and o.id in (${prices.map(() => '?').join(',')})`,
            [merchantId, ...prices.map((entry) => entry.option_id)]
          )
        ).map((row) => row.id)
      )
    : new Set<string>();
  await run('delete from addon_item_prices where merchant_id = ? and item_id = ?', [merchantId, itemId]);
  for (const entry of prices) {
    if (!owned.has(entry.option_id) || !Number.isFinite(entry.price) || entry.price < 0) continue;
    await run('insert into addon_item_prices (id, merchant_id, item_id, option_id, price) values (?, ?, ?, ?, ?)', [
      newId(),
      merchantId,
      itemId,
      entry.option_id,
      Math.round(entry.price * 100) / 100,
    ]);
  }
}

export { pickRange } from '../addon-picks';
