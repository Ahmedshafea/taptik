import { all, newId, one, run } from '../db';
import { AUDIENCES, type GuestHistory, type OfferAudience, type OrderMode, type OrderOffer, type OrderOfferType } from '../order-offers';
import { ownMenuIds, RepoError, ts } from './core';

export interface OrderOfferRow extends OrderOffer {
  is_active: boolean;
  created_at: string;
}

export interface OrderOfferInput {
  name_ar: string;
  name_en: string | null;
  type: OrderOfferType;
  min_subtotal: number;
  kind: 'percent' | 'amount' | null;
  value: number | null;
  max_discount: number | null;
  gift_item_id: string | null;
  modes: OrderMode[];
  buy_qty?: number | null;
  get_qty?: number | null;
  bundle_qty?: number | null;
  bundle_price?: number | null;
  same_item?: boolean;
  target_sections?: string[];
  target_items?: string[];
  starts_on: string | null;
  ends_on: string | null;
  daily_from: string | null;
  daily_to: string | null;
  weekdays?: string | null;
  is_active: boolean;
  audience?: OfferAudience;
  audience_days?: number | null;
  audience_amount?: number | null;
}

const MODES: OrderMode[] = ['dine_in', 'pickup', 'delivery'];

async function load(merchantId: string, activeOnly: boolean): Promise<OrderOfferRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select o.*, i.name_ar as gift_name_ar, i.name_en as gift_name_en, i.price as gift_item_price, i.is_available as gift_available
       from order_offers o left join menu_items i on i.id = o.gift_item_id
      where o.merchant_id = ? ${activeOnly ? 'and o.is_active = 1' : ''}
      order by o.created_at desc`,
    [merchantId]
  );
  return rows.map((row) => {
    const giftOk = row.gift_name_ar !== null && row.gift_name_ar !== undefined && Number(row.gift_available ?? 0) === 1;
    return {
      id: String(row.id),
      name_ar: String(row.name_ar),
      name_en: (row.name_en as string) ?? null,
      type: (['free_delivery', 'order_discount', 'gift', 'buy_x_get_y', 'bundle_price'].includes(String(row.type)) ? row.type : 'order_discount') as OrderOfferType,
      buy_qty: row.buy_qty === null || row.buy_qty === undefined ? null : Number(row.buy_qty),
      get_qty: row.get_qty === null || row.get_qty === undefined ? null : Number(row.get_qty),
      bundle_qty: row.bundle_qty === null || row.bundle_qty === undefined ? null : Number(row.bundle_qty),
      bundle_price: row.bundle_price === null || row.bundle_price === undefined ? null : Number(row.bundle_price),
      same_item: Number(row.same_item ?? 0) === 1,
      target_sections: String(row.target_sections ?? '').split(',').filter(Boolean),
      target_items: String(row.target_items ?? '').split(',').filter(Boolean),
      min_subtotal: Number(row.min_subtotal ?? 0),
      kind: row.kind === 'amount' ? 'amount' : row.kind === 'percent' ? 'percent' : null,
      value: row.value === null || row.value === undefined ? null : Number(row.value),
      max_discount: row.max_discount === null || row.max_discount === undefined ? null : Number(row.max_discount),
      gift_item_id: (row.gift_item_id as string) ?? null,
      gift_name_ar: (row.gift_name_ar as string) ?? null,
      gift_name_en: (row.gift_name_en as string) ?? null,
      // a sold-out or deleted gift is not offered
      gift_price: giftOk ? Number(row.gift_item_price ?? 0) : null,
      modes: String(row.modes ?? '')
        .split(',')
        .filter((mode): mode is OrderMode => (MODES as string[]).includes(mode)),
      starts_on: (row.starts_on as string) || null,
      ends_on: (row.ends_on as string) || null,
      daily_from: (row.daily_from as string) || null,
      daily_to: (row.daily_to as string) || null,
      weekdays: (row.weekdays as string) || null,
      audience: (AUDIENCES as string[]).includes(String(row.audience)) ? (row.audience as OfferAudience) : 'all',
      audience_days: row.audience_days === null || row.audience_days === undefined ? null : Number(row.audience_days),
      audience_amount: row.audience_amount === null || row.audience_amount === undefined ? null : Number(row.audience_amount),
      is_active: Number(row.is_active ?? 1) === 1,
      created_at: String(row.created_at),
    };
  });
}

export function listOrderOffers(merchantId: string): Promise<OrderOfferRow[]> {
  return load(merchantId, false);
}

export async function activeOrderOffers(merchantId: string): Promise<OrderOffer[]> {
  return (await load(merchantId, true)).map(({ is_active: _active, created_at: _created, ...offer }) => offer);
}

/** The quantity columns as stored: only for the two quantity kinds, ids kept to the shop's own. */
async function quantityColumns(merchantId: string, input: OrderOfferInput) {
  const quantity = input.type === 'buy_x_get_y' || input.type === 'bundle_price';
  if (!quantity) return [null, null, null, null, 0, null, null] as const;
  const sections = await ownMenuIds(merchantId, 'menu_sections', input.target_sections ?? []);
  const items = await ownMenuIds(merchantId, 'menu_items', input.target_items ?? []);
  return [
    input.type === 'buy_x_get_y' ? input.buy_qty ?? 1 : null,
    input.type === 'buy_x_get_y' ? input.get_qty ?? 1 : null,
    input.type === 'bundle_price' ? input.bundle_qty ?? 2 : null,
    input.type === 'bundle_price' ? input.bundle_price ?? 0 : null,
    input.same_item ? 1 : 0,
    sections.join(',') || null,
    items.join(',') || null,
  ] as const;
}

async function checkGift(merchantId: string, input: OrderOfferInput) {
  if (input.type !== 'gift') return null;
  if (!input.gift_item_id) throw new RepoError('orderOffers.giftMissing');
  const item = await one<{ id: string }>('select id from menu_items where id = ? and merchant_id = ?', [input.gift_item_id, merchantId]);
  if (!item) throw new RepoError('orderOffers.giftMissing');
  return item.id;
}


/** Who the offer is for, stored with only the number its audience uses. */
async function saveAudience(merchantId: string, offerId: string, input: OrderOfferInput) {
  const audience = input.audience && AUDIENCES.includes(input.audience) ? input.audience : 'all';
  await run('update order_offers set audience = ?, audience_days = ?, audience_amount = ? where id = ? and merchant_id = ?', [
    audience,
    audience === 'lapsed' ? Math.max(1, Math.min(365, Math.round(Number(input.audience_days ?? 30)))) : null,
    audience === 'spent' ? Math.max(1, Number(input.audience_amount ?? 0)) : null,
    offerId,
    merchantId,
  ]);
}

/**
 * The history of one phone number at this shop, for targeted offers: orders
 * served (the one being placed is not served yet), the last one, what they paid,
 * and whether the number has a loyalty card. Matched however the number is typed.
 */
export async function guestHistory(merchantId: string, country: string | null, phone: string | null): Promise<GuestHistory | null> {
  if (!phone || !phone.replace(/\D/g, '')) return null;
  const row = await one<{ orders: number; last_order_at: string | null; spent: number; member: boolean }>(
    `with k as (select public.phone_key(?, ?) as key)
     select (select count(*) from orders o, k where o.merchant_id = ? and o.customer_key = k.key and o.status = 'served') as orders,
            (select max(o.created_at) from orders o, k where o.merchant_id = ? and o.customer_key = k.key and o.status = 'served') as last_order_at,
            (select coalesce(sum(o.total), 0) from orders o, k where o.merchant_id = ? and o.customer_key = k.key and o.status = 'served') as spent,
            exists (select 1 from customers c join cards d on d.customer_id = c.id and d.merchant_id = c.merchant_id, k
                     where c.merchant_id = ? and c.phone_key = k.key) as member
       from k where k.key is not null and k.key <> ''`,
    [country ?? '', phone, merchantId, merchantId, merchantId, merchantId]
  );
  if (!row) return null;
  return {
    orders: Number(row.orders ?? 0),
    last_order_at: row.last_order_at ? String(row.last_order_at) : null,
    spent: Number(row.spent ?? 0),
    member: row.member === true || Number(row.member) === 1,
  };
}

export async function createOrderOffer(merchantId: string, input: OrderOfferInput): Promise<string> {
  const gift = await checkGift(merchantId, input);
  const id = newId();
  const time = ts();
  const quantity = await quantityColumns(merchantId, input);
  await run(
    `insert into order_offers (id, merchant_id, name_ar, name_en, type, min_subtotal, kind, value, max_discount, gift_item_id, modes,
                               starts_on, ends_on, daily_from, daily_to, is_active, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      merchantId,
      input.name_ar,
      input.name_en,
      input.type,
      input.min_subtotal,
      input.type === 'order_discount' ? input.kind : null,
      input.type === 'order_discount' ? input.value : null,
      input.type === 'order_discount' && input.kind === 'percent' ? input.max_discount : null,
      gift,
      input.modes.join(','),
      input.starts_on,
      input.ends_on,
      input.daily_from,
      input.daily_to,
      input.is_active ? 1 : 0,
      time,
      time,
    ]
  );
  await run(
    `update order_offers set buy_qty = ?, get_qty = ?, bundle_qty = ?, bundle_price = ?, same_item = ?, target_sections = ?, target_items = ? where id = ?`,
    [...quantity, id]
  );
  await saveAudience(merchantId, id, input);
  await run('update order_offers set weekdays = ? where id = ? and merchant_id = ?', [input.weekdays || null, id, merchantId]);
  return id;
}

export async function updateOrderOffer(merchantId: string, offerId: string, input: OrderOfferInput): Promise<void> {
  const owns = await one<{ id: string }>('select id from order_offers where id = ? and merchant_id = ?', [offerId, merchantId]);
  if (!owns) throw new RepoError('orderOffers.missing');
  const gift = await checkGift(merchantId, input);
  await run(
    `update order_offers set name_ar = ?, name_en = ?, type = ?, min_subtotal = ?, kind = ?, value = ?, max_discount = ?, gift_item_id = ?, modes = ?,
            starts_on = ?, ends_on = ?, daily_from = ?, daily_to = ?, is_active = ?, updated_at = ?
      where id = ? and merchant_id = ?`,
    [
      input.name_ar,
      input.name_en,
      input.type,
      input.min_subtotal,
      input.type === 'order_discount' ? input.kind : null,
      input.type === 'order_discount' ? input.value : null,
      input.type === 'order_discount' && input.kind === 'percent' ? input.max_discount : null,
      gift,
      input.modes.join(','),
      input.starts_on,
      input.ends_on,
      input.daily_from,
      input.daily_to,
      input.is_active ? 1 : 0,
      ts(),
      offerId,
      merchantId,
    ]
  );
  const quantity = await quantityColumns(merchantId, input);
  await run(
    `update order_offers set buy_qty = ?, get_qty = ?, bundle_qty = ?, bundle_price = ?, same_item = ?, target_sections = ?, target_items = ? where id = ? and merchant_id = ?`,
    [...quantity, offerId, merchantId]
  );
  await saveAudience(merchantId, offerId, input);
  await run('update order_offers set weekdays = ? where id = ? and merchant_id = ?', [input.weekdays || null, offerId, merchantId]);
}

export async function setOrderOfferActive(merchantId: string, offerId: string, active: boolean): Promise<void> {
  await run('update order_offers set is_active = ?, updated_at = ? where id = ? and merchant_id = ?', [active ? 1 : 0, ts(), offerId, merchantId]);
}

export async function deleteOrderOffer(merchantId: string, offerId: string): Promise<void> {
  await run('delete from order_offers where id = ? and merchant_id = ?', [offerId, merchantId]);
}
