import { all, one, run } from '../db';
import type { Order, OrderItem, OrderStatus } from '../types';
import { decodeSlug } from '../slug';
import { maskPhone } from '../security';
import { ts } from './core';

/*
 * Reading orders and moving them through their states (staff screens, exports, the
 * guest's tracking page). Placing a guest's order lives in guest-orders.ts.
 */

/* ------------------------------------------------------------------ orders */

export function mapOrderItem(row: Record<string, unknown>): OrderItem {
  return {
    id: String(row.id),
    order_id: String(row.order_id),
    item_id: (row.item_id as string) ?? null,
    name_ar: String(row.name_ar),
    name_en: (row.name_en as string) ?? null,
    unit_price: Number(row.unit_price ?? 0),
    qty: Number(row.qty ?? 1),
    added_later: Number(row.added_later ?? 0) === 1,
    original_price: row.original_price === null || row.original_price === undefined ? null : Number(row.original_price),
    discount: Number(row.discount ?? 0),
    offer_name: (row.offer_name as string) ?? null,
    components: (row.components as string) ?? null,
    is_gift: Number(row.is_gift ?? 0) === 1,
  };
}

export async function attachOrderOptions(merchantId: string, orders: Order[]): Promise<Order[]> {
  if (orders.length === 0) return orders;
  const orderIds = orders.map((order) => order.id);
  const rows = await all<Record<string, unknown>>(
    `select order_item_id, group_name, option_name, price_delta from order_item_options
      where merchant_id = ? and order_id in (${orderIds.map(() => '?').join(',')})`,
    [merchantId, ...orderIds]
  );
  const byItem = new Map<string, { group_name: string; option_name: string; price_delta: number }[]>();
  for (const row of rows) {
    const key = String(row.order_item_id);
    const list = byItem.get(key) ?? [];
    list.push({
      group_name: String(row.group_name),
      option_name: String(row.option_name),
      price_delta: Number(row.price_delta ?? 0),
    });
    byItem.set(key, list);
  }
  return orders.map((order) => ({
    ...order,
    items: order.items.map((item) => ({ ...item, options: byItem.get(item.id) ?? [] })),
  }));
}

export function mapOrder(row: Record<string, unknown>, items: OrderItem[]): Order {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    branch_id: String(row.branch_id),
    branch_name: (row.branch_name as string) ?? undefined,
    branch_address: (row.branch_address as string) ?? null,
    merchant_timezone: (row.merchant_timezone as string) ?? undefined,
    order_number: Number(row.order_number ?? 0),
    mode: row.mode === 'pickup' || row.mode === 'delivery' ? row.mode : 'dine_in',
    table_label: (row.table_label as string) ?? null,
    customer_name: (row.customer_name as string) ?? null,
    customer_phone: (row.customer_phone as string) ?? null,
    note: (row.note as string) ?? null,
    delivery_address: (row.delivery_address as string) ?? null,
    delivery_fee: Number(row.delivery_fee ?? 0),
    delivery_waived: Number(row.delivery_waived ?? 0),
    order_discount: Number(row.order_discount ?? 0),
    order_offer_name: (row.order_offer_name as string) ?? null,
    reward_title: (row.reward_title as string) ?? null,
    reward_discount: Number(row.reward_discount ?? 0),
    reward_points: Number(row.reward_points ?? 0),
    reward_stamps: Number(row.reward_stamps ?? 0),
    reward_status: (row.reward_status as string) ?? null,
    service_amount: Number(row.service_amount ?? 0),
    tax_amount: Number(row.tax_amount ?? 0),
    service_rate: Number(row.service_rate ?? 0),
    tax_rate: Number(row.tax_rate ?? 0),
    charges_included: Number(row.charges_included ?? 0) === 1,
    paid_at: (row.paid_at as string) ?? null,
    payment_method: row.payment_method === 'cash' || row.payment_method === 'card' ? row.payment_method : null,
    loyalty_card_code: (row.loyalty_card_code as string) ?? null,
    status: String(row.status ?? 'new') as OrderStatus,
    total: Number(row.total ?? 0),
    items_added_at: (row.items_added_at as string) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    items,
    currency: (row.currency as string) ?? undefined,
  };
}

export async function attachItems(rows: Record<string, unknown>[]): Promise<Order[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => String(row.id));
  const items = (
    await all<Record<string, unknown>>(
      `select * from order_items where order_id in (${ids.map(() => '?').join(',')}) order by seq asc`,
      ids
    )
  ).map(mapOrderItem);
  const orders = rows.map((row) => mapOrder(row, items.filter((item) => item.order_id === String(row.id))));
  return attachOrderOptions(String(rows[0].merchant_id), orders);
}

/** Live queue for the staff screen: everything that is not served or cancelled. */
export async function listLiveOrders(merchantId: string, branchId?: string | null): Promise<Order[]> {
  const params: string[] = [merchantId];
  let where = "o.merchant_id = ? and o.status in ('new','preparing','ready')";
  if (branchId) {
    where += ' and o.branch_id = ?';
    params.push(branchId);
  }
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where ${where} order by o.created_at asc limit 60`,
    params
  );
  return attachItems(rows);
}

export async function listFinishedOrders(merchantId: string, limit = 20, branchId?: string | null): Promise<Order[]> {
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where o.merchant_id = ? and o.status in ('served','cancelled') ${branchId ? 'and o.branch_id = ?' : ''}
      order by o.updated_at desc limit ?`,
    branchId ? [merchantId, branchId, limit] : [merchantId, limit]
  );
  return attachItems(rows);
}

/** The whole order history for the CSV export, newest first. */
export async function listOrdersForExport(merchantId: string, limit = 20000): Promise<Order[]> {
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where o.merchant_id = ? order by o.created_at desc limit ?`,
    [merchantId, Math.max(1, Math.min(20000, Math.round(limit)))]
  );
  return attachItems(rows);
}

export async function getOrderById(merchantId: string, orderId: string): Promise<Order | null> {
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, b.address as branch_address, m.currency, m.name as merchant_name, m.timezone as merchant_timezone
       from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where o.merchant_id = ? and o.id = ?`,
    [merchantId, orderId]
  );
  const [order] = await attachItems(rows);
  if (!order) return null;
  return { ...order, currency: String(rows[0].currency ?? 'EGP'), merchant_name: String(rows[0].merchant_name) };
}

/**
 * A cashier may only touch orders in their own branch, so the caller passes the
 * branch it is allowed to see (null = every branch, for owner and manager).
 * Returns false when the order is outside that scope.
 */
export async function setOrderStatus(
  merchantId: string,
  orderId: string,
  status: OrderStatus,
  branchScope: string | null = null
): Promise<boolean> {
  if (branchScope) {
    const row = await one<{ id: string }>('select id from orders where id = ? and merchant_id = ? and branch_id = ?', [
      orderId,
      merchantId,
      branchScope,
    ]);
    if (!row) return false;
  }
  const time = ts();
  await run('update orders set status = ?, updated_at = ? where id = ? and merchant_id = ?', [
    status,
    time,
    orderId,
    merchantId,
  ]);
  // the table's order is done: its open waiter calls are done too
  if (status === 'served' || status === 'cancelled') {
    await run(
      `update waiter_calls w set status = 'done', done_at = ?
         from orders o
        where o.id = ? and o.merchant_id = ? and o.table_label is not null
          and w.merchant_id = o.merchant_id and w.branch_id = o.branch_id and w.table_label = o.table_label
          and w.status = 'open'`,
      [time, orderId, merchantId]
    );
  }
  return true;
}

export interface GuestOrderSummary {
  token: string;
  order_number: number;
  status: string;
  mode: string;
  total: number;
  currency: string;
  created_at: string;
}

/**
 * The orders a guest's phone remembers for one menu (by their tracking tokens), with
 * where each one stands now. Only these few fields come back; a token is the only key.
 */
export async function guestOrdersByTokens(rawSlug: string, tokens: string[]): Promise<GuestOrderSummary[]> {
  const slug = decodeSlug(rawSlug);
  const clean = [...new Set(tokens.map((token) => token.trim().toLowerCase()).filter((token) => /^[a-f0-9]{32}$/.test(token)))].slice(0, 20);
  if (!slug || clean.length === 0) return [];
  const rows = await all<Record<string, unknown>>(
    `select o.tracking_token, o.order_number, o.status, o.mode, o.total, o.created_at, m.currency
       from orders o
       join branches b on b.id = o.branch_id
       join merchants m on m.id = o.merchant_id
      where b.menu_slug = ? and o.tracking_token in (${clean.map(() => '?').join(', ')})
      order by o.created_at desc`,
    [slug, ...clean]
  );
  return rows.map((row) => ({
    token: String(row.tracking_token),
    order_number: Number(row.order_number ?? 0),
    status: String(row.status),
    mode: String(row.mode),
    total: Number(row.total ?? 0),
    currency: String(row.currency ?? 'EGP'),
    created_at: String(row.created_at),
  }));
}

/**
 * Customer status page: the branch menu slug plus the order's own random
 * tracking token. A guessed or sequential order number gets nothing back.
 */
export async function getPublicOrder(rawSlug: string, trackingToken: string): Promise<Order | null> {
  const slug = decodeSlug(rawSlug);
  const token = (trackingToken ?? '').trim().toLowerCase();
  if (!slug || !/^[a-f0-9]{32}$/.test(token)) return null;
  const row = await one<Record<string, unknown>>(
    `select o.*, b.name as branch_name, b.address as branch_address, m.currency, m.name as merchant_name, m.timezone as merchant_timezone
       from orders o
       join branches b on b.id = o.branch_id
       join merchants m on m.id = o.merchant_id
      where b.menu_slug = ? and o.tracking_token = ?`,
    [slug, token]
  );
  if (!row) return null;
  const items = (
    await all<Record<string, unknown>>('select * from order_items where order_id = ? order by seq asc', [String(row.id)])
  ).map(mapOrderItem);
  const [withOptions] = await attachOrderOptions(String(row.merchant_id), [mapOrder(row, items)]);
  return {
    ...withOptions,
    // the public page never shows a full phone number
    customer_phone: maskPhone(withOptions.customer_phone),
    currency: String(row.currency ?? 'EGP'),
    merchant_name: String(row.merchant_name),
  };
}
