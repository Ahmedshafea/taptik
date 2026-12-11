import { all, newId, one, run } from '../db';
import type { MenuOptionGroup } from '../types';
import { RepoError, ts } from './core';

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
}

export interface AddonGroup {
  id: string;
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
  input: { name_ar: string; name_en: string | null; min_pick: number; max_pick: number | null }
): Promise<string> {
  const pick = clampPick(input.min_pick, input.max_pick);
  const last = await one<{ n: number }>('select coalesce(max(sort_order), 0) as n from addon_groups where merchant_id = ?', [merchantId]);
  const id = newId();
  const time = ts();
  await run(
    `insert into addon_groups (id, merchant_id, name_ar, name_en, min_pick, max_pick, sort_order, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, merchantId, input.name_ar, input.name_en, pick.min, pick.max, Number(last?.n ?? 0) + 1, time, time]
  );
  return id;
}

export async function updateAddonGroup(
  merchantId: string,
  groupId: string,
  input: { name_ar: string; name_en: string | null; min_pick: number; max_pick: number | null }
): Promise<void> {
  await ownGroup(merchantId, groupId);
  const pick = clampPick(input.min_pick, input.max_pick);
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
  const items = itemIds.length
    ? (await all<{ id: string }>(`select id from menu_items where merchant_id = ? and id in (${itemIds.map(() => '?').join(',')})`, [merchantId, ...itemIds])).map((row) => row.id)
    : [];
  const sections = sectionIds.length
    ? (await all<{ id: string }>(`select id from menu_sections where merchant_id = ? and id in (${sectionIds.map(() => '?').join(',')})`, [merchantId, ...sectionIds])).map((row) => row.id)
    : [];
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
  const shaped = new Map<string, MenuOptionGroup>();
  for (const group of groups) {
    const id = String(group.id);
    const groupOptions = options
      .filter((option) => String(option.group_id) === id)
      .map((option) => ({
        id: String(option.id),
        name_ar: String(option.name_ar),
        name_en: (option.name_en as string) ?? null,
        price_delta: Number(option.price_delta ?? 0),
        is_default: false,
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
    // in the library's order
    const list = [...shaped.values()].filter((group) => ids.has(group.id));
    if (list.length) result.set(item.id, list);
  }
  return result;
}

export { pickRange } from '../addon-picks';
