import { all, one, write } from '../db';
import { bool } from './core';

/* ------------------------------------------------------------ plan prices */

/** Plan price in the shop's own currency, or null when that currency has no price yet. */
export async function planPriceMap(currency: string): Promise<Map<string, number | null>> {
  const plans = await all<Record<string, unknown>>('select id from plans where is_active = 1');
  const prices = await all<Record<string, unknown>>(
    'select plan_id, price from plan_prices where currency = ?',
    [currency.toUpperCase()]
  );
  const byId = new Map(prices.map((row) => [String(row.plan_id), Number(row.price)]));
  return new Map(plans.map((plan) => [String(plan.id), byId.get(String(plan.id)) ?? null]));
}

export interface PlanIntro {
  /** the price of one month during the intro */
  price: number;
  /** how many months the intro price covers */
  months: number;
}

/** The intro price a plan sells its first months at, or null when it has none. */
export async function planIntroFor(planId: string, currency: string): Promise<PlanIntro | null> {
  const row = await one<{ intro_price: number | null; intro_months: number | null }>(
    'select intro_price, intro_months from plan_prices where plan_id = ? and currency = ?',
    [planId, currency.toUpperCase()]
  );
  const months = Number(row?.intro_months ?? 0);
  if (!row || row.intro_price === null || !(months > 0)) return null;
  return { price: Number(row.intro_price), months };
}

/* ------------------------------------------------------- platform plans */

export type PlanAdminInput = {
  id: string;
  name: string;
  name_en: string | null;
  tagline: string | null;
  tagline_en: string | null;
  branch_limit: number | null;
  item_limit: number | null;
  staff_limit: number | null;
  table_limit: number | null;
  customer_limit: number | null;
  /** null = follow the platform trial, 0 = no trial, n = n days */
  trial_days: number | null;
  /** the first-months price per currency; null = no intro for that currency */
  intro_prices: Record<string, number | null>;
  /** how many months the intro price covers; 0 = no intro */
  intro_months: number;
  is_featured: boolean;
  features: string[];
  sort_order: number;
  is_active: boolean;
  prices: Record<string, number | null>;
};

export type PlanAdminRow = PlanAdminInput & { subscribers: number };

export function nullableInt(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

/** Every plan, active or not, with its price in each currency the platform sells in. */
export async function listPlansAdmin(currencies: string[]): Promise<PlanAdminRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select p.*, (select count(*) from subscriptions s where s.plan_id = p.id) as subscribers
       from plans p order by p.sort_order asc, p.id asc`
  );
  const priceRows = await all<Record<string, unknown>>(
    'select plan_id, currency, price, intro_price, intro_months from plan_prices'
  );

  const byPlan = new Map<string, Record<string, number | null>>();
  const introByPlan = new Map<string, Record<string, number | null>>();
  const monthsByPlan = new Map<string, number>();
  for (const row of priceRows) {
    const planId = String(row.plan_id);
    const code = String(row.currency).toUpperCase();
    const bucket = byPlan.get(planId) ?? {};
    bucket[code] = Number(row.price);
    byPlan.set(planId, bucket);
    const introBucket = introByPlan.get(planId) ?? {};
    introBucket[code] = row.intro_price === null || row.intro_price === undefined ? null : Number(row.intro_price);
    introByPlan.set(planId, introBucket);
    const months = Number(row.intro_months ?? 0);
    if (months > 0) monthsByPlan.set(planId, months);
  }

  return rows.map((row) => {
    const stored = byPlan.get(String(row.id)) ?? {};
    const storedIntro = introByPlan.get(String(row.id)) ?? {};
    const prices: Record<string, number | null> = {};
    const introPrices: Record<string, number | null> = {};
    for (const currency of currencies) {
      prices[currency.toUpperCase()] = stored[currency.toUpperCase()] ?? null;
      introPrices[currency.toUpperCase()] = storedIntro[currency.toUpperCase()] ?? null;
    }
    let features: string[] = [];
    try {
      const parsed = JSON.parse(String(row.features ?? '[]'));
      features = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      features = [];
    }
    return {
      id: String(row.id),
      name: String(row.name),
      name_en: (row.name_en as string | null) || null,
      tagline: (row.tagline as string | null) || null,
      tagline_en: (row.tagline_en as string | null) || null,
      branch_limit: nullableInt(row.branch_limit),
      item_limit: nullableInt(row.item_limit),
      staff_limit: nullableInt(row.staff_limit),
      table_limit: nullableInt(row.table_limit),
      customer_limit: nullableInt(row.customer_limit),
      trial_days: row.trial_days === null || row.trial_days === undefined ? null : Number(row.trial_days),
      is_featured: bool(row.is_featured),
      features,
      sort_order: Number(row.sort_order ?? 0),
      is_active: bool(row.is_active),
      prices,
      intro_prices: introPrices,
      intro_months: monthsByPlan.get(String(row.id)) ?? 0,
      subscribers: Number(row.subscribers ?? 0),
    };
  });
}

/** Writes every plan and its per-currency prices in one transaction. */
export async function savePlansAdmin(plans: PlanAdminInput[], currencies: string[]): Promise<void> {
  const codes = currencies.map((code) => code.toUpperCase());
  const statements: { sql: string; params: (string | number | null)[] }[] = [];

  for (const plan of plans) {
    const priced = codes.map((code) => ({ code, value: plan.prices[code] ?? null }));
    const first = priced.find((entry) => entry.value !== null) ?? null;

    statements.push({
      sql: `insert into plans (id, name, name_en, tagline, tagline_en, price, currency, branch_limit, item_limit, staff_limit,
                               table_limit, customer_limit, trial_days, is_featured, features, sort_order, is_active)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            on conflict(id) do update set
              name = excluded.name,
              name_en = excluded.name_en,
              tagline = excluded.tagline,
              tagline_en = excluded.tagline_en,
              price = excluded.price,
              currency = excluded.currency,
              branch_limit = excluded.branch_limit,
              item_limit = excluded.item_limit,
              staff_limit = excluded.staff_limit,
              table_limit = excluded.table_limit,
              customer_limit = excluded.customer_limit,
              trial_days = excluded.trial_days,
              is_featured = excluded.is_featured,
              features = excluded.features,
              sort_order = excluded.sort_order,
              is_active = excluded.is_active`,
      params: [
        plan.id,
        plan.name,
        plan.name_en,
        plan.tagline,
        plan.tagline_en,
        first?.value ?? 0,
        (first?.code ?? codes[0] ?? 'EGP').toUpperCase(),
        plan.branch_limit,
        plan.item_limit,
        plan.staff_limit,
        plan.table_limit,
        plan.customer_limit,
        plan.trial_days,
        plan.is_featured ? 1 : 0,
        JSON.stringify(plan.features),
        plan.sort_order,
        plan.is_active ? 1 : 0,
      ],
    });

    for (const entry of priced) {
      if (entry.value === null) {
        statements.push({
          sql: 'delete from plan_prices where plan_id = ? and currency = ?',
          params: [plan.id, entry.code],
        });
      } else {
        statements.push({
          sql: `insert into plan_prices (plan_id, currency, price, intro_price, intro_months) values (?, ?, ?, ?, ?)
                on conflict (plan_id, currency) do update set price = excluded.price,
                  intro_price = excluded.intro_price, intro_months = excluded.intro_months`,
          params: [
            plan.id,
            entry.code,
            entry.value,
            plan.intro_prices?.[entry.code] ?? null,
            plan.intro_months > 0 ? plan.intro_months : 0,
          ],
        });
      }
    }
  }

  await write(statements);
}

/**
 * Unfinished orders allowed at once: per phone number, and per table (a table
 * of friends may order from several phones, so it gets a little more room).
 */
export const MAX_OPEN_ORDERS_PER_PHONE = 3;

export const MAX_OPEN_ORDERS_PER_TABLE = 5;

/** Whether one more order would go over either limit. */
export async function tooManyOpenOrders(
  merchantId: string,
  branchId: string,
  who: { table: string | null; phone: string | null }
): Promise<boolean> {
  const row = await one<{ by_table: number; by_phone: number }>(
    `select count(*) filter (where ? <> '' and table_label = ?) as by_table,
            count(*) filter (where ? <> '' and regexp_replace(coalesce(customer_phone, ''), '[\\s()-]', '', 'g') = ?) as by_phone
       from orders
      where merchant_id = ? and branch_id = ? and status in ('new', 'preparing', 'ready')`,
    [who.table ?? '', who.table ?? '', who.phone ?? '', who.phone ?? '', merchantId, branchId]
  );
  return Number(row?.by_table ?? 0) >= MAX_OPEN_ORDERS_PER_TABLE || Number(row?.by_phone ?? 0) >= MAX_OPEN_ORDERS_PER_PHONE;
}
