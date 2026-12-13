import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { libraryGroupsForItems } from './addons';
import { activeOffers } from './offers';
import { activeOrderOffers } from './order-offers';
import { mealExtras } from './meals';
import { merchantTimeZone } from '../timezone';
import { all, newId, one, PUBLIC_MENU_TAG, run } from '../db';
import type { MenuItem, MenuOptionGroup, MenuSection, MenuSectionWithItems, PublicMenu } from '../types';
import { overLimit } from '../billing/entitlements';
import { decodeSlug } from '../slug';
import { releaseMedia } from '../uploads';
import { RepoError, bool, ts } from './core';
import { getAppBaseUrl } from './join';
import { getActiveProgram } from './programs';

/* ------------------------------------------------------------- digital menu */

export function mapMenuSection(row: Record<string, unknown>): MenuSection {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    name_ar: String(row.name_ar),
    name_en: (row.name_en as string) ?? null,
    icon: (row.icon as string) ?? null,
    sort_order: Number(row.sort_order ?? 0),
    is_active: bool(row.is_active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function mapMenuItem(row: Record<string, unknown>): MenuItem {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    section_id: String(row.section_id),
    name_ar: String(row.name_ar),
    name_en: (row.name_en as string) ?? null,
    description_ar: (row.description_ar as string) ?? null,
    description_en: (row.description_en as string) ?? null,
    price: Number(row.price ?? 0),
    image_url: (row.image_url as string) ?? null,
    icon: (row.icon as string) ?? null,
    badge: row.badge === 'new' || row.badge === 'featured' ? row.badge : null,
    prep_minutes: row.prep_minutes === null || row.prep_minutes === undefined ? null : Number(row.prep_minutes),
    calories: row.calories === null || row.calories === undefined ? null : Number(row.calories),
    is_available: bool(row.is_available),
    kind: row.kind === 'meal' ? 'meal' : 'item',
    sort_order: Number(row.sort_order ?? 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

/** Sections in display order, each with its items in display order. */
export async function listMenu(merchantId: string): Promise<MenuSectionWithItems[]> {
  const sections = (
    await all<Record<string, unknown>>(
      'select * from menu_sections where merchant_id = ? order by sort_order asc, created_at asc',
      [merchantId]
    )
  ).map(mapMenuSection);
  const items = (
    await all<Record<string, unknown>>(
      'select * from menu_items where merchant_id = ? order by sort_order asc, created_at asc',
      [merchantId]
    )
  ).map(mapMenuItem);

  return sections.map((section) => ({
    ...section,
    items: items.filter((item) => item.section_id === section.id),
  }));
}

export async function createMenuSection(
  merchantId: string,
  input: { name_ar: string; name_en: string | null; icon?: string | null }
): Promise<void> {
  const last = await one<{ n: number }>(
    'select coalesce(max(sort_order), 0) as n from menu_sections where merchant_id = ?',
    [merchantId]
  );
  const time = ts();
  await run(
    `insert into menu_sections (id, merchant_id, name_ar, name_en, icon, sort_order, is_active, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [newId(), merchantId, input.name_ar, input.name_en, input.icon ?? null, Number(last?.n ?? 0) + 1, time, time]
  );
}

export async function updateMenuSection(
  merchantId: string,
  sectionId: string,
  input: { name_ar: string; name_en: string | null; icon?: string | null }
): Promise<void> {
  await run(
    'update menu_sections set name_ar = ?, name_en = ?, icon = coalesce(?, icon), updated_at = ? where id = ? and merchant_id = ?',
    [input.name_ar, input.name_en, input.icon ?? null, ts(), sectionId, merchantId]
  );
}

export async function setSectionIcon(merchantId: string, sectionId: string, icon: string | null): Promise<void> {
  await run('update menu_sections set icon = ?, updated_at = ? where id = ? and merchant_id = ?', [
    icon,
    ts(),
    sectionId,
    merchantId,
  ]);
}

/** Customer-menu look: theme and brand colour live on the merchant. */
export async function updateMenuAppearance(
  merchantId: string,
  input: { menu_theme: 'dark' | 'light'; brand_color: string | null }
): Promise<void> {
  await run('update merchants set menu_theme = ?, brand_color = ?, updated_at = ? where id = ?', [
    input.menu_theme,
    input.brand_color,
    ts(),
    merchantId,
  ]);
}

export async function deleteMenuSection(merchantId: string, sectionId: string): Promise<void> {
  await run('delete from menu_items where section_id = ? and merchant_id = ?', [sectionId, merchantId]);
  await run('delete from menu_sections where id = ? and merchant_id = ?', [sectionId, merchantId]);
}

/** Swaps sort_order with the neighbour above or below, inside the same merchant. */
export async function moveWithin(
  table: 'menu_sections' | 'menu_items',
  merchantId: string,
  id: string,
  direction: 'up' | 'down',
  extraWhere = '',
  extraParams: string[] = []
): Promise<void> {
  const rows = await all<Record<string, unknown>>(
    `select id, sort_order from ${table} where merchant_id = ? ${extraWhere} order by sort_order asc, created_at asc`,
    [merchantId, ...extraParams]
  );
  const index = rows.findIndex((row) => String(row.id) === id);
  if (index < 0) return;
  const swapWith = direction === 'up' ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= rows.length) return;

  const a = rows[index];
  const b = rows[swapWith];
  await run(`update ${table} set sort_order = ? where id = ? and merchant_id = ?`, [
    Number(b.sort_order ?? 0),
    String(a.id),
    merchantId,
  ]);
  await run(`update ${table} set sort_order = ? where id = ? and merchant_id = ?`, [
    Number(a.sort_order ?? 0),
    String(b.id),
    merchantId,
  ]);
}

export async function moveMenuSection(merchantId: string, sectionId: string, direction: 'up' | 'down') {
  await moveWithin('menu_sections', merchantId, sectionId, direction);
}

export async function moveMenuItem(merchantId: string, itemId: string, direction: 'up' | 'down') {
  const item = await one<Record<string, unknown>>(
    'select section_id from menu_items where id = ? and merchant_id = ?',
    [itemId, merchantId]
  );
  if (!item) return;
  await moveWithin('menu_items', merchantId, itemId, direction, 'and section_id = ?', [String(item.section_id)]);
}

export interface MenuItemInput {
  section_id: string;
  name_ar: string;
  name_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  price: number;
  is_available: boolean;
  badge?: 'new' | 'featured' | null;
  prep_minutes?: number | null;
  calories?: number | null;
  /** A key from lib/menu-icons, or null to use the section's icon. */
  icon?: string | null;
}

export async function assertSection(merchantId: string, sectionId: string): Promise<void> {
  const section = await one<{ id: string }>(
    'select id from menu_sections where id = ? and merchant_id = ?',
    [sectionId, merchantId]
  );
  if (!section) throw new RepoError('menu.section_missing');
}

export async function createMenuItem(merchantId: string, input: MenuItemInput): Promise<string> {
  await assertSection(merchantId, input.section_id);
  if (await overLimit(merchantId, 'items')) throw new RepoError('menu.plan_item_limit');
  const last = await one<{ n: number }>(
    'select coalesce(max(sort_order), 0) as n from menu_items where merchant_id = ? and section_id = ?',
    [merchantId, input.section_id]
  );
  const time = ts();
  const itemId = newId();
  await run(
    `insert into menu_items (id, merchant_id, section_id, name_ar, name_en, description_ar, description_en, price,
                             image_url, badge, prep_minutes, calories, is_available, sort_order, created_at, updated_at, icon)
     values (?, ?, ?, ?, ?, ?, ?, ?, null, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      itemId,
      merchantId,
      input.section_id,
      input.name_ar,
      input.name_en,
      input.description_ar,
      input.description_en,
      input.price,
      input.badge ?? null,
      input.prep_minutes ?? null,
      input.calories ?? null,
      input.is_available ? 1 : 0,
      Number(last?.n ?? 0) + 1,
      time,
      time,
      input.icon ?? null,
    ]
  );
  return itemId;
}

export async function updateMenuItem(
  merchantId: string,
  itemId: string,
  input: Omit<MenuItemInput, 'section_id'>
): Promise<void> {
  await run(
    `update menu_items
        set name_ar = ?, name_en = ?, description_ar = ?, description_en = ?, price = ?, badge = ?,
            prep_minutes = ?, calories = ?, is_available = ?, icon = ?, updated_at = ?
      where id = ? and merchant_id = ?`,
    [
      input.name_ar,
      input.name_en,
      input.description_ar,
      input.description_en,
      input.price,
      input.badge ?? null,
      input.prep_minutes ?? null,
      input.calories ?? null,
      input.is_available ? 1 : 0,
      input.icon ?? null,
      ts(),
      itemId,
      merchantId,
    ]
  );
}

export async function setMenuItemAvailability(
  merchantId: string,
  itemId: string,
  available: boolean
): Promise<void> {
  await run('update menu_items set is_available = ?, updated_at = ? where id = ? and merchant_id = ?', [
    available ? 1 : 0,
    ts(),
    itemId,
    merchantId,
  ]);
}

/**
 * Saves the order of one section's items exactly as the merchant dropped them.
 * Every write is scoped to the merchant and to that section.
 */
export async function reorderMenuItems(merchantId: string, sectionId: string, orderedIds: string[]): Promise<void> {
  const time = ts();
  for (let index = 0; index < orderedIds.length; index += 1) {
    await run(
      'update menu_items set sort_order = ?, updated_at = ? where id = ? and merchant_id = ? and section_id = ?',
      [index + 1, time, orderedIds[index], merchantId, sectionId]
    );
  }
}

export async function setMenuItemImage(
  merchantId: string,
  itemId: string,
  imageUrl: string | null
): Promise<void> {
  const old = await one<{ image_url: string | null }>('select image_url from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  await run('update menu_items set image_url = ?, updated_at = ? where id = ? and merchant_id = ?', [
    imageUrl,
    ts(),
    itemId,
    merchantId,
  ]);
  if (old?.image_url && old.image_url !== imageUrl) await releaseMedia(old.image_url);
}

export async function deleteMenuItem(merchantId: string, itemId: string): Promise<void> {
  const old = await one<{ image_url: string | null }>('select image_url from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  await run('delete from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  await releaseMedia(old?.image_url);
}

export async function menuUrlFor(menuSlug: string | null): Promise<string> {
  const base = await getAppBaseUrl();
  const value = (menuSlug ?? '').trim();
  return value ? `${base}/m/${encodeURIComponent(value)}` : `${base}/m`;
}

/**
 * Public menu for one branch. No session: it only returns what a guest at the
 * table may see, and items marked unavailable are left out entirely.
 */
/**
 * The public menu for one branch slug. Wrapped in React's cache() so the page and
 * its generateMetadata share one read per request; outside rendering it reads fresh.
 */
export const getPublicMenu = cache((rawSlug: string) =>
  // next dev reads fresh, so a change made straight in the database shows at once
  process.env.NODE_ENV === 'production' ? cachedPublicMenu(rawSlug) : readPublicMenu(rawSlug)
);

/*
 * Across requests the menu is kept in Next's data cache (shared by every Vercel
 * instance) for up to 5 minutes. Any write to a table the menu is built from
 * clears it at once (db.ts calls revalidateTag), so an edit or a sold-out item
 * shows on the next visit. Order prices are never taken from here: orders are
 * priced from the database (priceOrderLines).
 */
export const cachedPublicMenu = unstable_cache((rawSlug: string) => readPublicMenu(rawSlug), ['public-menu-v1'], {
  tags: [PUBLIC_MENU_TAG],
  revalidate: 300,
});

export async function readPublicMenu(rawSlug: string): Promise<PublicMenu | null> {
  const slug = decodeSlug(rawSlug);
  if (!slug) return null;

  const branch = await one<Record<string, unknown>>(
    `select b.id, b.name, b.city, b.address, b.address_en, b.phone, b.menu_slug, b.merchant_id,
            m.name as merchant_name, m.logo_url, m.currency, m.phone as merchant_phone,
            m.menu_theme, m.brand_color, m.country, m.timezone
       from branches b
       join merchants m on m.id = b.merchant_id
      where b.menu_slug = ? and b.is_active = 1`,
    [slug]
  );
  if (!branch) return null;

  const merchantId = String(branch.merchant_id);
  // independent reads, sent together so the page waits for one round trip, not six
  const [sectionRows, itemRows, optionRows, program, ratingRow, siblings] = await Promise.all([
    all<Record<string, unknown>>(
      'select * from menu_sections where merchant_id = ? and is_active = 1 order by sort_order asc, created_at asc',
      [merchantId]
    ),
    all<Record<string, unknown>>(
      'select * from menu_items where merchant_id = ? and is_available = 1 order by sort_order asc, created_at asc',
      [merchantId]
    ),
    all<Record<string, unknown>>(
      `select g.id as group_id, g.item_id, g.name_ar, g.name_en, g.kind, g.is_required,
              o.id as option_id, o.name_ar as option_name_ar, o.name_en as option_name_en,
              o.price_delta, o.is_default
         from menu_item_option_groups g
         left join menu_item_options o on o.group_id = g.id
        where g.merchant_id = ?
        order by g.sort_order asc, o.sort_order asc`,
      [merchantId]
    ),
    getActiveProgram(merchantId),
    one<{ n: number; avg: number | null }>(
      'select count(*) as n, avg(rating)::float as avg from order_ratings where merchant_id = ?',
      [merchantId]
    ),
    all<{ name: string; city: string | null; menu_slug: string }>(
      `select name, city, menu_slug from branches
        where merchant_id = ? and is_active = 1 and menu_slug is not null and id <> ?
        order by created_at asc`,
      [merchantId, String(branch.id)]
    ),
  ]);
  const sections = sectionRows.map(mapMenuSection);
  const items = itemRows.map(mapMenuItem);
  const [library, meals] = await Promise.all([libraryGroupsForItems(merchantId, items), mealExtras(merchantId, items)]);

  const groupsByItem = new Map<string, MenuOptionGroup[]>();
  for (const row of optionRows) {
    const itemId = String(row.item_id);
    const list = groupsByItem.get(itemId) ?? [];
    const groupId = String(row.group_id);
    let group = list.find((entry) => entry.id === groupId);
    if (!group) {
      group = {
        id: groupId,
        name_ar: String(row.name_ar),
        name_en: (row.name_en as string) ?? null,
        kind: row.kind === 'multi' ? 'multi' : 'single',
        is_required: Number(row.is_required ?? 0) === 1,
        options: [],
      };
      list.push(group);
      groupsByItem.set(itemId, list);
    }
    if (row.option_id) {
      group.options.push({
        id: String(row.option_id),
        name_ar: String(row.option_name_ar),
        name_en: (row.option_name_en as string) ?? null,
        price_delta: Number(row.price_delta ?? 0),
        is_default: Number(row.is_default ?? 0) === 1,
      });
    }
  }

  return {
    merchant: {
      id: merchantId,
      name: String(branch.merchant_name),
      logo_url: (branch.logo_url as string) ?? null,
      currency: String(branch.currency),
      country: String(branch.country ?? ''),
      timezone: merchantTimeZone({ timezone: (branch.timezone as string) ?? null, country: (branch.country as string) ?? null }),
      phone: (branch.merchant_phone as string) ?? null,
      menu_theme: branch.menu_theme === 'light' ? 'light' : 'dark',
      brand_color: (branch.brand_color as string) ?? null,
    },
    branch: {
      id: String(branch.id),
      name: String(branch.name),
      city: (branch.city as string) ?? null,
      phone: (branch.phone as string) ?? null,
      menu_slug: String(branch.menu_slug),
      address: (branch.address as string) ?? null,
      address_en: (branch.address_en as string) ?? null,
    },
    sections: sections
      .map((section) => ({
        id: section.id,
        name_ar: section.name_ar,
        name_en: section.name_en,
        icon: section.icon,
        items: items
          .filter((item) => item.section_id === section.id)
          // A group with no options yet is hidden: shown as required, it would make the item impossible to order.
          .map((item) => ({
            ...item,
            ...(meals.get(item.id) ?? {}),
            option_groups: [
              ...(groupsByItem.get(item.id) ?? []).filter((group) => group.options.length > 0),
              ...(library.get(item.id) ?? []),
            ],
          })),
      }))
      .filter((section) => section.items.length > 0),
    loyalty_slug: program?.join_enabled ? program.slug : null,
    // shown once a few guests have rated, so one early rating does not stand for the shop
    rating: ratingRow && Number(ratingRow.n) >= 3 ? { average: Number(ratingRow.avg ?? 0), count: Number(ratingRow.n) } : null,
    other_branches: siblings,
    offers: await activeOffers(merchantId),
    order_offers: await activeOrderOffers(merchantId),
  };
}

/* ------------------------------------------------------- menu item options */

export async function listItemOptionGroups(
  merchantId: string,
  itemId: string
): Promise<{ id: string; name_ar: string; kind: 'single' | 'multi'; is_required: boolean; options: { id: string; name_ar: string; price_delta: number }[] }[]> {
  const groups = await all<Record<string, unknown>>(
    'select * from menu_item_option_groups where merchant_id = ? and item_id = ? order by sort_order asc',
    [merchantId, itemId]
  );
  const options = await all<Record<string, unknown>>(
    `select o.* from menu_item_options o join menu_item_option_groups g on g.id = o.group_id
      where o.merchant_id = ? and g.item_id = ? order by o.sort_order asc`,
    [merchantId, itemId]
  );
  return groups.map((group) => ({
    id: String(group.id),
    name_ar: String(group.name_ar),
    kind: group.kind === 'multi' ? 'multi' : 'single',
    is_required: Number(group.is_required ?? 0) === 1,
    options: options
      .filter((option) => String(option.group_id) === String(group.id))
      .map((option) => ({
        id: String(option.id),
        name_ar: String(option.name_ar),
        price_delta: Number(option.price_delta ?? 0),
      })),
  }));
}

export async function createOptionGroup(
  merchantId: string,
  itemId: string,
  input: { name: string; kind: 'single' | 'multi'; is_required: boolean }
): Promise<void> {
  const owns = await one<{ id: string }>('select id from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  if (!owns) throw new RepoError('menu.itemMissing');
  const count = await one<{ n: number }>(
    'select coalesce(max(sort_order), 0) as n from menu_item_option_groups where item_id = ?',
    [itemId]
  );
  await run(
    'insert into menu_item_option_groups (id, merchant_id, item_id, name_ar, name_en, kind, is_required, sort_order) values (?, ?, ?, ?, null, ?, ?, ?)',
    [newId(), merchantId, itemId, input.name, input.kind, input.is_required ? 1 : 0, Number(count?.n ?? 0) + 1]
  );
}

export async function createOption(
  merchantId: string,
  itemId: string,
  groupId: string,
  input: { name: string; price_delta: number }
): Promise<void> {
  const owns = await one<{ id: string }>(
    'select id from menu_item_option_groups where id = ? and item_id = ? and merchant_id = ?',
    [groupId, itemId, merchantId]
  );
  if (!owns) throw new RepoError('menu.itemMissing');
  const count = await one<{ n: number }>(
    'select coalesce(max(sort_order), 0) as n from menu_item_options where group_id = ?',
    [groupId]
  );
  await run(
    'insert into menu_item_options (id, merchant_id, group_id, name_ar, name_en, price_delta, is_default, sort_order) values (?, ?, ?, ?, null, ?, 0, ?)',
    [newId(), merchantId, groupId, input.name, input.price_delta, Number(count?.n ?? 0) + 1]
  );
}

export async function deleteOptionGroup(merchantId: string, groupId: string): Promise<void> {
  await run('delete from menu_item_options where group_id = ? and merchant_id = ?', [groupId, merchantId]);
  await run('delete from menu_item_option_groups where id = ? and merchant_id = ?', [groupId, merchantId]);
}

export async function deleteOption(merchantId: string, optionId: string): Promise<void> {
  await run('delete from menu_item_options where id = ? and merchant_id = ?', [optionId, merchantId]);
}

export async function getMenuItem(merchantId: string, itemId: string): Promise<MenuItem | null> {
  const row = await one<Record<string, unknown>>('select * from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  return row ? mapMenuItem(row) : null;
}
