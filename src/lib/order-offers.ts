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
 */

export type OrderOfferType = 'free_delivery' | 'order_discount' | 'gift';
export type OrderMode = 'dine_in' | 'pickup' | 'delivery';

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
  starts_on: string | null;
  ends_on: string | null;
  daily_from: string | null;
  daily_to: string | null;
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

function worthOf(offer: OrderOffer, subtotal: number, deliveryFee: number, mode: OrderMode): AppliedOrderOffer | null {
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
}

export function evaluateOrderOffers(
  offers: OrderOffer[],
  input: { subtotal: number; mode: OrderMode; deliveryFee: number },
  clock: ShopClock
): OrderOfferResult {
  const live = liveOrderOffers(offers, input.mode, clock);
  let applied: AppliedOrderOffer | null = null;
  for (const offer of live) {
    if (input.subtotal + 0.0001 < offer.min_subtotal) continue;
    const worth = worthOf(offer, input.subtotal, input.deliveryFee, input.mode);
    if (worth && (!applied || worth.worth > applied.worth)) applied = worth;
  }
  let next: OrderOfferResult['next'] = null;
  for (const offer of live) {
    if (input.subtotal + 0.0001 >= offer.min_subtotal) continue;
    // what it would be worth once reached, to say only what is better than now
    const worth = worthOf(offer, offer.min_subtotal, input.deliveryFee, input.mode);
    if (!worth || (applied && worth.worth <= applied.worth)) continue;
    const remaining = round2(offer.min_subtotal - input.subtotal);
    if (!next || remaining < next.remaining) next = { offer, remaining };
  }
  return { applied, next };
}
