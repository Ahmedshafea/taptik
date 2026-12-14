export type Role = 'owner' | 'manager' | 'cashier';
export type StaffStatus = 'invited' | 'active' | 'disabled';

export interface UserRecord {
  id: string;
  email: string;
  password_hash: string;
  full_name: string | null;
  created_at: string;
}

export interface Merchant {
  id: string;
  name: string;
  slug: string | null;
  country: string;
  currency: string;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
  timezone: string;
  default_locale: string;
  menu_theme: 'dark' | 'light';
  brand_color: string | null;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Branch {
  id: string;
  merchant_id: string;
  name: string;
  code: string | null;
  menu_slug: string | null;
  address: string | null;
  /** the address in English, for guests reading the menu in English */
  address_en?: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Staff {
  id: string;
  merchant_id: string;
  user_id: string | null;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: Role;
  branch_id: string | null;
  status: StaffStatus;
  is_platform_admin: boolean;
  /** full = everything; support = helps shops, no money, plans, settings or deleting */
  admin_role: 'full' | 'support';
  invite_token: string;
  invited_at: string;
  accepted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Program {
  id: string;
  merchant_id: string;
  name: string;
  slug: string | null;
  description: string | null;
  type: 'points' | 'stamps' | 'cashback';
  points_per_currency: number;
  currency_per_point: number;
  stamps_required: number | null;
  reward_title: string | null;
  reward_description: string | null;
  reward_cost_points: number;
  /** what the program's own reward gives on an order (stamps programs) */
  reward_gives: import('./reward-gives').RewardGives;
  logo_url: string | null;
  background_color: string;
  text_color: string;
  terms: string | null;
  min_minutes_between_stamps: number;
  max_invoice_amount: number | null;
  invoice_required: boolean;
  welcome_points: number;
  join_enabled: boolean;
  /** Served menu orders earn on the guest's card. */
  earn_from_orders: boolean;
  /** Months without a visit after which the balance expires; null: never. */
  points_expire_months: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProgramReward {
  id: string;
  merchant_id: string;
  program_id: string;
  title: string;
  cost_points: number;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  /** what it gives when the guest uses it on an order (null: cashier only) */
  gives: import('./reward-gives').RewardGives;
}

export interface Customer {
  id: string;
  merchant_id: string;
  full_name: string;
  phone: string;
  email: string | null;
  birthday: string | null;
  notes: string | null;
  total_visits: number;
  total_spent: number;
  marketing_opt_in: boolean;
  auth_provider: string;
  external_id: string | null;
  created_at: string;
}

export interface Card {
  id: string;
  merchant_id: string;
  customer_id: string;
  program_id: string;
  card_number: string;
  card_code: string | null;
  welcome_granted: boolean;
  points: number;
  stamps: number;
  balance: number;
  status: 'active' | 'suspended' | 'expired';
  issued_at: string;
  expires_at: string | null;
  last_visit_at: string | null;
}

export interface Transaction {
  id: string;
  merchant_id: string;
  card_id: string;
  branch_id: string | null;
  staff_id: string | null;
  type: 'earn' | 'redeem' | 'adjust' | 'refund' | 'expire';
  amount: number;
  points: number;
  stamps: number;
  note: string | null;
  invoice_number: string | null;
  created_at: string;
  /** the card's balance right after this operation; null on rows written before the column existed */
  points_after: number | null;
  stamps_after: number | null;
}

export interface Subscription {
  id: string;
  merchant_id: string;
  plan: string;
  plan_id: string;
  status: 'trialing' | 'active' | 'past_due' | 'canceled';
  price_per_month: number;
  currency: string;
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string | null;
  provider: string;
}

export interface PlatformSetting {
  key: string;
  label: string | null;
  value: string | null;
  is_secret: number | boolean;
  updated_at: string;
}

export interface PlatformLink {
  id: string;
  label: string;
  url: string;
  kind: 'hosting' | 'domain' | 'docs' | 'other';
  is_active: boolean;
  created_at: string;
}

export interface MenuSection {
  id: string;
  merchant_id: string;
  name_ar: string;
  name_en: string | null;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MenuOption {
  id: string;
  name_ar: string;
  name_en: string | null;
  price_delta: number;
  is_default: boolean;
}

export interface MenuOptionGroup {
  id: string;
  name_ar: string;
  name_en: string | null;
  kind: 'single' | 'multi';
  is_required: boolean;
  /** library groups: how many the guest may pick (single = max 1; required = min 1 or more) */
  min_pick?: number;
  max_pick?: number | null;
  /** sizes and types: the chosen option's price_delta is the item's whole price, not an add-on */
  sets_price?: boolean;
  options: MenuOption[];
}

export interface MenuItem {
  id: string;
  merchant_id: string;
  section_id: string;
  name_ar: string;
  name_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  price: number;
  image_url: string | null;
  /** Icon key from lib/menu-icons; null means the section's icon. */
  icon: string | null;
  badge: 'new' | 'featured' | null;
  prep_minutes: number | null;
  calories: number | null;
  is_available: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  option_groups?: MenuOptionGroup[];
  /** 'meal': one price for fixed items plus choices (its option groups) */
  kind?: 'item' | 'meal';
  /** a meal's fixed items, on the guest menu */
  components?: { name_ar: string; name_en: string | null; qty: number }[];
  /** what the meal saves against ordering its items one by one, when that is known */
  save_amount?: number | null;
}

export interface MenuSectionWithItems extends MenuSection {
  items: MenuItem[];
}

export interface PublicMenu {
  merchant: {
    id: string;
    name: string;
    logo_url: string | null;
    currency: string;
    country: string;
    timezone: string;
    phone: string | null;
    menu_theme: 'dark' | 'light';
    brand_color: string | null;
  };
  branch: { id: string; name: string; city: string | null; phone: string | null; menu_slug: string; address: string | null; address_en?: string | null };
  rating: { average: number; count: number } | null;
  other_branches: { name: string; city: string | null; menu_slug: string }[];
  /** switched-on offers; the menu checks their dates and hours with the shop's clock */
  offers?: import('./offers').MenuOffer[];
  /** switched-on offers on the whole order (free delivery, discount over an amount, gift) */
  order_offers?: import('./order-offers').OrderOffer[];
  sections: { id: string; name_ar: string; name_en: string | null; icon: string | null; items: MenuItem[] }[];
  loyalty_slug: string | null;
}

export type OrderStatus = 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type OrderMode = 'dine_in' | 'pickup' | 'delivery';

export interface OrderItem {
  id: string;
  order_id: string;
  item_id: string | null;
  name_ar: string;
  name_en: string | null;
  unit_price: number;
  qty: number;
  /** true when this line was added to an order that already existed */
  added_later?: boolean;
  options?: { group_name: string; option_name: string; price_delta: number }[];
  /** per unit before the offer, the discount per unit, and the offer's name (lines with no offer: null, 0, null) */
  original_price?: number | null;
  discount?: number;
  offer_name?: string | null;
  /** a meal's contents as ordered: "Club sandwich ×1 · Fries ×1" */
  components?: string | null;
  /** a gift from an order offer, at no charge */
  is_gift?: boolean;
}

export interface Order {
  id: string;
  merchant_id: string;
  branch_id: string;
  branch_name?: string;
  branch_address?: string | null;
  merchant_timezone?: string;
  order_number: number;
  mode: OrderMode;
  table_label: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  note: string | null;
  delivery_address: string | null;
  delivery_fee: number;
  /** free delivery: the fee waived by the order's offer */
  delivery_waived?: number;
  /** a discount on the whole order, and the offer it came from */
  order_discount?: number;
  order_offer_name?: string | null;
  /** a loyalty reward used on the order: held until served, then used; released if cancelled */
  reward_title?: string | null;
  reward_discount?: number;
  reward_points?: number;
  reward_stamps?: number;
  reward_status?: string | null;
  /** service and VAT on the order; with charges_included they are part of the item prices */
  service_amount: number;
  tax_amount: number;
  service_rate: number;
  tax_rate: number;
  charges_included: boolean;
  /** set when the staff closed the table's bill (dine-in) */
  paid_at: string | null;
  payment_method: 'cash' | 'card' | null;
  loyalty_card_code: string | null;
  status: OrderStatus;
  total: number;
  /** when items were last added to this order after it was sent, if ever */
  items_added_at?: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
  currency?: string;
  merchant_name?: string;
}

export type BookingStatus = 'pending' | 'confirmed' | 'seated' | 'cancelled' | 'no_show';

/**
 * A table booked by a guest from the public menu. `booking_date` is the shop's
 * own day ("YYYY-MM-DD") and `booking_time` its wall clock ("HH:MM"), so a
 * booking reads the same whatever time zone the server runs in.
 */
export interface Booking {
  id: string;
  merchant_id: string;
  branch_id: string;
  branch_name?: string;
  /** Short code the guest sees and reads out, unique inside the shop. */
  reference: string;
  booking_date: string;
  booking_time: string;
  party_size: number;
  /** How long the table is held for, in minutes. */
  duration_min: number;
  customer_name: string;
  customer_phone: string;
  /** Where the confirmation is mailed. Empty on rows written before it was asked for. */
  customer_email: string | null;
  note: string | null;
  status: BookingStatus;
  /** Where the shop sat them, filled in when they arrive. */
  table_label: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  status_at: string | null;
  /** When the confirmation email went out, and why it did not when it failed. */
  email_sent_at: string | null;
  email_error: string | null;
}
