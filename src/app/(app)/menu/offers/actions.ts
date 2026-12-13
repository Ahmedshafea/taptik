'use server';

import { AUDIENCES, type OfferAudience } from '@/lib/order-offers';
import { parseWeekdays } from '@/lib/offers';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import {
  getAppSettings,
  listOffers,
  listOrderOffers,
  saveAppSettings,
  createOffer,
  createOrderOffer,
  deleteOffer,
  deleteOrderOffer,
  setOfferActive,
  setOrderOfferActive,
  updateOffer,
  updateOrderOffer,
  type OfferInput,
  type OrderOfferInput,
} from '@/lib/repo';

const digits = (value: string) => value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(',', '.');
const day = (value: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '')) ? String(value) : null);
const clock = (value: FormDataEntryValue | null) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value ?? '')) ? String(value) : null);
const ids = (formData: FormData, name: string) =>
  [...new Set(formData.getAll(name).map(String).filter((value) => /^[A-Za-z0-9-]{1,64}$/.test(value)))].slice(0, 500);

function back(code: string, anchor = ''): never {
  revalidatePath('/menu/offers');
  revalidatePath('/menu');
  redirect(`/menu/offers?${code}&at=${Date.now()}${anchor ? `#${anchor}` : ''}`);
}

/** The form's fields checked: a name, a value above zero (a percentage up to 100), and something to cover. */
function readOffer(formData: FormData): OfferInput | string {
  const name = String(formData.get('name') ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!name) return 'name';
  const kind = String(formData.get('kind') ?? 'percent') === 'amount' ? 'amount' : 'percent';
  const value = Math.round(Number(digits(String(formData.get('value') ?? ''))) * 100) / 100;
  if (!(value > 0) || (kind === 'percent' && value > 100) || value > 100000) return 'value';
  const scopeRaw = String(formData.get('scope') ?? 'all');
  const scope = scopeRaw === 'sections' ? 'sections' : scopeRaw === 'items' ? 'items' : 'all';
  const sectionIds = ids(formData, 'section_ids');
  const itemIds = ids(formData, 'item_ids');
  if (scope === 'sections' && sectionIds.length === 0) return 'targets';
  if (scope === 'items' && itemIds.length === 0) return 'targets';
  const startsOn = day(formData.get('starts_on'));
  const endsOn = day(formData.get('ends_on'));
  if (startsOn && endsOn && endsOn < startsOn) return 'dates';
  const from = clock(formData.get('daily_from'));
  const to = clock(formData.get('daily_to'));
  return {
    name_ar: name,
    name_en: String(formData.get('name_en') ?? '').trim().slice(0, 60) || null,
    kind,
    value,
    scope,
    section_ids: sectionIds,
    item_ids: itemIds,
    starts_on: startsOn,
    ends_on: endsOn,
    // both or neither: one time alone means nothing
    daily_from: from && to ? from : null,
    daily_to: from && to ? to : null,
    weekdays: readWeekdays(formData),
    is_active: String(formData.get('is_active') ?? '') !== '',
  };
}

export async function createOfferAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const input = readOffer(formData);
  if (typeof input === 'string') back(`error=${input}&new=items`, 'new-offer');
  const id = await createOffer(merchant.id, input);
  back('saved=1', `offer-${id}`);
}

export async function updateOfferAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const offerId = String(formData.get('offerId') ?? '');
  const input = readOffer(formData);
  if (typeof input === 'string') back(`error=${input}`, `offer-${offerId}`);
  if (offerId) await updateOffer(merchant.id, offerId, input);
  back('saved=1', `offer-${offerId}`);
}

export async function toggleOfferAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const offerId = String(formData.get('offerId') ?? '');
  if (offerId) await setOfferActive(merchant.id, offerId, String(formData.get('active') ?? '') === '1');
  back('saved=1', `offer-${offerId}`);
}

export async function deleteOfferAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const offerId = String(formData.get('offerId') ?? '');
  if (offerId) await deleteOffer(merchant.id, offerId);
  back('saved=1');
}

/* ---- offers on the whole order: free delivery, a discount over an amount, a gift ---- */

const ORDER_TYPES = ['free_delivery', 'order_discount', 'gift', 'buy_x_get_y', 'bundle_price'] as const;
const MODES = ['dine_in', 'pickup', 'delivery'] as const;

function readOrderOffer(formData: FormData): OrderOfferInput | string {
  const type = String(formData.get('type') ?? '') as (typeof ORDER_TYPES)[number];
  if (!ORDER_TYPES.includes(type)) return 'type';
  const name = String(formData.get('name') ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!name) return 'name';
  const min = Math.round(Number(digits(String(formData.get('min_subtotal') ?? '0') || '0')) * 100) / 100;
  if (!(min >= 0) || min > 1000000) return 'min';
  const kind = String(formData.get('kind') ?? 'percent') === 'amount' ? 'amount' : 'percent';
  const value = Math.round(Number(digits(String(formData.get('value') ?? ''))) * 100) / 100;
  if (type === 'order_discount' && (!(value > 0) || (kind === 'percent' && value > 100) || value > 100000)) return 'value';
  const maxRaw = Math.round(Number(digits(String(formData.get('max_discount') ?? ''))) * 100) / 100;
  const giftItem = String(formData.get('gift_item_id') ?? '') || null;
  if (type === 'gift' && !giftItem) return 'gift';
  // free delivery is for delivery orders; the others for the ways ticked
  const modes = type === 'free_delivery' ? ['delivery' as const] : MODES.filter((mode) => formData.getAll('modes').map(String).includes(mode));
  if (modes.length === 0) return 'modes';
  // quantity offers: how many to buy and get, or how many for what price, and the set they count
  const count = (field: string) => Math.floor(Number(digits(String(formData.get(field) ?? ''))));
  const buyQty = count('buy_qty');
  const getQty = count('get_qty');
  const bundleQty = count('bundle_qty');
  const bundlePrice = Math.round(Number(digits(String(formData.get('bundle_price') ?? ''))) * 100) / 100;
  if (type === 'buy_x_get_y' && (!(buyQty >= 1 && buyQty <= 20) || !(getQty >= 1 && getQty <= 20))) return 'buyGet';
  if (type === 'bundle_price' && (!(bundleQty >= 2 && bundleQty <= 20) || !(bundlePrice > 0) || bundlePrice > 100000)) return 'bundle';
  const startsOn = day(formData.get('starts_on'));
  const endsOn = day(formData.get('ends_on'));
  if (startsOn && endsOn && endsOn < startsOn) return 'dates';
  const from = clock(formData.get('daily_from'));
  const to = clock(formData.get('daily_to'));
  return {
    buy_qty: type === 'buy_x_get_y' ? buyQty : null,
    get_qty: type === 'buy_x_get_y' ? getQty : null,
    bundle_qty: type === 'bundle_price' ? bundleQty : null,
    bundle_price: type === 'bundle_price' ? bundlePrice : null,
    same_item: type === 'buy_x_get_y' && String(formData.get('match') ?? '') === 'same',
    target_sections: ids(formData, 'section_ids'),
    target_items: ids(formData, 'item_ids'),
    name_ar: name,
    name_en: null,
    type,
    min_subtotal: min,
    kind: type === 'order_discount' ? kind : null,
    value: type === 'order_discount' ? value : null,
    max_discount: type === 'order_discount' && kind === 'percent' && maxRaw > 0 ? maxRaw : null,
    gift_item_id: type === 'gift' ? giftItem : null,
    modes,
    starts_on: startsOn,
    ends_on: endsOn,
    daily_from: from && to ? from : null,
    daily_to: from && to ? to : null,
    weekdays: readWeekdays(formData),
    is_active: String(formData.get('is_active') ?? '') !== '',
    audience: (AUDIENCES as string[]).includes(String(formData.get('audience'))) ? (String(formData.get('audience')) as OfferAudience) : 'all',
    audience_days: Math.floor(Number(digits(String(formData.get('audience_days') ?? '30')) || 30)),
    audience_amount: Math.round(Number(digits(String(formData.get('audience_amount') ?? '0')) || 0) * 100) / 100,
  };
}

export async function createOrderOfferAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const input = readOrderOffer(formData);
  if (typeof input === 'string') back(`error=${input}&new=${encodeURIComponent(String(formData.get('type') ?? ''))}`, 'new-offer');
  const id = await createOrderOffer(merchant.id, input);
  back('saved=1', `order-offer-${id}`);
}

export async function updateOrderOfferAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const offerId = String(formData.get('offerId') ?? '');
  const input = readOrderOffer(formData);
  if (typeof input === 'string') back(`error=${input}`, `order-offer-${offerId}`);
  if (offerId) await updateOrderOffer(merchant.id, offerId, input);
  back('saved=1', `order-offer-${offerId}`);
}

export async function toggleOrderOfferAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const offerId = String(formData.get('offerId') ?? '');
  if (offerId) await setOrderOfferActive(merchant.id, offerId, String(formData.get('active') ?? '') === '1');
  back('saved=1', `order-offer-${offerId}`);
}

export async function deleteOrderOfferAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const offerId = String(formData.get('offerId') ?? '');
  if (offerId) await deleteOrderOffer(merchant.id, offerId);
  back('saved=1');
}

/** The days of the week ticked on the form; all seven or none mean every day. */
function readWeekdays(formData: FormData): string | null {
  const days = parseWeekdays(formData.getAll('weekdays').map(String).join(','));
  return days.length === 0 || days.length === 7 ? null : days.join(',');
}

/** The box at the top of the menu that announces an offer; it may follow one offer and show only while it is on. */
export async function saveMenuPromoAction(formData: FormData) {
  const { merchant } = await requireRole(['owner', 'manager']);
  const [settings, offers, orderOffers] = await Promise.all([getAppSettings(merchant.id), listOffers(merchant.id), listOrderOffers(merchant.id)]);
  const wanted = String(formData.get('promoOfferId') ?? '');
  const promoOfferId = [...offers, ...orderOffers].some((offer) => offer.id === wanted) ? wanted : '';
  await saveAppSettings(merchant.id, {
    ...settings,
    menu: {
      ...settings.menu,
      promoTitle: String(formData.get('promoTitle') ?? '').trim().slice(0, 60),
      promoText: String(formData.get('promoText') ?? '').trim().slice(0, 160),
      promoSectionId: String(formData.get('promoSectionId') ?? '').trim().slice(0, 64),
      promoOfferId,
    },
  });
  back('saved=1', 'menu-promo');
}
