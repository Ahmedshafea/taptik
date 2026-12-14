import { all } from './db';
import { getEntitlement, type LimitKind } from './billing/entitlements';

/**
 * The platform's «shops at a glance»: for every shop, what it uses against its plan's
 * limits (so a limit that failed to stop something shows up) and how much it works
 * (orders and sales over the last 30 days against the 30 before).
 */

export const USAGE_KINDS: LimitKind[] = ['branches', 'items', 'tables', 'staff', 'customers'];

export interface ShopUsage {
  id: string;
  name: string;
  slug: string | null;
  currency: string;
  created_at: string;
  plan_id: string | null;
  status: string | null;
  trial_ends_at: string | null;
  period_end: string | null;
  owner_email: string | null;
  used: Record<LimitKind, number>;
  limits: Record<LimitKind, number | null>;
  cards: number;
  orders30: number;
  ordersPrev30: number;
  sales30: number;
  salesPrev30: number;
  lastOrderAt: string | null;
}

/** 'over' past the limit, 'near' from 80%, 'ok' below, 'none' with no limit */
export function usageLevel(used: number, limit: number | null): 'over' | 'near' | 'ok' | 'none' {
  if (limit === null) return 'none';
  if (used > limit) return 'over';
  if (limit === 0 ? used > 0 : used / limit >= 0.8) return 'near';
  return 'ok';
}

export async function listShopUsage(now = new Date()): Promise<ShopUsage[]> {
  const day = 86_400_000;
  const since30 = new Date(now.getTime() - 30 * day).toISOString();
  const since60 = new Date(now.getTime() - 60 * day).toISOString();
  const rows = await all<Record<string, unknown>>(
    `select m.id, m.name, m.slug, m.currency, m.created_at,
            sub.plan_id, sub.status, sub.trial_ends_at, sub.current_period_end,
            (select s.email from staff s where s.merchant_id = m.id and s.role = 'owner' order by s.created_at asc limit 1) as owner_email,
            (select count(*) from branches b where b.merchant_id = m.id and b.is_active = 1) as branches,
            (select count(*) from menu_items i where i.merchant_id = m.id) as items,
            (select count(*) from branch_tables t where t.merchant_id = m.id and t.is_active = 1) as tables,
            (select count(*) from staff s where s.merchant_id = m.id and s.role <> 'owner' and s.status in ('invited', 'active')) as staff,
            (select count(*) from customers c where c.merchant_id = m.id) as customers,
            (select count(*) from cards k where k.merchant_id = m.id) as cards,
            (select count(*) from orders o where o.merchant_id = m.id and o.status <> 'cancelled' and o.created_at >= ?) as orders30,
            (select count(*) from orders o where o.merchant_id = m.id and o.status <> 'cancelled' and o.created_at >= ? and o.created_at < ?) as orders_prev,
            (select coalesce(sum(o.total), 0) from orders o where o.merchant_id = m.id and o.status <> 'cancelled' and o.created_at >= ?) as sales30,
            (select coalesce(sum(o.total), 0) from orders o where o.merchant_id = m.id and o.status <> 'cancelled' and o.created_at >= ? and o.created_at < ?) as sales_prev,
            (select max(o.created_at) from orders o where o.merchant_id = m.id) as last_order_at
       from merchants m
       left join subscriptions sub on sub.merchant_id = m.id
      where m.slug is distinct from 'platform-console' and m.archived_at is null
      order by m.created_at desc`,
    [since30, since60, since30, since30, since60, since30]
  );
  const out: ShopUsage[] = [];
  for (const row of rows) {
    const id = String(row.id);
    const entitlement = await getEntitlement(id, now).catch(() => null);
    const limits = entitlement?.limits ?? { branches: null, items: null, staff: null, tables: null, customers: null };
    out.push({
      id,
      name: String(row.name),
      slug: (row.slug as string) ?? null,
      currency: String(row.currency ?? 'EGP'),
      created_at: String(row.created_at),
      plan_id: (row.plan_id as string) ?? null,
      status: (row.status as string) ?? null,
      trial_ends_at: (row.trial_ends_at as string) ?? null,
      period_end: (row.current_period_end as string) ?? null,
      owner_email: (row.owner_email as string) ?? null,
      used: {
        branches: Number(row.branches ?? 0),
        items: Number(row.items ?? 0),
        tables: Number(row.tables ?? 0),
        staff: Number(row.staff ?? 0),
        customers: Number(row.customers ?? 0),
      },
      // the branch limit reads as the plan's (a trial or a paused shop shows its real cap)
      limits: { ...limits, branches: entitlement?.branchLimit ?? limits.branches },
      cards: Number(row.cards ?? 0),
      orders30: Number(row.orders30 ?? 0),
      ordersPrev30: Number(row.orders_prev ?? 0),
      sales30: Number(row.sales30 ?? 0),
      salesPrev30: Number(row.sales_prev ?? 0),
      lastOrderAt: (row.last_order_at as string) ?? null,
    });
  }
  return out;
}
