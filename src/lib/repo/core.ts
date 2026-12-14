import { givesFromRow } from '../reward-gives';
import { all, nowIso } from '../db';
import type { Branch, Card, Customer, Merchant, Program, ProgramReward, Role, Staff } from '../types';

/**
 * Data access layer.
 *
 * Tenant isolation starts HERE, in application code: every query that touches
 * merchant data filters on merchant_id, and the value always comes from the
 * signed-in staff row (never from a form field). Postgres row-level security is
 * a second wall behind it for signed-in shop requests (db.ts enterShopScope,
 * migration 0020); guest pages and scheduled jobs rely on these filters alone.
 */
export class RepoError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'RepoError';
  }
}

export const ts = () => nowIso();

export const bool = (value: unknown) => Number(value ?? 0) === 1;

/* ----------------------------------------------------------------- mappers */

export function mapMerchant(row: Record<string, unknown>): Merchant {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: (row.slug as string) ?? null,
    country: String(row.country),
    currency: String(row.currency),
    phone: (row.phone as string) ?? null,
    email: (row.email as string) ?? null,
    logo_url: (row.logo_url as string) ?? null,
    timezone: String(row.timezone ?? 'Asia/Riyadh'),
    default_locale: String(row.default_locale ?? 'ar'),
    menu_theme: row.menu_theme === 'light' ? 'light' : 'dark',
    brand_color: (row.brand_color as string) ?? null,
    onboarding_completed: bool(row.onboarding_completed),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function mapStaff(row: Record<string, unknown>): Staff {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    user_id: (row.user_id as string) ?? null,
    email: String(row.email),
    full_name: (row.full_name as string) ?? null,
    phone: (row.phone as string) ?? null,
    role: row.role as Role,
    branch_id: (row.branch_id as string) ?? null,
    status: row.status as Staff['status'],
    is_platform_admin: bool(row.is_platform_admin),
    admin_role: row.admin_role === 'support' ? 'support' : 'full',
    invite_token: String(row.invite_token),
    invited_at: String(row.invited_at),
    accepted_at: (row.accepted_at as string) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function mapBranch(row: Record<string, unknown>): Branch {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    name: String(row.name),
    code: (row.code as string) ?? null,
    menu_slug: (row.menu_slug as string) ?? null,
    address: (row.address as string) ?? null,
    address_en: (row.address_en as string) ?? null,
    city: (row.city as string) ?? null,
    country: (row.country as string) ?? null,
    phone: (row.phone as string) ?? null,
    is_active: bool(row.is_active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function mapProgram(row: Record<string, unknown>): Program {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    name: String(row.name),
    slug: (row.slug as string) ?? null,
    description: (row.description as string) ?? null,
    type: row.type as Program['type'],
    points_per_currency: Number(row.points_per_currency ?? 1),
    currency_per_point:
      row.currency_per_point === null || row.currency_per_point === undefined
        ? Number(row.points_per_currency ?? 1) > 0
          ? 1 / Number(row.points_per_currency ?? 1)
          : 1
        : Number(row.currency_per_point),
    stamps_required: row.stamps_required === null || row.stamps_required === undefined ? null : Number(row.stamps_required),
    reward_title: (row.reward_title as string) ?? null,
    reward_description: (row.reward_description as string) ?? null,
    reward_cost_points: Number(row.reward_cost_points ?? 0),
    reward_gives: givesFromRow(row),
    logo_url: (row.logo_url as string) ?? null,
    background_color: String(row.background_color ?? '#0f172a'),
    text_color: String(row.text_color ?? '#ffffff'),
    terms: (row.terms as string) ?? null,
    min_minutes_between_stamps: Number(row.min_minutes_between_stamps ?? 30),
    max_invoice_amount:
      row.max_invoice_amount === null || row.max_invoice_amount === undefined ? null : Number(row.max_invoice_amount),
    invoice_required: bool(row.invoice_required),
    welcome_points: Number(row.welcome_points ?? 0),
    join_enabled: bool(row.join_enabled),
    points_expire_months: row.points_expire_months === null || row.points_expire_months === undefined ? null : Number(row.points_expire_months),
    earn_from_orders: row.earn_from_orders === undefined || row.earn_from_orders === null ? true : bool(row.earn_from_orders),
    is_active: bool(row.is_active),
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

export function mapReward(row: Record<string, unknown>): ProgramReward {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    program_id: String(row.program_id),
    title: String(row.title),
    cost_points: Number(row.cost_points ?? 0),
    description: (row.description as string) ?? null,
    sort_order: Number(row.sort_order ?? 0),
    is_active: bool(row.is_active),
    gives: givesFromRow(row),
  };
}

export function mapCustomer(row: Record<string, unknown>): Customer {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    full_name: String(row.full_name),
    phone: String(row.phone),
    email: (row.email as string) ?? null,
    birthday: (row.birthday as string) ?? null,
    notes: (row.notes as string) ?? null,
    total_visits: Number(row.total_visits ?? 0),
    total_spent: Number(row.total_spent ?? 0),
    marketing_opt_in: bool(row.marketing_opt_in),
    auth_provider: String(row.auth_provider ?? 'local'),
    external_id: (row.external_id as string) ?? null,
    created_at: String(row.created_at),
  };
}

export function mapCard(row: Record<string, unknown>): Card {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    customer_id: String(row.customer_id),
    program_id: String(row.program_id),
    card_number: String(row.card_number),
    card_code: (row.card_code as string) ?? null,
    welcome_granted: bool(row.welcome_granted),
    points: Number(row.points ?? 0),
    stamps: Number(row.stamps ?? 0),
    balance: Number(row.balance ?? 0),
    status: row.status as Card['status'],
    issued_at: String(row.issued_at),
    expires_at: (row.expires_at as string) ?? null,
    last_visit_at: (row.last_visit_at as string) ?? null,
  };
}

/**
 * The ids, of those given, that are this shop's own sections or items: what a
 * form may link an offer or an add-on group to. Unknown ids and another shop's
 * are dropped, in the order they were given.
 */
export async function ownMenuIds(merchantId: string, table: 'menu_sections' | 'menu_items', ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await all<{ id: string }>(
    `select id from ${table} where merchant_id = ? and id in (${ids.map(() => '?').join(',')})`,
    [merchantId, ...ids]
  );
  const own = new Set(rows.map((row) => row.id));
  return ids.filter((id, index) => own.has(id) && ids.indexOf(id) === index);
}
