import { all, mutate, newId, one, selectOne, withTransaction } from '../db';
import type { Order } from '../types';
import { getAppSettings } from './alerts';
import { orderCharges } from '../charges';
import { shopClock } from '../offers';
import { evaluateOrderOffers, type OfferLine, type OrderOffer } from '../order-offers';
import { merchantTimeZone } from '../timezone';
import { RepoError, ts } from './core';
import { attachItems } from './orders';
import { activeOrderOffers } from './order-offers';

/**
 * A table's bill: its dine-in orders that are not paid or cancelled. Orders older
 * than this are left out, so an order nobody closed yesterday never lands on the
 * bill of today's guests at the same table.
 */
export const TABLE_BILL_HOURS = 12;

export type PaymentMethod = 'cash' | 'card';
export const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'card'];

export interface TableBill {
  branch_id: string;
  branch_name: string;
  table_label: string;
  orders: Order[];
  subtotal: number;
  service: number;
  tax: number;
  total: number;
  /** the prices already included service and VAT on every order of the bill */
  included: boolean;
  /** first order of the sitting */
  opened_at: string;
  /** orders still with the kitchen (new, preparing, ready) */
  in_kitchen: number;
  /** the guests asked for the bill and nobody closed the request yet */
  bill_requested: boolean;
  /** a shop that counts offers on the whole bill: the one it gets now */
  offer: { name: string; discount: number; gift_name: string | null; gift_item_id: string | null } | null;
}

/**
 * What a shop that counts order and quantity offers on the table bill needs to
 * work out a bill's offer: its offers, its clock and each item's section. Null
 * when the shop counts them on each order.
 */
interface BillOfferContext {
  offers: OrderOffer[];
  clock: ReturnType<typeof shopClock>;
  items: Map<string, { section_id: string; kind: 'item' | 'meal' }>;
}

async function billOfferContext(merchantId: string): Promise<BillOfferContext | null> {
  const settings = await getAppSettings(merchantId);
  if (!settings.menu.offersOnBill) return null;
  const [offers, zone, items] = await Promise.all([
    activeOrderOffers(merchantId),
    one<{ timezone: string | null; country: string | null }>('select timezone, country from merchants where id = ?', [merchantId]),
    all<{ id: string; section_id: string; kind: string }>('select id, section_id, kind from menu_items where merchant_id = ?', [merchantId]),
  ]);
  // a table bill can hold several guests' orders: only offers for everyone apply to it
  const forAll = offers.filter((offer) => (offer.audience ?? 'all') === 'all');
  if (forAll.length === 0) return null;
  return {
    offers: forAll,
    clock: shopClock(merchantTimeZone(zone)),
    items: new Map(items.map((item) => [item.id, { section_id: item.section_id, kind: item.kind === 'meal' ? 'meal' : 'item' }])),
  };
}

/** The best order or quantity offer on these orders taken together, and the bill's charges after it. */
function offerOnOrders(orders: Order[], context: BillOfferContext) {
  const lines: OfferLine[] = [];
  let subtotal = 0;
  for (const order of orders) {
    for (const item of order.items) {
      if (item.is_gift) continue;
      subtotal += item.unit_price * item.qty;
      const info = item.item_id ? context.items.get(item.item_id) : undefined;
      const extras = (item.options ?? []).reduce((sum, option) => sum + Number(option.price_delta ?? 0), 0);
      lines.push({ item_id: item.item_id ?? '', section_id: info?.section_id ?? '', kind: info?.kind ?? 'item', unit: round2(item.unit_price - extras), qty: item.qty });
    }
  }
  subtotal = round2(subtotal);
  const { applied } = evaluateOrderOffers(context.offers, { subtotal, mode: 'dine_in', deliveryFee: 0, lines }, context.clock);
  return { applied, subtotal };
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function billWindowStart(): string {
  return new Date(Date.now() - TABLE_BILL_HOURS * 3_600_000).toISOString();
}

/** Every open table bill of the shop (or of one branch), the longest-open first. */
export async function listTableBills(merchantId: string, branchId?: string | null): Promise<TableBill[]> {
  const params: string[] = [merchantId, billWindowStart()];
  if (branchId) params.push(branchId);
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency
       from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where o.merchant_id = ? and o.mode = 'dine_in' and o.paid_at is null and o.status <> 'cancelled'
        and coalesce(o.table_label, '') <> '' and o.created_at >= ? ${branchId ? 'and o.branch_id = ?' : ''}
      order by o.created_at asc
      limit 300`,
    params
  );
  const orders = await attachItems(rows);
  const offerContext = await billOfferContext(merchantId);

  const callParams: string[] = [merchantId, new Date(Date.now() - 3_600_000).toISOString()];
  if (branchId) callParams.push(branchId);
  const calls = await all<{ branch_id: string; table_label: string }>(
    `select distinct branch_id, table_label from waiter_calls
      where merchant_id = ? and kind = 'bill' and status = 'open' and created_at >= ? ${branchId ? 'and branch_id = ?' : ''}`,
    callParams
  );
  const requested = new Set(calls.map((call) => `${call.branch_id}|${call.table_label}`));

  const bills = new Map<string, TableBill>();
  for (const order of orders) {
    const label = order.table_label ?? '';
    const key = `${order.branch_id}|${label}`;
    let bill = bills.get(key);
    if (!bill) {
      bill = {
        branch_id: order.branch_id,
        branch_name: order.branch_name ?? '',
        table_label: label,
        orders: [],
        subtotal: 0,
        service: 0,
        tax: 0,
        total: 0,
        included: true,
        opened_at: order.created_at,
        in_kitchen: 0,
        bill_requested: requested.has(key),
        offer: null,
      };
      bills.set(key, bill);
    }
    bill.orders.push(order);
    bill.subtotal = round2(bill.subtotal + order.items.reduce((sum, item) => sum + item.unit_price * item.qty, 0));
    bill.service = round2(bill.service + order.service_amount);
    bill.tax = round2(bill.tax + order.tax_amount);
    bill.total = round2(bill.total + order.total);
    bill.included = bill.included && order.charges_included;
    if (order.status !== 'served') bill.in_kitchen += 1;
  }
  for (const bill of bills.values()) {
    if (bill.service === 0 && bill.tax === 0) bill.included = false;
    if (!offerContext) continue;
    // the whole table's offer, with VAT and service worked out again on the price after it
    const { applied, subtotal } = offerOnOrders(bill.orders, offerContext);
    if (!applied) continue;
    const first = bill.orders[0]!;
    const charges = orderCharges(round2(subtotal - applied.discount), 'dine_in', {
      taxRate: first.tax_rate,
      serviceRate: first.service_rate,
      included: first.charges_included,
    });
    bill.offer = {
      name: applied.offer.name_ar,
      discount: applied.discount,
      gift_name: applied.offer.type === 'gift' ? applied.offer.gift_name_ar ?? null : null,
      gift_item_id: applied.offer.type === 'gift' ? applied.offer.gift_item_id : null,
    };
    bill.service = charges.service;
    bill.tax = charges.tax;
    bill.total = round2(subtotal - applied.discount + charges.added);
  }
  return [...bills.values()];
}

export async function getTableBill(
  merchantId: string,
  branchId: string,
  tableLabel: string,
  branchScope: string | null = null
): Promise<TableBill | null> {
  if (branchScope && branchScope !== branchId) return null;
  const bills = await listTableBills(merchantId, branchId);
  return bills.find((bill) => bill.table_label === tableLabel) ?? null;
}

/**
 * Marks the orders the staff saw on the bill as paid. Only those: an order the
 * table sent while the bill was open stays on a new bill. Returns how many orders
 * were closed; 0 when someone else closed the bill first.
 */
export async function closeTableBill(
  merchantId: string,
  input: { branchId: string; tableLabel: string; orderIds: string[]; method: PaymentMethod; staffId: string },
  branchScope: string | null = null
): Promise<number> {
  if (branchScope && branchScope !== input.branchId) throw new RepoError('bills.notYourBranch');
  if (!PAYMENT_METHODS.includes(input.method)) throw new RepoError('bills.method');
  const ids = [...new Set(input.orderIds.filter(Boolean))].slice(0, 100);
  if (ids.length === 0) return 0;

  // a shop that counts offers on the table bill: the offer on exactly these orders,
  // split over them by their share of the items, so each order's total adds up to what was paid
  const offerContext = await billOfferContext(merchantId);
  const shares: { id: string; discount: number; total: number; service: number; tax: number }[] = [];
  let gift: { item_id: string; name: string; offer: string; value: number; order_id: string } | null = null;
  let offerName: string | null = null;
  if (offerContext) {
    const rows = await all<Record<string, unknown>>(
      `select o.* from orders o where o.merchant_id = ? and o.paid_at is null and o.id in (${ids.map(() => '?').join(',')}) order by o.created_at asc`,
      [merchantId, ...ids]
    );
    const orders = await attachItems(rows);
    const { applied, subtotal } = offerOnOrders(orders, offerContext);
    if (applied && orders.length) {
      offerName = applied.offer.name_ar;
      let left = applied.discount;
      orders.forEach((order, index) => {
        const own = round2(order.items.filter((item) => !item.is_gift).reduce((sum, item) => sum + item.unit_price * item.qty, 0));
        const share = index === orders.length - 1 ? round2(left) : subtotal > 0 ? round2((applied.discount * own) / subtotal) : 0;
        left = round2(left - share);
        const charges = orderCharges(round2(own - share), 'dine_in', { taxRate: order.tax_rate, serviceRate: order.service_rate, included: order.charges_included });
        shares.push({ id: order.id, discount: share, total: round2(own - share + charges.added + Number(order.delivery_fee ?? 0)), service: charges.service, tax: charges.tax });
      });
      if (applied.offer.type === 'gift' && applied.offer.gift_item_id) {
        gift = { item_id: applied.offer.gift_item_id, name: applied.offer.gift_name_ar ?? applied.offer.name_ar, offer: applied.offer.name_ar, value: applied.gift_value, order_id: orders[orders.length - 1]!.id };
      }
    }
  }

  return withTransaction(async (tx) => {
    const time = ts();
    const closed = await selectOne<{ n: number }>(
      tx,
      `with paid as (
         update orders set paid_at = ?, paid_by = ?, payment_method = ?, updated_at = ?
          where merchant_id = ? and branch_id = ? and table_label = ? and mode = 'dine_in'
            and paid_at is null and status <> 'cancelled'
            and id in (${ids.map(() => '?').join(',')})
         returning id)
       select count(*)::int as n from paid`,
      [time, input.staffId, input.method, time, merchantId, input.branchId, input.tableLabel, ...ids]
    );
    if (Number(closed?.n ?? 0) > 0) {
      for (const share of shares) {
        await mutate(
          tx,
          `update orders set order_discount = ?, order_offer_name = ?, service_amount = ?, tax_amount = ?, total = ?, updated_at = ?
            where id = ? and merchant_id = ? and paid_at = ?`,
          [share.discount, share.discount > 0 || gift ? offerName : null, share.service, share.tax, share.total, time, share.id, merchantId, time]
        );
      }
      if (gift) {
        await mutate(
          tx,
          `insert into order_items (id, merchant_id, order_id, item_id, name_ar, unit_price, qty, added_later, original_price, discount, offer_name, is_gift)
           values (?, ?, ?, ?, ?, 0, 1, 1, ?, ?, ?, 1)`,
          [newId(), merchantId, gift.order_id, gift.item_id, gift.name, gift.value, gift.value, gift.offer]
        );
      }
    }
    // the guests' "bring the bill" request is answered
    await mutate(
      tx,
      `update waiter_calls set status = 'done', done_at = ?
        where merchant_id = ? and branch_id = ? and table_label = ? and kind = 'bill' and status = 'open'`,
      [time, merchantId, input.branchId, input.tableLabel]
    );
    return Number(closed?.n ?? 0);
  });
}

/** How many tables have an open bill, for the link on the orders screen. */
export async function countOpenTableBills(merchantId: string, branchId?: string | null): Promise<number> {
  const params: string[] = [merchantId, billWindowStart()];
  if (branchId) params.push(branchId);
  const row = await one<{ n: number }>(
    `select count(distinct (branch_id, table_label))::int as n from orders
      where merchant_id = ? and mode = 'dine_in' and paid_at is null and status <> 'cancelled'
        and coalesce(table_label, '') <> '' and created_at >= ? ${branchId ? 'and branch_id = ?' : ''}`,
    params
  );
  return Number(row?.n ?? 0);
}

export interface BillLine {
  name_ar: string;
  name_en: string | null;
  options: string;
  qty: number;
  amount: number;
}

/** The bill's items with the same item and choices added together, as a waiter writes them. */
export function billLines(bill: TableBill): BillLine[] {
  const lines = new Map<string, BillLine>();
  for (const order of bill.orders) {
    for (const item of order.items) {
      const options = (item.options ?? []).map((option) => option.option_name).join(' · ');
      const key = `${item.item_id ?? item.name_ar}|${options}|${item.unit_price}`;
      const line = lines.get(key) ?? { name_ar: item.name_ar, name_en: item.name_en ?? null, options, qty: 0, amount: 0 };
      line.qty += item.qty;
      line.amount = round2(line.amount + item.unit_price * item.qty);
      lines.set(key, line);
    }
  }
  return [...lines.values()];
}

export type FloorState = 'free' | 'busy' | 'waiter' | 'bill';

export interface FloorTable {
  label: string;
  state: FloorState;
  /** the open bill, when the table has one */
  bill: TableBill | null;
  /** a guest at this table called the waiter and nobody answered yet */
  waiter_call: boolean;
}

export interface Floor {
  tables: FloorTable[];
  /** orders sent from the menu that nobody started yet */
  waiting_orders: number;
}

/**
 * Every table of one branch with what is happening at it now, in the order the
 * shop set the tables. A table that has orders but is no longer in the list
 * (renamed or removed) still shows, at the end, so no open bill is hidden.
 */
export async function getFloor(merchantId: string, branchId: string): Promise<Floor> {
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const [tables, bills, calls, waiting] = await Promise.all([
    all<{ label: string }>(
      'select label from branch_tables where merchant_id = ? and branch_id = ? and is_active = 1 order by sort_order asc, created_at asc',
      [merchantId, branchId]
    ),
    listTableBills(merchantId, branchId),
    all<{ table_label: string }>(
      `select distinct table_label from waiter_calls
        where merchant_id = ? and branch_id = ? and kind = 'waiter' and status = 'open' and created_at >= ? and coalesce(table_label, '') <> ''`,
      [merchantId, branchId, since]
    ),
    one<{ n: number }>(`select count(*)::int as n from orders where merchant_id = ? and branch_id = ? and status = 'new'`, [merchantId, branchId]),
  ]);

  const billByLabel = new Map(bills.map((bill) => [bill.table_label, bill]));
  const calling = new Set(calls.map((call) => call.table_label));
  const labels = tables.map((table) => table.label);
  for (const label of [...billByLabel.keys(), ...calling]) if (!labels.includes(label)) labels.push(label);

  return {
    tables: labels.map((label) => {
      const bill = billByLabel.get(label) ?? null;
      const waiterCall = calling.has(label);
      const state: FloorState = bill?.bill_requested ? 'bill' : waiterCall ? 'waiter' : bill ? 'busy' : 'free';
      return { label, state, bill, waiter_call: waiterCall };
    }),
    waiting_orders: Number(waiting?.n ?? 0),
  };
}
