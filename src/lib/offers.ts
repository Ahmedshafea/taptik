/**
 * Offers and discounts: which offer applies to an item right now, and what it
 * takes off. Pure and shared, so the guest menu shows exactly the price the
 * order is charged (the order is priced again on the server with this code).
 *
 * Rules: an offer is live between its start and end dates (inclusive, in the
 * shop's time zone) and, if set, only between its daily times (a window like
 * 22:00 to 02:00 runs past midnight). It takes a percentage or a fixed amount off
 * the item's own price, never off its add-ons, and never below zero. When two
 * offers cover the same item, the one that takes off more applies; they never add up.
 * A meal is covered only by an offer that names it.
 */

export interface MenuOffer {
  id: string;
  name_ar: string;
  name_en: string | null;
  kind: 'percent' | 'amount';
  value: number;
  scope: 'all' | 'sections' | 'items';
  section_ids: string[];
  item_ids: string[];
  starts_on: string | null;
  ends_on: string | null;
  daily_from: string | null;
  daily_to: string | null;
}

export interface ShopClock {
  day: string; // YYYY-MM-DD
  minutes: number; // minutes since midnight
}

export function shopClock(timeZone: string, now = new Date()): ShopClock {
  const format = (zone: string) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timeZone);
  } catch {
    parts = format('UTC');
  }
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

const toMinutes = (clock: string | null) => {
  const match = clock ? /^(\d{2}):(\d{2})$/.exec(clock) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

export type OfferState = 'live' | 'later_today' | 'scheduled' | 'ended';

/** Where an offer stands right now (the switch on the offer is checked by the caller). */
export function offerState(offer: Pick<MenuOffer, 'starts_on' | 'ends_on' | 'daily_from' | 'daily_to'>, clock: ShopClock): OfferState {
  if (offer.ends_on && clock.day > offer.ends_on) return 'ended';
  if (offer.starts_on && clock.day < offer.starts_on) return 'scheduled';
  const from = toMinutes(offer.daily_from);
  const to = toMinutes(offer.daily_to);
  if (from === null || to === null || from === to) return 'live';
  const inside = from < to ? clock.minutes >= from && clock.minutes < to : clock.minutes >= from || clock.minutes < to;
  return inside ? 'live' : 'later_today';
}

export function offerCovers(offer: MenuOffer, item: { id: string; section_id: string; kind?: 'item' | 'meal' }): boolean {
  // a meal has its own price already: only an offer that names it takes more off
  if (item.kind === 'meal' && offer.scope !== 'items') return false;
  if (offer.scope === 'all') return true;
  if (offer.scope === 'sections') return offer.section_ids.includes(item.section_id);
  return offer.item_ids.includes(item.id);
}

/** What an offer takes off a price, rounded to the cent and never more than the price. */
export function discountFor(offer: Pick<MenuOffer, 'kind' | 'value'>, price: number): number {
  if (!(price > 0) || !(offer.value > 0)) return 0;
  const raw = offer.kind === 'percent' ? (price * Math.min(100, offer.value)) / 100 : offer.value;
  return Math.round(Math.min(price, raw) * 100) / 100;
}

export interface AppliedOffer {
  offer: MenuOffer;
  discount: number;
  price: number;
}

/** The offer that takes the most off this item right now, or null. */
export function bestOffer(item: { id: string; section_id: string; price: number; kind?: 'item' | 'meal' }, offers: MenuOffer[], clock: ShopClock): AppliedOffer | null {
  let best: AppliedOffer | null = null;
  for (const offer of offers) {
    if (!offerCovers(offer, item) || offerState(offer, clock) !== 'live') continue;
    const discount = discountFor(offer, item.price);
    if (discount > 0 && (!best || discount > best.discount)) best = { offer, discount, price: Math.round((item.price - discount) * 100) / 100 };
  }
  return best;
}

/** "-20%" or "-10" for a badge. */
export function offerBadge(offer: Pick<MenuOffer, 'kind' | 'value'>, money: (value: number) => string): string {
  return offer.kind === 'percent' ? `-${Number(offer.value)}%` : `-${money(Number(offer.value))}`;
}
