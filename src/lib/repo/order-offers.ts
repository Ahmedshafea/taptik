import { all, newId, one, run } from '../db';
import type { OrderMode, OrderOffer, OrderOfferType } from '../order-offers';
import { RepoError, ts } from './core';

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
  starts_on: string | null;
  ends_on: string | null;
  daily_from: string | null;
  daily_to: string | null;
  is_active: boolean;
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
      type: (['free_delivery', 'order_discount', 'gift'].includes(String(row.type)) ? row.type : 'order_discount') as OrderOfferType,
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

async function checkGift(merchantId: string, input: OrderOfferInput) {
  if (input.type !== 'gift') return null;
  if (!input.gift_item_id) throw new RepoError('orderOffers.giftMissing');
  const item = await one<{ id: string }>('select id from menu_items where id = ? and merchant_id = ?', [input.gift_item_id, merchantId]);
  if (!item) throw new RepoError('orderOffers.giftMissing');
  return item.id;
}

export async function createOrderOffer(merchantId: string, input: OrderOfferInput): Promise<string> {
  const gift = await checkGift(merchantId, input);
  const id = newId();
  const time = ts();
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
}

export async function setOrderOfferActive(merchantId: string, offerId: string, active: boolean): Promise<void> {
  await run('update order_offers set is_active = ?, updated_at = ? where id = ? and merchant_id = ?', [active ? 1 : 0, ts(), offerId, merchantId]);
}

export async function deleteOrderOffer(merchantId: string, offerId: string): Promise<void> {
  await run('delete from order_offers where id = ? and merchant_id = ?', [offerId, merchantId]);
}
