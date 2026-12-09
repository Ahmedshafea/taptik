import { all, one } from '../db';
import { getBillingConfig } from '../platform-config';

/**
 * What a shop may do right now, computed on the server from the subscription
 * row and the server clock. Nothing here reads a value from a browser.
 *
 *   pending: signed up, waiting for the platform admin to activate a plan.
 *            The owner sets things up; nothing is open to guests.
 *   trial  : trialing and before trial_ends_at (every new shop starts on one)
 *   active : paid and before current_period_end
 *   grace  : past the end, within the grace days (set by the admin, 7 by default):
 *            the plan still works, a notice shows
 *   blocked: past the grace period, or stopped by the admin: orders and loyalty
 *            stop. Guests see nothing, or the menu alone when the admin chose
 *            that for ended plans. Nothing is deleted.
 */
export const RENEW_NOTICE_DAYS = 3;
export const PERIOD_DAYS = 30;
export const DAY_MS = 86_400_000;

// the trial rule lives in its own file so the admin screens can read it too
export { DEFAULT_TRIAL_DAYS, resolveTrial, resolveTrialDays } from './trial';
export type { PlatformTrial, TrialDecision, TrialSource } from './trial';

/**
 * What a plan unlocks. The menu itself is in every plan.
 *   orders  : ordering from the menu (table, pickup, delivery), per-table QR,
 *             waiter call, the orders board and its log
 *   loyalty : loyalty programmes, recording points, customers, join page
 * A trial gives the features of the plan the owner picked.
 */
export const FEATURES = ['orders', 'loyalty', 'csv_export', 'wallet_messages', 'daily_digest'] as const;
export type Feature = (typeof FEATURES)[number];
export type AccessState = 'pending' | 'trial' | 'active' | 'grace' | 'blocked';

/**
 * Why a screen is closed, as one code that every screen maps to words through
 * lock-copy.ts. A shop that is waiting for activation must never be told its
 * plan is missing the feature, and vice versa.
 */
export type LockCode = 'subscription_pending' | 'subscription_blocked' | 'plan_feature';

/** What a plan caps; null = no limit. Existing data is never removed, only new additions stop. */
export interface PlanLimits {
  branches: number | null;
  items: number | null;
  staff: number | null;
  tables: number | null;
  customers: number | null;
}
export type LimitKind = keyof PlanLimits;
const NO_LIMITS: PlanLimits = { branches: null, items: null, staff: null, tables: null, customers: null };

export interface Entitlement {
  state: AccessState;
  planId: string | null;
  planName: string | null;
  features: Feature[];
  branchLimit: number | null; // null = unlimited
  limits: PlanLimits;
  /** guests can open the shop's menu */
  menuOpen: boolean;
  endsAt: string | null;
  graceEndsAt: string | null;
  msLeft: number; // until endsAt (negative once past)
  graceMsLeft: number; // until graceEndsAt (negative once blocked)
}

interface Row {
  status: string;
  plan_id: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  plan_name: string;
  branch_limit: number | null;
  item_limit: number | null;
  staff_limit: number | null;
  table_limit: number | null;
  customer_limit: number | null;
  features: string;
  extra_features: string | null;
  limit_overrides: string | null;
}

/** The admin's per-shop limits ({"items": 500, ...}); keys left out follow the plan. */
export function parseLimitOverrides(raw: string | null | undefined): Partial<PlanLimits> {
  try {
    const parsed = JSON.parse(raw || '{}') as Record<string, unknown>;
    const out: Partial<PlanLimits> = {};
    for (const key of ['branches', 'items', 'staff', 'tables', 'customers'] as const) {
      const value = Number(parsed[key]);
      if (parsed[key] !== undefined && parsed[key] !== null && Number.isInteger(value) && value >= 1) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function limitOf(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

export function parseFeatures(raw: string): Feature[] {
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? (list.filter((f) => (FEATURES as readonly string[]).includes(String(f))) as Feature[]) : [];
  } catch {
    return [];
  }
}

export async function getEntitlement(merchantId: string, now = new Date()): Promise<Entitlement> {
  const [row, config] = await Promise.all([
    one<Row>(
      `select s.status, s.plan_id, s.trial_ends_at, s.current_period_end,
              p.name as plan_name, p.branch_limit, p.item_limit, p.staff_limit, p.table_limit, p.customer_limit, p.features,
              m.extra_features, m.limit_overrides
       from subscriptions s join plans p on p.id = s.plan_id join merchants m on m.id = s.merchant_id
       where s.merchant_id = ?`,
      [merchantId]
    ),
    getBillingConfig(),
  ]);
  if (!row) {
    return {
      state: 'blocked', planId: null, planName: null, features: [], branchLimit: 0,
      limits: { ...NO_LIMITS, branches: 0 }, menuOpen: false,
      endsAt: null, graceEndsAt: null, msLeft: -1, graceMsLeft: -1,
    };
  }
  // the plan's limits, then the admin's exceptions for this one shop
  const planLimits: PlanLimits = {
    branches: limitOf(row.branch_limit),
    items: limitOf(row.item_limit),
    staff: limitOf(row.staff_limit),
    tables: limitOf(row.table_limit),
    customers: limitOf(row.customer_limit),
    ...parseLimitOverrides(row.limit_overrides),
  };
  if (row.status === 'pending' || row.status === 'canceled') {
    // one branch to set up while waiting
    const limits = { ...planLimits, branches: 1 };
    return {
      state: row.status === 'pending' ? 'pending' : 'blocked',
      planId: row.plan_id,
      planName: row.plan_name,
      features: [],
      branchLimit: 1,
      limits,
      // a shop the admin stopped is closed, whatever the setting for ended plans
      menuOpen: false,
      endsAt: null,
      graceEndsAt: null,
      msLeft: -1,
      graceMsLeft: -1,
    };
  }
  const endsAt = row.status === 'trialing' ? row.trial_ends_at ?? row.current_period_end : row.current_period_end;
  const endMs = endsAt ? new Date(endsAt).getTime() : 0;
  const graceMs = endMs + config.graceDays * DAY_MS;
  const t = now.getTime();

  let state: AccessState;
  if (t <= endMs) state = row.status === 'trialing' ? 'trial' : 'active';
  else if (t <= graceMs) state = 'grace';
  else state = 'blocked';

  // a trial runs on the plan the owner picked, unless the admin opened every feature for trials
  // features the admin opened for this shop come on top of the plan's
  const features: Feature[] =
    state === 'blocked'
      ? []
      : state === 'trial' && config.trialScope === 'all'
        ? [...FEATURES]
        : [...new Set([...parseFeatures(row.features), ...parseFeatures(row.extra_features ?? '[]')])];
  const limits = state === 'trial' && config.trialLimits === 'none' ? { ...NO_LIMITS } : planLimits;

  return {
    state,
    planId: row.plan_id,
    planName: row.plan_name,
    // a blocked shop keeps its data but loses the extras
    features,
    branchLimit: limits.branches,
    limits,
    menuOpen: state !== 'blocked' || config.afterGrace === 'menu',
    endsAt,
    graceEndsAt: endsAt ? new Date(graceMs).toISOString() : null,
    msLeft: endMs - t,
    graceMsLeft: graceMs - t,
  };
}

/** Error code (an `errors.*` i18n key) when the cashier must stop, otherwise null. */
export async function cashierBlockReason(merchantId: string, now = new Date()): Promise<LockCode | null> {
  const ent = await getEntitlement(merchantId, now);
  if (ent.state === 'blocked') return 'subscription_blocked';
  if (ent.state === 'pending') return 'subscription_pending';
  // recording points is part of loyalty
  return ent.features.includes('loyalty') ? null : 'plan_feature';
}

/** True while guests may open the shop's menu: a live plan, its grace days, or the menu-only mode after them. */
export function menuIsOpen(ent: Entitlement): boolean {
  return ent.menuOpen;
}

export async function featureBlockReason(merchantId: string, feature: Feature, now = new Date()): Promise<LockCode | null> {
  const ent = await getEntitlement(merchantId, now);
  if (ent.state === 'blocked') return 'subscription_blocked';
  if (ent.state === 'pending') return 'subscription_pending';
  return ent.features.includes(feature) ? null : 'plan_feature';
}

export async function hasFeature(merchantId: string, feature: Feature): Promise<boolean> {
  return (await featureBlockReason(merchantId, feature)) === null;
}

/** Adding or re-activating a branch: counts active branches against the plan. Existing ones are never touched. */
export async function branchBlockReason(merchantId: string, now = new Date()): Promise<string | null> {
  const ent = await getEntitlement(merchantId, now);
  if (ent.state === 'blocked') return 'subscription_blocked';
  if (ent.branchLimit === null) return null;
  const row = await one<{ total: number }>(
    'select count(*) as total from branches where merchant_id = ? and is_active = 1',
    [merchantId]
  );
  return Number(row?.total ?? 0) >= ent.branchLimit ? 'plan_branch_limit' : null;
}

const LIMIT_COUNT: Record<Exclude<LimitKind, 'branches'>, string> = {
  items: 'select count(*) as total from menu_items where merchant_id = ?',
  // the owner is never counted; invited and active team accounts are
  staff: "select count(*) as total from staff where merchant_id = ? and role <> 'owner' and status in ('invited', 'active')",
  tables: 'select count(*) as total from branch_tables where merchant_id = ? and is_active = 1',
  customers: 'select count(*) as total from customers where merchant_id = ?',
};

/** The plan's cap for one kind of thing, or null when there is none. */
export async function planLimit(merchantId: string, kind: LimitKind): Promise<number | null> {
  return (await getEntitlement(merchantId)).limits[kind];
}

/**
 * True when adding `adding` more would go over the plan's cap. Only new
 * additions stop: what the shop already has stays.
 */
export async function overLimit(merchantId: string, kind: Exclude<LimitKind, 'branches'>, adding = 1): Promise<boolean> {
  const limit = await planLimit(merchantId, kind);
  if (limit === null) return false;
  const row = await one<{ total: number }>(LIMIT_COUNT[kind], [merchantId]);
  return Number(row?.total ?? 0) + adding > limit;
}

export interface PlanRow {
  id: string;
  name: string;
  name_en: string | null;
  tagline: string | null;
  tagline_en: string | null;
  price: number;
  currency: string;
  branch_limit: number | null;
  item_limit: number | null;
  staff_limit: number | null;
  table_limit: number | null;
  customer_limit: number | null;
  /** null = follow the platform trial, 0 = no trial on this plan, n = n days */
  trial_days: number | null;
  is_featured: boolean;
  features: Feature[];
  sort_order: number;
}

export async function listPlans(): Promise<PlanRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select id, name, name_en, tagline, tagline_en, price, currency, branch_limit, item_limit, staff_limit, table_limit,
            customer_limit, trial_days, is_featured, features, sort_order
       from plans where is_active = 1 order by sort_order asc, id asc`
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    name_en: (r.name_en as string | null) || null,
    tagline: (r.tagline as string | null) || null,
    tagline_en: (r.tagline_en as string | null) || null,
    price: Number(r.price),
    currency: String(r.currency),
    branch_limit: limitOf(r.branch_limit),
    item_limit: limitOf(r.item_limit),
    staff_limit: limitOf(r.staff_limit),
    table_limit: limitOf(r.table_limit),
    customer_limit: limitOf(r.customer_limit),
    trial_days: r.trial_days === null || r.trial_days === undefined ? null : Number(r.trial_days),
    is_featured: Number(r.is_featured ?? 0) === 1,
    features: parseFeatures(String(r.features ?? '[]')),
    sort_order: Number(r.sort_order ?? 0),
  }));
}

/** The plan's name and one-line description in the reader's language (Arabic is always set). */
export function planLabel(plan: Pick<PlanRow, 'name' | 'name_en'>, locale: string): string {
  return locale === 'en' && plan.name_en ? plan.name_en : plan.name;
}
export function planTagline(plan: Pick<PlanRow, 'tagline' | 'tagline_en'>, locale: string): string {
  return (locale === 'en' ? plan.tagline_en || plan.tagline : plan.tagline) ?? '';
}
