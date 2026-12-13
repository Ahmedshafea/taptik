import { offerState, type ShopClock } from './offers';

/**
 * Offers on the whole order: free delivery, a discount once the order reaches an
 * amount, or a gift item. Pure and shared, so the guest's cart shows exactly what
 * the order is charged (the server prices it again with this code).
 *
 * Rules: an offer counts when it is switched on, live by the shop's clock, meant
 * for the order's way (table, pickup, delivery), and the items reach its minimum.
 * At most one applies: the one worth most to the guest. A discount comes off the
 * items before VAT and service are worked out; free delivery waives the fee; a
 * gift adds its item at no charge.
 *
 * Quantity offers count the units of their set (sections and/or items; none
 * means the whole menu, meals only when named), at each unit's own price after
 * any item offer and without its add-ons:
 *  - buy X get Y: units sorted from dearest, taken in groups of X+Y; in each
 *    group the Y cheapest are free. "Same item" counts each item on its own.
 *  - any N for a price: units sorted from dearest, in groups of N; a group
 *    costs the set price when that is less than its units.
 */

export type OrderOfferType = 'free_delivery' | 'order_discount' | 'gift' | 'buy_x_get_y' | 'bundle_price';
export const QUANTITY_TYPES: OrderOfferType[] = ['buy_x_get_y', 'bundle_price'];
export type OrderMode = 'dine_in' | 'pickup' | 'delivery';
export type OfferAudience = 'all' | 'first_order' | 'lapsed' | 'spent' | 'members';
export const AUDIENCES: OfferAudience[] = ['all', 'first_order', 'lapsed', 'spent', 'members'];

export interface OrderOffer {
  id: string;
  name_ar: string;
  name_en: string | null;
  type: OrderOfferType;
  min_subtotal: number;
  kind: 'percent' | 'amount' | null;
  value: number | null;
  max_discount: number | null;
  gift_item_id: string | null;
  /** the gift as the menu shows it; null when the item is gone or sold out */
  gift_name_ar?: string | null;
  gift_name_en?: string | null;
  gift_price?: number | null;
  modes: OrderMode[];
  /** quantity offers */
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
  /** days of the week it repeats on, "5" or "0,6"; null: every day */
  weekdays?: string | null;
  /** who it is for; missing means everyone */
  audience?: OfferAudience;
  /** lapsed: no order in this many days */
  audience_days?: number | null;
  /** spent: this much or more in total */
  audience_amount?: number | null;
}

/** What the shop knows about the phone number on an order, for targeted offers. */
export interface GuestHistory {
  /** orders served before this one */
  orders: number;
  /** the last of them, ISO time */
  last_order_at: string | null;
  /** what they paid for them */
  spent: number;
  /** has a loyalty card here */
  member: boolean;
}

/**
 * Whether an offer is for this guest. Everyone's offers always are; a targeted
 * offer needs the guest's phone number (history null means none was given).
 */
export function offerFitsGuest(offer: Pick<OrderOffer, 'audience' | 'audience_days' | 'audience_amount'>, guest: GuestHistory | null, now = Date.now()): boolean {
  const audience = offer.audience ?? 'all';
  if (audience === 'all') return true;
  if (!guest) return false;
  if (audience === 'first_order') return guest.orders === 0;
  if (audience === 'members') return guest.member;
  if (audience === 'spent') return guest.spent > 0 && guest.spent + 0.0001 >= Math.max(0, Number(offer.audience_amount ?? 0));
  // lapsed: came before, then stayed away
  if (guest.orders === 0 || !guest.last_order_at) return false;
  const days = Math.max(1, Number(offer.audience_days ?? 30));
  return now - new Date(guest.last_order_at).getTime() >= days * 86_400_000;
}

export interface AppliedOrderOffer {
  offer: OrderOffer;
  /** off the items */
  discount: number;
  /** delivery fee waived */
  waived: number;
  /** the gift item's own price (it is added at no charge) */
  gift_value: number;
  /** what it is worth to the guest */
  worth: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** A cart line as quantity offers see it: the unit's own price (after item offers, without add-ons). */
export interface OfferLine {
  item_id: string;
  section_id: string;
  kind?: 'item' | 'meal';
  unit: number;
  qty: number;
}

export function inOfferSet(offer: Pick<OrderOffer, 'target_sections' | 'target_items'>, line: Pick<OfferLine, 'item_id' | 'section_id' | 'kind'>): boolean {
  const sections = offer.target_sections ?? [];
  const items = offer.target_items ?? [];
  if (items.includes(line.item_id)) return true;
  if (line.kind === 'meal') return false;
  if (sections.length === 0 && items.length === 0) return true;
  return sections.includes(line.section_id);
}

/** What a quantity offer takes off these lines. */
export function quantityDiscount(offer: OrderOffer, lines: OfferLine[]): number {
  const pool = lines.filter((line) => inOfferSet(offer, line));
  const groups = offer.same_item
    ? [...new Set(pool.map((line) => line.item_id))].map((id) => pool.filter((line) => line.item_id === id))
    : [pool];
  let total = 0;
  for (const group of groups) {
    const units = group.flatMap((line) => Array.from({ length: Math.max(0, Math.floor(line.qty)) }, () => Math.max(0, line.unit))).sort((a, b) => b - a);
    if (offer.type === 'buy_x_get_y') {
      const buy = Math.max(1, Number(offer.buy_qty ?? 0));
      const get = Math.max(1, Number(offer.get_qty ?? 0));
      for (let start = 0; start + buy + get <= units.length; start += buy + get) {
        const chunk = units.slice(start, start + buy + get);
        total += chunk.slice(buy).reduce((sum, unit) => sum + unit, 0);
      }
    } else if (offer.type === 'bundle_price') {
      const size = Math.max(2, Number(offer.bundle_qty ?? 0));
      const price = Math.max(0, Number(offer.bundle_price ?? 0));
      for (let start = 0; start + size <= units.length; start += size) {
        const sum = units.slice(start, start + size).reduce((acc, unit) => acc + unit, 0);
        if (sum > price) total += sum - price;
      }
    }
  }
  return round2(total);
}

/** How many more units of the set reach the next group, or null when it does not apply. */
export function unitsToNext(offer: OrderOffer, lines: OfferLine[]): number | null {
  const pool = lines.filter((line) => inOfferSet(offer, line));
  const size = offer.type === 'buy_x_get_y' ? Math.max(1, Number(offer.buy_qty ?? 0)) + Math.max(1, Number(offer.get_qty ?? 0)) : Math.max(2, Number(offer.bundle_qty ?? 0));
  if (offer.same_item) {
    // the item closest to its next group
    let best: number | null = null;
    for (const id of new Set(pool.map((line) => line.item_id))) {
      const count = pool.filter((line) => line.item_id === id).reduce((sum, line) => sum + line.qty, 0);
      const need = size - (count % size);
      if (need < size && (best === null || need < best)) best = need;
    }
    return best;
  }
  const count = pool.reduce((sum, line) => sum + line.qty, 0);
  if (count === 0) return null;
  const need = size - (count % size);
  return need < size ? need : null;
}

function worthOf(offer: OrderOffer, subtotal: number, deliveryFee: number, mode: OrderMode, lines: OfferLine[] = []): AppliedOrderOffer | null {
  if (offer.type === 'buy_x_get_y' || offer.type === 'bundle_price') {
    const discount = Math.min(subtotal, quantityDiscount(offer, lines));
    return discount > 0 ? { offer, discount, waived: 0, gift_value: 0, worth: discount } : null;
  }
  if (offer.type === 'free_delivery') {
    if (mode !== 'delivery' || !(deliveryFee > 0)) return null;
    return { offer, discount: 0, waived: round2(deliveryFee), gift_value: 0, worth: round2(deliveryFee) };
  }
  if (offer.type === 'order_discount') {
    const value = Number(offer.value ?? 0);
    if (!(value > 0) || !(subtotal > 0)) return null;
    let discount = offer.kind === 'amount' ? value : (subtotal * Math.min(100, value)) / 100;
    if (offer.kind !== 'amount' && offer.max_discount && offer.max_discount > 0) discount = Math.min(discount, offer.max_discount);
    discount = round2(Math.min(subtotal, discount));
    return discount > 0 ? { offer, discount, waived: 0, gift_value: 0, worth: discount } : null;
  }
  const price = Number(offer.gift_price ?? 0);
  if (!offer.gift_item_id || offer.gift_price === null || offer.gift_price === undefined) return null;
  return { offer, discount: 0, waived: 0, gift_value: round2(price), worth: round2(price) };
}

/** The offers that could apply to this kind of order right now (minimum aside). */
export function liveOrderOffers(offers: OrderOffer[], mode: OrderMode, clock: ShopClock): OrderOffer[] {
  return offers.filter((offer) => offer.modes.includes(mode) && offerState(offer, clock) === 'live');
}

export interface OrderOfferResult {
  applied: AppliedOrderOffer | null;
  /** the closest offer not reached yet that is worth more than the applied one */
  next: { offer: OrderOffer; remaining: number } | null;
  /** a quantity offer a few more units away: "add 1 more and get it free" */
  nextUnits: { offer: OrderOffer; units: number } | null;
}

export function evaluateOrderOffers(
  offers: OrderOffer[],
  input: { subtotal: number; mode: OrderMode; deliveryFee: number; lines?: OfferLine[] },
  clock: ShopClock
): OrderOfferResult {
  const live = liveOrderOffers(offers, input.mode, clock);
  const lines = input.lines ?? [];
  let applied: AppliedOrderOffer | null = null;
  for (const offer of live) {
    if (input.subtotal + 0.0001 < offer.min_subtotal) continue;
    const worth = worthOf(offer, input.subtotal, input.deliveryFee, input.mode, lines);
    if (worth && (!applied || worth.worth > applied.worth)) applied = worth;
  }
  let next: OrderOfferResult['next'] = null;
  for (const offer of live) {
    if (QUANTITY_TYPES.includes(offer.type)) continue;
    if (input.subtotal + 0.0001 >= offer.min_subtotal) continue;
    // what it would be worth once reached, to say only what is better than now
    const worth = worthOf(offer, offer.min_subtotal, input.deliveryFee, input.mode);
    if (!worth || (applied && worth.worth <= applied.worth)) continue;
    const remaining = round2(offer.min_subtotal - input.subtotal);
    if (!next || remaining < next.remaining) next = { offer, remaining };
  }
  let nextUnits: OrderOfferResult['nextUnits'] = null;
  for (const offer of live) {
    if (!QUANTITY_TYPES.includes(offer.type) || input.subtotal + 0.0001 < offer.min_subtotal) continue;
    const units = unitsToNext(offer, lines);
    if (units === null) continue;
    if (!nextUnits || units < nextUnits.units) nextUnits = { offer, units };
  }
  return { applied, next, nextUnits };
}
