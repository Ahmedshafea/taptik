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

export interface AppSettings {
  menu: MenuSettings;
  cashier: CashierSettings;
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
  };
}

export function flag(formData: FormData, name: string): boolean {
  const value = formData.get(name);
  return value === 'on' || value === 'true' || value === '1';
}
