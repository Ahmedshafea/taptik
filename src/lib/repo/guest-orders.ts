/**
 * A guest's order from the public menu: pricing the cart from the shop's own rows,
 * joining the order already open for the same guest (or the same signed table), offers,
 * loyalty rewards and charges, all in one transaction (placeGuestOrder).
 * Split from orders.ts, which keeps reading orders and moving them through their states.
 */
import { randomBytes } from 'node:crypto';
import { all, mutate, newId, one, selectAll, selectOne, withTransaction } from '../db';
import type { MenuOptionGroup, OrderMode } from '../types';
import { libraryGroupsForItems } from './addons';
import { pickRange } from '../addon-picks';
import { bestOffer, shopClock } from '../offers';
import { merchantTimeZone } from '../timezone';
import { activeOffers } from './offers';
import { activeOrderOffers, guestHistory } from './order-offers';
import { offerFitsGuest } from '../order-offers';
import { evaluateOrderOffers } from '../order-offers';
import { mealContents } from './meals';
import { zonedDayStart } from '../day';
import { getAppSettings } from './alerts';
import { holdReward, RewardRefused } from '../order-reward';
import { givesFromRow, rewardDiscount } from '../reward-gives';
import { RepoError, ts } from './core';
import { normalizePhone } from './join';
import { orderCharges } from '../charges';

const money2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export interface NewOrderInput {
  branch_id: string;
  mode: OrderMode;
  table_label: string | null;
  /** dine-in only: the table came with its QR's signed key (table-link.ts), so it may join the table's open order */
  table_verified?: boolean;
  customer_name: string | null;
  customer_phone: string | null;
  note: string | null;
  delivery_address?: string | null;
  /** the delivery area the guest picked, when the shop lists areas */
  delivery_zone?: string | null;
  /** The browser the order came from, so a guest who orders again is recognised. */
  device_id?: string | null;
  items: { item_id: string; qty: number; option_ids?: string[] }[];
  /** a loyalty reward from the guest's saved card (order-reward.ts) */
  reward?: { cardCode: string; ref: string } | null;
}

export interface GuestOrderResult {
  id: string;
  order_number: number;
  tracking_token: string;
  /** true: the items went onto the order the guest had already sent, not a new one. */
  merged: boolean;
  /** the whole order after this send */
  total: number;
  /** what this send added, before any fee, service or VAT */
  added_subtotal: number;
  /** another order of the same guest is already with the kitchen */
  other_in_progress: boolean;
}

/**
 * How long a guest may keep adding to the order they sent. A sitting is a couple of
 * hours; without a window an order nobody started would swallow the same table's
 * order the next day.
 */
export const ORDER_MERGE_WINDOW_MINUTES = 180;

export async function startOfLocalDay(merchantId: string): Promise<string> {
  const row = await one<{ timezone: string | null }>('select timezone from merchants where id = ?', [merchantId]);
  return zonedDayStart(row?.timezone || 'UTC').startIso;
}

export function mergeWindowStart(): string {
  return new Date(Date.now() - ORDER_MERGE_WINDOW_MINUTES * 60_000).toISOString();
}

/**
 * Which keys identify the guest for this order. A dine-in order belongs to its table;
 * a pickup or delivery order belongs to the device that sent it and the phone it left.
 * A key that does not apply for the mode is '' and matches nothing.
 */
export function guestMatch(mode: OrderMode, table: string | null, phone: string | null, device: string | null) {
  if (mode === 'dine_in') return { table: (table ?? '').trim(), device: '', phone: '' };
  return { table: '', device: (device ?? '').trim(), phone: (phone ?? '').trim() };
}

export type GuestMatch = { table: string; device: string; phone: string };

// Same shop, same branch, and the same table, device or phone. Never across shops,
// branches or tables, and the phone is compared digits-only.
export const GUEST_MATCH_SQL = `(
        (? <> '' and table_label = ?)
     or (? <> '' and device_id = ?)
     or (? <> '' and regexp_replace(coalesce(customer_phone, ''), '[\\s()+-]', '', 'g') = ?)
      )`;

export function guestMatchParams(key: GuestMatch): (string | number | null)[] {
  return [key.table, key.table, key.device, key.device, key.phone, key.phone];
}

/**
 * Whether a new pickup or delivery order is the same guest as the open order it
 * would join. The same browser can be two people (a family phone, a tester), so
 * only the very same name, phone number and delivery address join; any difference,
 * a missing one included, makes a new order. At a table
 * everyone shares the table's order, so dine-in always joins.
 */
export function sameGuest(
  mode: OrderMode,
  open: { customer_name: string | null; customer_phone: string | null; delivery_address: string | null },
  incoming: { name: string | null; phone: string | null; address: string | null }
): boolean {
  if (mode === 'dine_in') return true;
  const text = (value: string | null) => (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  // the last 9 digits: the same number typed with or without the country code
  const digits = (value: string | null) => (value ?? '').replace(/\D/g, '').slice(-9);
  // one with a name and one without are two people too: the kitchen must not mix them
  const differs = (a: string, b: string) => a !== b;
  if (differs(digits(open.customer_phone), digits(incoming.phone))) return false;
  if (differs(text(open.customer_name), text(incoming.name))) return false;
  if (mode === 'delivery' && differs(text(open.delivery_address), text(incoming.address))) return false;
  return true;
}

export function hasGuestKey(key: GuestMatch): boolean {
  return Boolean(key.table || key.device || key.phone);
}

/**
 * The order this guest is still building, when the kitchen has not started it.
 * Used before the open-order limits so adding items is never refused as "too many
 * orders" when it would not create one.
 */
export async function findOpenOrderForGuest(
  merchantId: string,
  branchId: string,
  who: {
    mode: OrderMode;
    table: string | null;
    tableVerified?: boolean;
    phone: string | null;
    device: string | null;
    name?: string | null;
    address?: string | null;
  }
): Promise<{ id: string; order_number: number; tracking_token: string } | null> {
  // a table typed or picked by hand never joins (and never sees) the order open at that table
  if (who.mode === 'dine_in' && !who.tableVerified) return null;
  const key = guestMatch(who.mode, who.table, who.phone, who.device);
  if (!hasGuestKey(key)) return null;
  const row = await one<{
    id: string;
    order_number: number;
    tracking_token: string;
    customer_name: string | null;
    customer_phone: string | null;
    delivery_address: string | null;
  }>(
    `select id, order_number, tracking_token, customer_name, customer_phone, delivery_address
       from orders
      where merchant_id = ? and branch_id = ? and mode = ? and status = 'new' and paid_at is null and created_at >= ?
        and (mode <> 'dine_in' or table_verified = 1)
        and ${GUEST_MATCH_SQL}
      order by created_at desc
      limit 1`,
    [merchantId, branchId, who.mode, mergeWindowStart(), ...guestMatchParams(key)]
  );
  if (!row || !sameGuest(who.mode, row, { name: who.name ?? null, phone: who.phone, address: who.address ?? null })) return null;
  return { id: row.id, order_number: row.order_number, tracking_token: row.tracking_token };
}

/**
 * Prices the cart from the merchant's own menu rows, so a tampered request cannot
 * change what is charged. Every cart line keeps its own choices, so the same item
 * twice with different options stays two lines.
 */
export async function priceOrderLines(
  merchantId: string,
  items: NewOrderInput['items']
): Promise<
  {
    item_id: string;
    name_ar: string;
    name_en: string | null;
    unit_price: number;
    qty: number;
    options: { group_name: string; option_name: string; price_delta: number }[];
    /** per unit, before the offer (item and add-ons); null when no offer applied */
    original_price: number | null;
    discount: number;
    offer_name: string | null;
    components: string | null;
  }[]
> {
  const wanted = items.filter((line) => line.qty > 0 && line.qty <= 50);
  if (wanted.length === 0) throw new RepoError('orders.empty');

  const rows = await all<Record<string, unknown>>(
    `select id, name_ar, name_en, price from menu_items
      where merchant_id = ? and is_available = 1 and id in (${wanted.map(() => '?').join(',')})`,
    [merchantId, ...wanted.map((line) => line.item_id)]
  );
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const lines = wanted
    .map((line) => {
      const item = byId.get(line.item_id);
      if (!item) return null;
      return {
        item_id: String(item.id),
        name_ar: String(item.name_ar),
        name_en: (item.name_en as string) ?? null,
        unit_price: Number(item.price ?? 0),
        qty: line.qty,
        option_ids: line.option_ids ?? [],
        options: [] as { group_name: string; option_name: string; price_delta: number }[],
        original_price: null as number | null,
        discount: 0,
        offer_name: null as string | null,
        components: null as string | null,
      };
    })
    .filter((line): line is NonNullable<typeof line> => line !== null);

  if (lines.length === 0) throw new RepoError('orders.unavailable');
  // an item that ran out after it went into the cart: say so, never send a smaller order quietly
  if (lines.length < wanted.length) throw new RepoError('orders.itemGone');

  // every option group each item has: its own groups and the library groups linked to it
  // or to its section, built from the shop's own rows, so a tampered request cannot add
  // an option, change its price, or skip a required choice
  const itemSections = await all<{ id: string; section_id: string; kind: string }>(
    `select id, section_id, kind from menu_items where merchant_id = ? and id in (${lines.map(() => '?').join(',')})`,
    [merchantId, ...lines.map((line) => line.item_id)]
  );
  const ownRows = await all<Record<string, unknown>>(
    `select o.id, o.name_ar, o.price_delta, g.id as group_id, g.name_ar as group_name, g.kind, g.is_required, g.item_id
       from menu_item_options o
       join menu_item_option_groups g on g.id = o.group_id
      where g.merchant_id = ? and g.item_id in (${lines.map(() => '?').join(',')})`,
    [merchantId, ...lines.map((line) => line.item_id)]
  );
  // the offers live now, by the shop's own clock: the same rule the menu shows
  const [offers, zone] = await Promise.all([
    activeOffers(merchantId),
    one<{ timezone: string | null; country: string | null }>('select timezone, country from merchants where id = ?', [merchantId]),
  ]);
  const clock = shopClock(merchantTimeZone(zone));
  const sectionOf = new Map(itemSections.map((row) => [String(row.id), String(row.section_id)]));
  const kindOf = new Map(itemSections.map((row) => [String(row.id), row.kind === 'meal' ? ('meal' as const) : ('item' as const)]));
  const contents = await mealContents(merchantId, [...kindOf].filter(([, kind]) => kind === 'meal').map(([id]) => id));
  const library = await libraryGroupsForItems(merchantId, itemSections.map((row) => ({ id: String(row.id), section_id: String(row.section_id) })));
  const groupsFor = (itemId: string): MenuOptionGroup[] => {
    const own = new Map<string, MenuOptionGroup>();
    for (const row of ownRows.filter((entry) => String(entry.item_id) === itemId)) {
      const groupId = String(row.group_id);
      const group = own.get(groupId) ?? {
        id: groupId,
        name_ar: String(row.group_name),
        name_en: null,
        kind: row.kind === 'multi' ? ('multi' as const) : ('single' as const),
        is_required: Number(row.is_required ?? 0) === 1,
        options: [],
      };
      group.options.push({ id: String(row.id), name_ar: String(row.name_ar), name_en: null, price_delta: Number(row.price_delta ?? 0), is_default: false });
      own.set(groupId, group);
    }
    return [...own.values(), ...(library.get(itemId) ?? [])];
  };

  for (const line of lines) {
    const groups = groupsFor(line.item_id);
    const chosenIds = new Set(line.option_ids);
    const options: { group_name: string; option_name: string; price_delta: number }[] = [];
    for (const group of groups) {
      const picked = group.options.filter((option) => chosenIds.has(option.id));
      const range = pickRange(group);
      if (picked.length < range.min || picked.length > range.max) throw new RepoError('orders.optionsInvalid');
      for (const option of picked) {
        chosenIds.delete(option.id);
        if (group.sets_price) {
          // a size or type is the item's own price: the offer applies to it, and it adds nothing on top
          line.unit_price = option.price_delta;
          options.push({ group_name: group.name_ar, option_name: option.name_ar, price_delta: 0 });
        } else {
          options.push({ group_name: group.name_ar, option_name: option.name_ar, price_delta: option.price_delta });
        }
      }
    }
    // an id that is not an option of this item: an add-on that ran out or was removed after the cart was filled
    if (chosenIds.size > 0) throw new RepoError('orders.optionsInvalid');
    line.options = options;
    const extras = options.reduce((sum, option) => sum + option.price_delta, 0);
    // the offer takes off the item's own price, never its add-ons
    const applied = bestOffer({ id: line.item_id, section_id: sectionOf.get(line.item_id) ?? '', price: line.unit_price, kind: kindOf.get(line.item_id) }, offers, clock);
    line.components = contents.get(line.item_id) ?? null;
    if (applied) {
      line.original_price = Math.round((line.unit_price + extras) * 100) / 100;
      line.discount = applied.discount;
      line.offer_name = applied.offer.name_ar;
      line.unit_price = applied.price;
    }
    line.unit_price = Math.round((line.unit_price + extras) * 100) / 100;
  }

  return lines.map((line) => ({
    item_id: line.item_id,
    name_ar: line.name_ar,
    name_en: line.name_en,
    unit_price: line.unit_price,
    qty: line.qty,
    options: line.options,
    original_price: line.original_price,
    discount: line.discount,
    offer_name: line.offer_name,
    components: line.components,
  }));
}

/** A second note from the same guest goes on the same order, not over the first. */
export function mergeNote(existing: string | null, next: string | null): string | null {
  const before = (existing ?? '').trim();
  const after = (next ?? '').trim();
  if (!after) return existing;
  if (!before || before === after) return after;
  if (before.includes(after)) return before;
  return `${before} · ${after}`.slice(0, 500);
}

/**
 * Places a guest's order from the public menu. While the guest's own order is still
 * waiting to be started, the items go onto that order instead of opening a second
 * one; once the kitchen has started it (or the shop auto-accepts, so orders never
 * wait), this is a new order and `other_in_progress` tells the guest why.
 *
 * The decision and the write happen in one transaction under the same lock the
 * order numbers use, so two sends from the same table cannot both decide to merge
 * or both decide to create at the same moment.
 */
export async function placeGuestOrder(merchantId: string, input: NewOrderInput): Promise<GuestOrderResult> {
  const branch = await one<{ id: string }>('select id from branches where id = ? and merchant_id = ? and is_active = 1', [
    input.branch_id,
    merchantId,
  ]);
  if (!branch) throw new RepoError('orders.branchMissing');
  if (input.items.length === 0) throw new RepoError('orders.empty');
  if (input.items.length > 40) throw new RepoError('orders.tooMany');

  const lines = await priceOrderLines(merchantId, input.items);

  const settings = await getAppSettings(merchantId);
  // The delivery fee comes from the shop's settings, never from the request.
  if (input.mode === 'delivery' && !settings.menu.deliveryEnabled) throw new RepoError('orders.deliveryOff');
  // a shop that lists its areas delivers only there, each at its own fee
  const zones = settings.menu.deliveryZones ?? [];
  const zone = input.mode === 'delivery' && zones.length ? zones.find((entry) => entry.name === (input.delivery_zone ?? '').trim()) : null;
  if (input.mode === 'delivery' && zones.length && !zone) throw new RepoError('orders.zoneUnknown');
  const deliveryFee = input.mode === 'delivery' ? Math.max(0, Number(zone ? zone.fee : settings.menu.deliveryFee) || 0) : 0;
  const subtotal = lines.reduce((sum, line) => sum + line.unit_price * line.qty, 0);
  const deliveryMin = Math.max(0, Number(settings.menu.deliveryMin) || 0);
  if (input.mode === 'delivery' && deliveryMin > 0 && subtotal < deliveryMin) throw new RepoError('orders.deliveryMin');
  const shopRates = {
    taxRate: settings.menu.taxRate,
    serviceRate: settings.menu.serviceRate,
    included: settings.menu.chargesIncluded,
  };

  // offers on the whole order, by the shop's clock (the same rule the cart shows)
  const [allOrderOffers, zoneRow] = await Promise.all([
    activeOrderOffers(merchantId),
    one<{ timezone: string | null; country: string | null }>('select timezone, country from merchants where id = ?', [merchantId]),
  ]);
  // offers for some guests only (first order, came back, spent a lot, members) go
  // by the phone number on the order; with no number only everyone's offers count
  const history = allOrderOffers.some((offer) => (offer.audience ?? 'all') !== 'all')
    ? await guestHistory(merchantId, zoneRow?.country ?? null, input.customer_phone ?? null)
    : null;
  const orderOffers = allOrderOffers.filter((offer) => offerFitsGuest(offer, history));
  const offerClock = shopClock(merchantTimeZone(zoneRow));

  const dayStart = settings.cashier.numbering === 'daily' ? await startOfLocalDay(merchantId) : null;
  // the shop can let new orders go straight to the kitchen board
  const initialStatus = settings.cashier.autoAccept ? 'preparing' : 'new';
  const deviceId = (input.device_id ?? '').trim().slice(0, 64) || null;
  const phone = normalizePhone(input.customer_phone ?? '') || null;
  const key = guestMatch(input.mode, input.table_label, phone, deviceId);
  const windowStart = mergeWindowStart();
  const address = input.mode === 'delivery' ? input.delivery_address ?? null : null;

  return withTransaction(async (tx) => {
    await mutate(tx, 'select pg_advisory_xact_lock(hashtext(?::text))', [`order-number:${merchantId}`]);
    const time = ts();

    const insertLines = async (orderId: string, addedLater: boolean) => {
      for (const line of lines) {
        const orderItemId = newId();
        await mutate(
          tx,
          `insert into order_items (id, merchant_id, order_id, item_id, name_ar, name_en, unit_price, qty, added_later, original_price, discount, offer_name, components)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderItemId,
            merchantId,
            orderId,
            line.item_id,
            line.name_ar,
            line.name_en,
            line.unit_price,
            line.qty,
            addedLater ? 1 : 0,
            line.original_price,
            line.discount,
            line.offer_name,
            line.components,
          ]
        );
        for (const option of line.options) {
          await mutate(
            tx,
            `insert into order_item_options (id, merchant_id, order_id, order_item_id, group_name, option_name, price_delta)
             values (?, ?, ?, ?, ?, ?, ?)`,
            [newId(), merchantId, orderId, orderItemId, option.group_name, option.option_name, option.price_delta]
          );
        }
      }
    };

    /**
     * The order's totals with the best order offer: worked out from its lines
     * (gift lines aside), so a guest who adds to a waiting order gets the offer
     * the whole order now reaches. A gift is (re)placed as a line at no charge.
     */
    const settle = async (orderId: string, baseFee: number, rates: { taxRate: number; serviceRate: number; included: boolean }) => {
      const sum = await selectOne<{ subtotal: number }>(
        tx,
        'select coalesce(sum(unit_price * qty), 0) as subtotal from order_items where order_id = ? and is_gift = 0',
        [orderId]
      );
      const itemsTotal = money2(Number(sum?.subtotal ?? 0));
      // each line's unit as quantity offers count it: its own price, without its add-ons
      const offerLines = (
        await selectAll<{ item_id: string; qty: number; unit_price: number; extras: number; section_id: string | null; kind: string | null }>(
          tx,
          `select oi.item_id, oi.qty, oi.unit_price,
                  coalesce((select sum(price_delta) from order_item_options where order_item_id = oi.id), 0) as extras,
                  mi.section_id, mi.kind
             from order_items oi left join menu_items mi on mi.id = oi.item_id
            where oi.order_id = ? and oi.is_gift = 0`,
          [orderId]
        )
      ).map((row) => ({
        item_id: String(row.item_id),
        section_id: String(row.section_id ?? ''),
        kind: row.kind === 'meal' ? ('meal' as const) : ('item' as const),
        unit: money2(Number(row.unit_price) - Number(row.extras ?? 0)),
        qty: Number(row.qty),
      }));
      // a shop that counts offers on the table bill gives table orders none here: the bill gets it when paid
      const { applied } = evaluateOrderOffers(
        input.mode === 'dine_in' && settings.menu.offersOnBill ? [] : orderOffers,
        { subtotal: itemsTotal, mode: input.mode, deliveryFee: baseFee, lines: offerLines },
        offerClock
      );
      await mutate(tx, 'delete from order_items where order_id = ? and is_gift = 1', [orderId]);
      if (applied?.offer.type === 'gift' && applied.offer.gift_item_id) {
        await mutate(
          tx,
          `insert into order_items (id, merchant_id, order_id, item_id, name_ar, name_en, unit_price, qty, added_later, original_price, discount, offer_name, is_gift)
           values (?, ?, ?, ?, ?, ?, 0, 1, 0, ?, ?, ?, 1)`,
          [
            newId(),
            merchantId,
            orderId,
            applied.offer.gift_item_id,
            applied.offer.gift_name_ar ?? applied.offer.name_ar,
            applied.offer.gift_name_en ?? null,
            applied.gift_value,
            applied.gift_value,
            applied.offer.name_ar,
          ]
        );
      }
      const discount = applied?.discount ?? 0;
      const waived = applied?.waived ?? 0;
      const fee = money2(Math.max(0, baseFee - waived));
      // a loyalty reward held on the order comes off after the offers
      const rewardRow = await selectOne<Record<string, unknown>>(
        tx,
        `select reward_kind, reward_item_id, reward_section_id, reward_value from orders where id = ? and reward_status in ('held', 'used')`,
        [orderId]
      );
      const rewardOff = rewardRow ? rewardDiscount(givesFromRow(rewardRow), offerLines, money2(itemsTotal - discount)) : 0;
      const charges = orderCharges(money2(itemsTotal - discount - rewardOff), input.mode, rates);
      const total = money2(itemsTotal - discount - rewardOff + charges.added + fee);
      await mutate(
        tx,
        `update orders set total = ?, service_amount = ?, tax_amount = ?, order_discount = ?, order_offer_name = ?, delivery_fee = ?, delivery_waived = ?, reward_discount = ?
          where id = ? and merchant_id = ?`,
        [total, charges.service, charges.tax, discount, applied ? applied.offer.name_ar : null, fee, waived, rewardOff, orderId, merchantId]
      );
      return total;
    };

    // An order of this guest that is still waiting to be started takes these items.
    // A shop that auto-accepts has no such order: its orders are in the kitchen at once.
    // At a table only an order sent from that table's signed QR joins (see table-link.ts).
    const candidate =
      initialStatus === 'new' && hasGuestKey(key) && (input.mode !== 'dine_in' || input.table_verified === true)
        ? await selectOne<{
            id: string;
            order_number: number;
            tracking_token: string;
            delivery_fee: number;
            delivery_waived: number;
            tax_rate: number;
            service_rate: number;
            charges_included: number;
            customer_name: string | null;
            customer_phone: string | null;
            note: string | null;
            delivery_address: string | null;
          }>(
            tx,
            `select id, order_number, tracking_token, delivery_fee, delivery_waived, tax_rate, service_rate, charges_included, customer_name, customer_phone, note, delivery_address
               from orders
              where merchant_id = ? and branch_id = ? and mode = ? and status = 'new' and paid_at is null and created_at >= ?
                and (mode <> 'dine_in' or table_verified = 1)
                and ${GUEST_MATCH_SQL}
              order by created_at desc
              limit 1
              for update`,
            [merchantId, input.branch_id, input.mode, windowStart, ...guestMatchParams(key)]
          )
        : null;
    const mergeable =
      candidate &&
      sameGuest(input.mode, candidate, {
        name: input.customer_name ?? null,
        phone: input.customer_phone ?? null,
        address: input.mode === 'delivery' ? input.delivery_address ?? null : null,
      })
        ? candidate
        : null;

    // a reward the guest picked goes on the order (once: an order holds one reward)
    const attachReward = async (orderId: string) => {
      if (!input.reward) return;
      const has = await selectOne<{ reward_status: string | null }>(tx, 'select reward_status from orders where id = ?', [orderId]);
      if (has?.reward_status) return;
      try {
        await holdReward(tx, merchantId, orderId, input.reward);
      } catch (error) {
        if (error instanceof RewardRefused) throw new RepoError(`orders.${error.message}`);
        throw error;
      }
    };
    // a free item or section reward needs that item in the order
    const checkReward = async (orderId: string) => {
      if (!input.reward) return;
      const row = await selectOne<{ reward_kind: string | null; reward_discount: number }>(tx, 'select reward_kind, reward_discount from orders where id = ?', [orderId]);
      if ((row?.reward_kind === 'item' || row?.reward_kind === 'section') && Number(row.reward_discount) <= 0) throw new RepoError('orders.reward_item');
    };

    if (mergeable) {
      await insertLines(mergeable.id, true);
      await attachReward(mergeable.id);
      // the fee and rates written on the order when it was placed, not today's settings
      const total = await settle(mergeable.id, money2(Number(mergeable.delivery_fee ?? 0) + Number(mergeable.delivery_waived ?? 0)), {
        taxRate: Number(mergeable.tax_rate ?? 0),
        serviceRate: Number(mergeable.service_rate ?? 0),
        included: Number(mergeable.charges_included ?? 0) === 1,
      });
      await checkReward(mergeable.id);
      await mutate(
        tx,
        `update orders
            set note = ?, customer_name = ?, customer_phone = ?, delivery_address = ?,
                items_added_at = ?, updated_at = ?
          where id = ? and merchant_id = ?`,
        [
          mergeNote(mergeable.note, input.note),
          mergeable.customer_name ?? input.customer_name,
          mergeable.customer_phone ?? input.customer_phone,
          input.mode === 'delivery' ? address ?? mergeable.delivery_address : null,
          time,
          time,
          mergeable.id,
          merchantId,
        ]
      );
      return {
        id: mergeable.id,
        order_number: Number(mergeable.order_number),
        tracking_token: String(mergeable.tracking_token),
        merged: true,
        total,
        added_subtotal: subtotal,
        other_in_progress: false,
      };
    }

    // A new order: numbered under the same lock, so two orders of the same shop never
    // share a number (daily or running).
    const last = dayStart
      ? await selectOne<{ n: number }>(
          tx,
          'select coalesce(max(order_number), 0) as n from orders where merchant_id = ? and created_at >= ?',
          [merchantId, dayStart]
        )
      : await selectOne<{ n: number }>(tx, 'select coalesce(max(order_number), 0) as n from orders where merchant_id = ?', [
          merchantId,
        ]);
    const number = Number(last?.n ?? 0) + 1;
    const orderId = newId();
    // The public tracking page is opened with this token, never by guessing numbers.
    const trackingToken = randomBytes(16).toString('hex');
    const charges = orderCharges(subtotal, input.mode, shopRates);
    const total = money2(subtotal + charges.added + deliveryFee);

    await mutate(
      tx,
      `insert into orders (id, merchant_id, branch_id, order_number, mode, table_label, customer_name, customer_phone,
                           note, status, total, tracking_token, delivery_address, delivery_fee,
                           service_amount, tax_amount, service_rate, tax_rate, charges_included,
                           device_id, created_at, updated_at, delivery_zone, table_verified)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        merchantId,
        input.branch_id,
        number,
        input.mode,
        input.table_label,
        input.customer_name,
        input.customer_phone,
        input.note,
        initialStatus,
        total,
        trackingToken,
        address,
        deliveryFee,
        charges.service,
        charges.tax,
        charges.serviceRate,
        charges.taxRate,
        charges.included ? 1 : 0,
        deviceId,
        time,
        time,
        zone ? zone.name.slice(0, 80) : null,
        input.mode === 'dine_in' && input.table_verified === true ? 1 : 0,
      ]
    );
    await insertLines(orderId, false);
    await attachReward(orderId);
    const settledTotal = await settle(orderId, deliveryFee, shopRates);
    await checkReward(orderId);

    // Is the kitchen already working on another order of this guest? The guest is
    // told so on their tracking page; it does not change what is written here.
    const inProgress = hasGuestKey(key)
      ? await selectOne<{ n: number }>(
          tx,
          `select count(*) as n from orders
            where merchant_id = ? and branch_id = ? and status in ('preparing', 'ready')
              and ${GUEST_MATCH_SQL}`,
          [merchantId, input.branch_id, ...guestMatchParams(key)]
        )
      : null;

    return {
      id: orderId,
      order_number: number,
      tracking_token: trackingToken,
      merged: false,
      total: settledTotal,
      added_subtotal: subtotal,
      other_in_progress: Number(inProgress?.n ?? 0) > 0,
    };
  });
}
