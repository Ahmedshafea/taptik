/** Menu and cashier settings, stored as one JSON blob per merchant. */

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
  /** Public menu template (see lib/menu-templates). */
  template: string;
  /** Optional header picture for templates with a cover or split header. */
  coverUrl: string;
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

export interface AppSettings {
  menu: MenuSettings;
  cashier: CashierSettings;
  bookings: BookingSettings;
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
    template: 'classic',
    coverUrl: '',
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
    menu: { ...DEFAULT_SETTINGS.menu, ...(stored.menu ?? {}) },
    cashier: { ...DEFAULT_SETTINGS.cashier, ...(stored.cashier ?? {}) },
    bookings: { ...DEFAULT_SETTINGS.bookings, ...(stored.bookings ?? {}) },
  };
}

export function flag(formData: FormData, name: string): boolean {
  const value = formData.get(name);
  return value === 'on' || value === 'true' || value === '1';
}
