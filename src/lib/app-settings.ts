/** Menu and cashier settings, stored as one JSON blob per merchant. */

export interface MenuSettings {
  welcome: string;
  currencyDisplay: 'symbol' | 'code';
  showCalories: boolean;
  showPrepTime: boolean;
  ordersEnabled: boolean;
  waiterCall: boolean;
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
