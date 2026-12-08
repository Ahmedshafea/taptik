import { all, one } from '../db';

/**
 * What a shop may do right now, computed on the server from the subscription
 * row and the server clock. Nothing here reads a value from a browser.
 *
 *   pending: signed up, waiting for the platform admin to activate a plan.
 *            The owner sets things up; nothing is open to guests.
 *   trial  : trialing and before trial_ends_at (no new trials are given)
 *   active : paid and before current_period_end
 *   grace  : past the end, within GRACE_DAYS: the plan still works, a notice shows
 *   blocked: past the grace period, or stopped by the admin: guests see nothing,
 *            orders and loyalty stop. Nothing is deleted.
 */
export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 7;
export const RENEW_NOTICE_DAYS = 3;
export const PERIOD_DAYS = 30;
export const DAY_MS = 86_400_000;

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

export interface Entitlement {
  state: AccessState;
  planId: string | null;
  planName: string | null;
  features: Feature[];
  branchLimit: number | null; // null = unlimited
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
  features: string;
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
  const row = await one<Row>(
    `select s.status, s.plan_id, s.trial_ends_at, s.current_period_end,
            p.name as plan_name, p.branch_limit, p.features
     from subscriptions s join plans p on p.id = s.plan_id
     where s.merchant_id = ?`,
    [merchantId]
  );
  if (!row) {
    return { state: 'blocked', planId: null, planName: null, features: [], branchLimit: 0, endsAt: null, graceEndsAt: null, msLeft: -1, graceMsLeft: -1 };
  }
  if (row.status === 'pending' || row.status === 'canceled') {
    return {
      state: row.status === 'pending' ? 'pending' : 'blocked',
      planId: row.plan_id,
      planName: row.plan_name,
      features: [],
      // one branch to set up while waiting
      branchLimit: 1,
      endsAt: null,
      graceEndsAt: null,
      msLeft: -1,
      graceMsLeft: -1,
    };
  }
  const endsAt = row.status === 'trialing' ? row.trial_ends_at ?? row.current_period_end : row.current_period_end;
  const endMs = endsAt ? new Date(endsAt).getTime() : 0;
  const graceMs = endMs + GRACE_DAYS * DAY_MS;
  const t = now.getTime();

  let state: AccessState;
  if (t <= endMs) state = row.status === 'trialing' ? 'trial' : 'active';
  else if (t <= graceMs) state = 'grace';
  else state = 'blocked';

  return {
    state,
    planId: row.plan_id,
    planName: row.plan_name,
    // a trial runs on the plan the owner picked; a blocked shop keeps its data but loses the extras
    features: state === 'blocked' ? [] : parseFeatures(row.features),
    branchLimit: row.branch_limit === null || row.branch_limit === undefined ? null : Number(row.branch_limit),
    endsAt,
    graceEndsAt: endsAt ? new Date(graceMs).toISOString() : null,
    msLeft: endMs - t,
    graceMsLeft: graceMs - t,
  };
}

/** Error code (an `errors.*` i18n key) when the cashier must stop, otherwise null. */
export async function cashierBlockReason(merchantId: string, now = new Date()): Promise<string | null> {
  const ent = await getEntitlement(merchantId, now);
  if (ent.state === 'blocked') return 'subscription_blocked';
  if (ent.state === 'pending') return 'subscription_pending';
  // recording points is part of loyalty
  return ent.features.includes('loyalty') ? null : 'plan_feature';
}

/** True while guests may open the shop's menu: a live plan or its grace days. */
export function menuIsOpen(ent: Entitlement): boolean {
  return ent.state === 'trial' || ent.state === 'active' || ent.state === 'grace';
}

export async function featureBlockReason(merchantId: string, feature: Feature, now = new Date()): Promise<string | null> {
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

export interface PlanRow {
  id: string;
  name: string;
  price: number;
  currency: string;
  branch_limit: number | null;
  features: Feature[];
  sort_order: number;
}

export async function listPlans(): Promise<PlanRow[]> {
  const rows = await all<Omit<PlanRow, 'features'> & { features: string }>(
    'select id, name, price, currency, branch_limit, features, sort_order from plans where is_active = 1 order by sort_order asc'
  );
  return rows.map((r) => ({ ...r, features: parseFeatures(r.features) }));
}
