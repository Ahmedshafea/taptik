import type { WhatsAppOrders } from './whatsapp-order';
import type { DayHours } from './hours';
/** Menu and cashier settings, stored as one JSON blob per merchant. */

export interface DeliveryZone {
  name: string;
  fee: number;
}

/** Cleans what the owner typed: names trimmed and unique, fees 0 or more, at most 60. */
export function cleanZones(raw: unknown): DeliveryZone[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: DeliveryZone[] = [];
  for (const entry of raw) {
    const name = String((entry as DeliveryZone)?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const fee = Math.max(0, Math.round(Number((entry as DeliveryZone)?.fee) * 100) / 100 || 0);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, fee });
    if (out.length >= 60) break;
  }
  return out;
}

export interface Socials {
  instagram: string;
  facebook: string;
  tiktok: string;
  whatsapp: string;
}

/** Cleans a stored week of hours: seven days, each closed or with two "HH:MM" times. */
export function cleanWeek(raw: unknown): DayHours[] | null {
  if (!Array.isArray(raw) || raw.length !== 7) return null;
  const clock = (value: unknown) => (/^\d{2}:\d{2}$/.test(String(value ?? '')) ? String(value) : '');
  return raw.map((day) => ({ closed: Boolean((day as DayHours)?.closed), opensAt: clock((day as DayHours)?.opensAt), closesAt: clock((day as DayHours)?.closesAt) }));
}

export interface MenuSettings {
  welcome: string;
  currencyDisplay: 'symbol' | 'code';
  showCalories: boolean;
  showPrepTime: boolean;
  ordersEnabled: boolean;
  waiterCall: boolean;
  /** Delivery orders from the public menu, with one fixed fee added to the total. */
  deliveryEnabled: boolean;
  deliveryFee: number;
  /** Smallest order (before the fee) accepted for delivery; 0 = no minimum. */
  deliveryMin: number;
  /** Where the shop delivers, shown to the customer, e.g. "سموحة وجليم". */
  deliveryArea: string;
  /**
   * The areas the shop delivers to, each with its own fee. When there is at least
   * one, the guest picks from them (and nowhere else is accepted); when empty,
   * any address with the one fee above.
   */
  deliveryZones: DeliveryZone[];
  /** hours per day of the week (0 Sunday … 6 Saturday); null: the one daily range above */
  weekHours: DayHours[] | null;
  /** the shop's name in English, for guests reading the menu in English ('' = the name as is) */
  nameEn: string;
  /** guests may use a loyalty reward from their saved card while ordering */
  rewardsAtOrder: boolean;
  /**
   * After ordering, a button sends the order to the shop's WhatsApp from the guest's
   * own WhatsApp: on delivery and pickup orders, on every order, or never.
   */
  whatsappOrders: WhatsAppOrders;
  /** The number that gets those messages; empty: the WhatsApp in the contact links. */
  whatsappNumber: string;
  /** links to the shop's own pages, shown on the menu */
  socials: Socials;
  /** VAT and service in percent (0 = none); service is charged on dine-in only. */
  taxRate: number;
  serviceRate: number;
  /** true: the menu prices already include VAT and service, so nothing is added. */
  chargesIncluded: boolean;
  /**
   * Table orders: order and quantity offers count on the whole table bill when it
   * is paid (true), or on each order as it is sent (false). Delivery and pickup
   * orders always count on their own order.
   */
  offersOnBill: boolean;
  /** Usual wait shown under the name, e.g. 15-20 minutes; 0 hides it. */
  prepMin: number;
  prepMax: number;
  /** Daily opening hours as "HH:MM"; empty hides them. Closing may be after midnight. */
  opensAt: string;
  closesAt: string;
  /** The highlighted offer box on the menu; hidden when the title is empty. */
  promoTitle: string;
  promoText: string;
  promoSectionId: string;
  /** an offer the box follows: shown only while that offer is on ('' = always shown) */
  promoOfferId: string;
  /** Public menu template (see lib/menu-templates). */
  template: string;
  /** Optional header picture for templates with a cover or split header. */
  coverUrl: string;
  /** The part of the cover that must stay in view, in percent from the left and the top. */
  coverFocusX: number;
  coverFocusY: number;
  /** crop: fill the header around the focus point; full: the whole photo over a blurred copy of it. */
  coverFit: CoverFit;
}

export type CoverFit = 'crop' | 'full';

/** A focus value as stored: a whole percent from 0 to 100, the middle when unusable. */
export function cleanFocus(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 50;
}

export interface CashierSettings {
  sound: boolean;
  autoAccept: boolean;
  numbering: 'continuous' | 'daily';
  printing: 'none' | '80mm' | '58mm';
  currencyDisplay: 'symbol' | 'code';
}

export interface BookingSettings {
  /** The public booking page (/m/<slug>/book) takes requests. */
  enabled: boolean;
  /** Length of one bookable slot, in minutes. */
  slotMinutes: number;
  /** How long a booked table stays taken: the turn, in minutes. */
  turnMinutes: number;
  /** Guests the branch can serve in one turn; a party that does not fit is not offered. */
  capacity: number;
  /** Largest party the form accepts. */
  partyMax: number;
  /** How many days ahead a guest can book. */
  daysAhead: number;
  /** Notice, in minutes, before a slot on today's date can be booked. */
  leadMinutes: number;
  /** auto = the table is held at once; manual = the request waits in the dashboard. */
  confirmMode: 'auto' | 'manual';
}

/** The emails the shop owner may turn off; account and subscription emails always go. */
export interface EmailSettings {
  /** the daily summary of yesterday, by email (it stays readable in the dashboard) */
  digestEnabled: boolean;
  /** the hour, in the shop's time zone, it is sent from (0-23) */
  digestHour: number;
}

/** The automatic «we miss you» message on Google Wallet cards, for customers who stopped coming. */
export interface WinbackSettings {
  enabled: boolean;
  /** days without a visit before a card gets it */
  days: number;
  header: string;
  body: string;
}

export interface AppSettings {
  menu: MenuSettings;
  cashier: CashierSettings;
  bookings: BookingSettings;
  email: EmailSettings;
  winback: WinbackSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  menu: {
    welcome: '',
    currencyDisplay: 'symbol',
    showCalories: true,
    showPrepTime: true,
    ordersEnabled: true,
    waiterCall: true,
    deliveryEnabled: false,
    deliveryFee: 0,
    deliveryMin: 0,
    deliveryArea: '',
    deliveryZones: [],
    weekHours: null,
    nameEn: '',
    rewardsAtOrder: true,
    whatsappOrders: 'takeaway',
    whatsappNumber: '',
    socials: { instagram: '', facebook: '', tiktok: '', whatsapp: '' },
    taxRate: 0,
    serviceRate: 0,
    chargesIncluded: false,
    offersOnBill: false,
    prepMin: 0,
    prepMax: 0,
    opensAt: '',
    closesAt: '',
    promoTitle: '',
    promoText: '',
    promoSectionId: '',
    promoOfferId: '',
    template: 'classic',
    coverUrl: '',
    coverFocusX: 50,
    coverFocusY: 50,
    coverFit: 'crop',
  },
  cashier: {
    sound: true,
    autoAccept: false,
    numbering: 'continuous',
    printing: 'none',
    currencyDisplay: 'symbol',
  },
  bookings: {
    enabled: true,
    slotMinutes: 30,
    turnMinutes: 90,
    capacity: 24,
    partyMax: 8,
    daysAhead: 14,
    leadMinutes: 30,
    confirmMode: 'auto',
  },
  // 6 in the morning: when the digest went out before it could be chosen
  email: { digestEnabled: true, digestHour: 6 },
  winback: { enabled: false, days: 30, header: 'وحشتنا ☕', body: 'عدّي علينا النهارده، ختمك مستنيك.' },
};

export function parseSettings(raw: string | null | undefined): AppSettings {
  let stored: Partial<AppSettings> = {};
  if (raw) {
    try {
      const value = JSON.parse(raw) as Partial<AppSettings>;
      if (value && typeof value === 'object') stored = value;
    } catch {
      stored = {};
    }
  }
  return {
    menu: { ...DEFAULT_SETTINGS.menu, ...(stored.menu ?? {}), deliveryZones: cleanZones(stored.menu?.deliveryZones), weekHours: cleanWeek(stored.menu?.weekHours), socials: { ...DEFAULT_SETTINGS.menu.socials, ...(stored.menu?.socials ?? {}) },
      coverFocusX: cleanFocus(stored.menu?.coverFocusX ?? 50),
      coverFocusY: cleanFocus(stored.menu?.coverFocusY ?? 50),
      coverFit: stored.menu?.coverFit === 'full' ? 'full' : 'crop',
      whatsappOrders: (['off', 'takeaway', 'all'] as const).includes(stored.menu?.whatsappOrders as never) ? (stored.menu?.whatsappOrders as WhatsAppOrders) : 'takeaway' },
    cashier: { ...DEFAULT_SETTINGS.cashier, ...(stored.cashier ?? {}) },
    bookings: { ...DEFAULT_SETTINGS.bookings, ...(stored.bookings ?? {}) },
    email: { ...DEFAULT_SETTINGS.email, ...(stored.email ?? {}) },
    winback: { ...DEFAULT_SETTINGS.winback, ...(stored.winback ?? {}) },
  };
}

export function flag(formData: FormData, name: string): boolean {
  const value = formData.get(name);
  return value === 'on' || value === 'true' || value === '1';
}
