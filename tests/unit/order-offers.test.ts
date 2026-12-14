import { describe, expect, it } from 'vitest';
import { evaluateOrderOffers, offerFitsGuest, quantityDiscount, unitsToNext, type OrderOffer, type OfferLine } from '@/lib/order-offers';

const clock = { day: '2026-12-14', minutes: 12 * 60 };
const DAY = 86_400_000;

function offer(partial: Partial<OrderOffer>): OrderOffer {
  return {
    id: partial.id ?? 'o1',
    name_ar: 'عرض',
    name_en: null,
    type: 'order_discount',
    min_subtotal: 0,
    kind: 'percent',
    value: 10,
    max_discount: null,
    gift_item_id: null,
    modes: ['dine_in', 'pickup', 'delivery'],
    starts_on: null,
    ends_on: null,
    daily_from: null,
    daily_to: null,
    ...partial,
  };
}

const line = (item: string, unit: number, qty: number, section = 's1'): OfferLine => ({ item_id: item, section_id: section, unit, qty });

describe('order discounts', () => {
  it('applies a percent discount with its cap', () => {
    const { applied } = evaluateOrderOffers([offer({ value: 20, max_discount: 15 })], { subtotal: 100, mode: 'pickup', deliveryFee: 0 }, clock);
    expect(applied?.discount).toBe(15);
  });

  it('never takes off more than the order is worth', () => {
    const { applied } = evaluateOrderOffers([offer({ kind: 'amount', value: 80 })], { subtotal: 50, mode: 'pickup', deliveryFee: 0 }, clock);
    expect(applied?.discount).toBe(50);
  });

  it('waits for the minimum, and says how much is left', () => {
    const result = evaluateOrderOffers([offer({ min_subtotal: 200 })], { subtotal: 150, mode: 'pickup', deliveryFee: 0 }, clock);
    expect(result.applied).toBeNull();
    expect(result.next?.remaining).toBe(50);
  });

  it('picks the offer worth most, and free delivery only on delivery', () => {
    const offers = [offer({ id: 'pct', value: 5 }), offer({ id: 'ship', type: 'free_delivery', kind: null, value: null })];
    expect(evaluateOrderOffers(offers, { subtotal: 100, mode: 'delivery', deliveryFee: 25 }, clock).applied?.offer.id).toBe('ship');
    expect(evaluateOrderOffers(offers, { subtotal: 100, mode: 'pickup', deliveryFee: 25 }, clock).applied?.offer.id).toBe('pct');
  });

  it('ignores an offer outside its dates or its modes', () => {
    expect(evaluateOrderOffers([offer({ ends_on: '2026-12-01' })], { subtotal: 100, mode: 'pickup', deliveryFee: 0 }, clock).applied).toBeNull();
    expect(evaluateOrderOffers([offer({ modes: ['delivery'] })], { subtotal: 100, mode: 'dine_in', deliveryFee: 0 }, clock).applied).toBeNull();
  });
});

describe('quantity offers', () => {
  it('buy 2 get 1: the cheapest unit of each group of three is free', () => {
    const o = offer({ type: 'buy_x_get_y', buy_qty: 2, get_qty: 1 });
    expect(quantityDiscount(o, [line('a', 30, 2), line('b', 20, 1)])).toBe(20);
    // six units: two groups
    expect(quantityDiscount(o, [line('a', 10, 6)])).toBe(20);
  });

  it('a bundle price takes off only what is above the bundle', () => {
    const o = offer({ type: 'bundle_price', bundle_qty: 3, bundle_price: 50 });
    expect(quantityDiscount(o, [line('a', 20, 3)])).toBe(10);
    expect(quantityDiscount(o, [line('a', 15, 3)])).toBe(0);
  });

  it('counts only the offer set, and same-item offers per item', () => {
    const o = offer({ type: 'buy_x_get_y', buy_qty: 1, get_qty: 1, target_sections: ['drinks'], same_item: true });
    expect(quantityDiscount(o, [line('tea', 10, 1, 'drinks'), line('coffee', 20, 1, 'drinks')])).toBe(0);
    expect(quantityDiscount(o, [line('tea', 10, 2, 'drinks'), line('cake', 50, 2, 'sweets')])).toBe(10);
  });

  it('says how many more units reach the next free one', () => {
    const o = offer({ type: 'buy_x_get_y', buy_qty: 2, get_qty: 1 });
    expect(unitsToNext(o, [line('a', 10, 2)])).toBe(1);
    expect(unitsToNext(o, [line('a', 10, 3)])).toBeNull();
  });
});

describe('offers for some guests', () => {
  const history = (orders: number, lastDaysAgo: number | null, spent = 0, member = false) => ({
    orders,
    last_order_at: lastDaysAgo === null ? null : new Date(Date.now() - lastDaysAgo * DAY).toISOString(),
    spent,
    member,
  });

  it('first order: only a phone with no orders', () => {
    expect(offerFitsGuest({ audience: 'first_order' }, history(0, null))).toBe(true);
    expect(offerFitsGuest({ audience: 'first_order' }, history(1, 3))).toBe(false);
    expect(offerFitsGuest({ audience: 'first_order' }, null)).toBe(false);
  });

  it('lapsed: came before and stayed away the set days', () => {
    expect(offerFitsGuest({ audience: 'lapsed', audience_days: 30 }, history(4, 40))).toBe(true);
    expect(offerFitsGuest({ audience: 'lapsed', audience_days: 30 }, history(4, 10))).toBe(false);
  });

  it('spent and members', () => {
    expect(offerFitsGuest({ audience: 'spent', audience_amount: 500 }, history(5, 2, 600))).toBe(true);
    expect(offerFitsGuest({ audience: 'spent', audience_amount: 500 }, history(5, 2, 100))).toBe(false);
    expect(offerFitsGuest({ audience: 'members' }, history(0, null, 0, true))).toBe(true);
  });
});
