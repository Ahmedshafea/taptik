import { all, one } from '../db';
import { ts } from './core';

/**
 * Everything the platform's support needs to understand a shop's problem without
 * entering the shop: who works there, what the menu and the last orders look like,
 * and what the guests thought. Read only; the few fixes live in their own functions.
 */
export interface SupportStaffRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  status: string;
  branch_name: string | null;
  invited_at: string | null;
  accepted_at: string | null;
  /** seconds left on a sign-in block after too many wrong passwords, 0 when none */
  locked_for: number;
}

export interface SupportOrderRow {
  id: string;
  order_number: number;
  status: string;
  mode: string;
  total: number;
  table_label: string | null;
  branch_name: string;
  menu_slug: string | null;
  tracking_token: string | null;
  created_at: string;
  updated_at: string;
  /** the order touched the guest's points or a reward, so support can't reopen it */
  has_loyalty: boolean;
}

export interface SupportView {
  staff: SupportStaffRow[];
  menu: { sections: number; sectionsHidden: number; items: number; unavailable: { id: string; name: string; section: string | null }[] };
  orders: SupportOrderRow[];
  stuck: number;
  ratings: { average: number | null; count: number; recent: { order_number: number | null; rating: number; created_at: string }[] };
  loyalty: { programs: number; cards: number; walletPasses: number; walletErrors: number; pushPhones: number };
}

/** An order still open after this long is shown as stuck. */
export const STUCK_HOURS = 3;
/** Support may reopen an order cancelled within this many hours. */
export const REOPEN_HOURS = 48;

export async function getSupportView(merchantId: string): Promise<SupportView> {
  const now = Date.now();
  const [staffRows, menuRow, unavailable, orders, stuckRow, ratingRow, ratings, loyaltyRow] = await Promise.all([
    all<Record<string, unknown>>(
      `select s.id, s.email, s.full_name, s.role, s.status, s.invited_at, s.accepted_at, b.name as branch_name,
              coalesce(r.blocked_until, 0) as blocked_until
         from staff s
         left join branches b on b.id = s.branch_id
         left join rate_limits r on r.key = 'login-account:' || lower(s.email)
        where s.merchant_id = ?
        order by case s.role when 'owner' then 0 when 'manager' then 1 else 2 end, s.created_at`,
      [merchantId]
    ),
    one<{ sections: number; hidden: number; items: number }>(
      `select (select count(*) from menu_sections where merchant_id = $1)::int as sections,
              (select count(*) from menu_sections where merchant_id = $1 and is_active = 0)::int as hidden,
              (select count(*) from menu_items where merchant_id = $1)::int as items`.replace(/\$1/g, '?'),
      [merchantId, merchantId, merchantId]
    ),
    all<{ id: string; name: string; section: string | null }>(
      `select i.id, i.name_ar as name, s.name_ar as section
         from menu_items i left join menu_sections s on s.id = i.section_id
        where i.merchant_id = ? and i.is_available = 0
        order by i.updated_at desc limit 30`,
      [merchantId]
    ),
    all<Record<string, unknown>>(
      `select o.id, o.order_number, o.status, o.mode, o.total, o.table_label, o.tracking_token, o.created_at, o.updated_at,
              b.name as branch_name, b.menu_slug,
              (o.reward_status is not null or exists (select 1 from transactions t where t.order_id = o.id)) as has_loyalty
         from orders o join branches b on b.id = o.branch_id
        where o.merchant_id = ?
        order by o.created_at desc limit 25`,
      [merchantId]
    ),
    one<{ n: number }>(
      `select count(*)::int as n from orders where merchant_id = ? and status in ('new', 'preparing', 'ready') and created_at < ?`,
      [merchantId, new Date(now - STUCK_HOURS * 3_600_000).toISOString()]
    ),
    one<{ average: number | null; n: number }>('select avg(rating)::float as average, count(*)::int as n from order_ratings where merchant_id = ?', [merchantId]),
    all<{ order_number: number | null; rating: number; created_at: string }>(
      `select o.order_number, r.rating, r.created_at
         from order_ratings r left join orders o on o.id = r.order_id
        where r.merchant_id = ? order by r.created_at desc limit 10`,
      [merchantId]
    ),
    one<Record<string, number>>(
      `select (select count(*) from programs where merchant_id = $1)::int as programs,
              (select count(*) from cards where merchant_id = $1)::int as cards,
              (select count(*) from wallet_passes where merchant_id = $1)::int as wallet,
              (select count(*) from wallet_passes where merchant_id = $1 and last_error is not null)::int as wallet_errors,
              (select count(*) from push_subscriptions where merchant_id = $1)::int as push`.replace(/\$1/g, '?'),
      Array(5).fill(merchantId)
    ),
  ]);

  return {
    staff: staffRows.map((row) => ({
      id: String(row.id),
      email: String(row.email),
      full_name: (row.full_name as string | null) ?? null,
      role: String(row.role),
      status: String(row.status),
      branch_name: (row.branch_name as string | null) ?? null,
      invited_at: (row.invited_at as string | null) ?? null,
      accepted_at: (row.accepted_at as string | null) ?? null,
      locked_for: Math.max(0, Math.ceil((Number(row.blocked_until ?? 0) - now) / 1000)),
    })),
    menu: {
      sections: Number(menuRow?.sections ?? 0),
      sectionsHidden: Number(menuRow?.hidden ?? 0),
      items: Number(menuRow?.items ?? 0),
      unavailable,
    },
    orders: orders.map((row) => ({
      id: String(row.id),
      order_number: Number(row.order_number),
      status: String(row.status),
      mode: String(row.mode),
      total: Number(row.total),
      table_label: (row.table_label as string | null) ?? null,
      branch_name: String(row.branch_name),
      menu_slug: (row.menu_slug as string | null) ?? null,
      tracking_token: (row.tracking_token as string | null) ?? null,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      has_loyalty: Boolean(row.has_loyalty),
    })),
    stuck: Number(stuckRow?.n ?? 0),
    ratings: { average: ratingRow?.average ?? null, count: Number(ratingRow?.n ?? 0), recent: ratings },
    loyalty: {
      programs: Number(loyaltyRow?.programs ?? 0),
      cards: Number(loyaltyRow?.cards ?? 0),
      walletPasses: Number(loyaltyRow?.wallet ?? 0),
      walletErrors: Number(loyaltyRow?.wallet_errors ?? 0),
      pushPhones: Number(loyaltyRow?.push ?? 0),
    },
  };
}

/** Whether support may reopen this order: cancelled lately, and nothing loyalty happened on it. */
export function canReopen(order: Pick<SupportOrderRow, 'status' | 'has_loyalty' | 'updated_at'>, now = Date.now()): boolean {
  return order.status === 'cancelled' && !order.has_loyalty && Date.parse(order.updated_at) > now - REOPEN_HOURS * 3_600_000;
}

/**
 * Puts a cancelled order back to "new". The same rules as canReopen, checked again
 * in the statement itself so a stale page can't reopen an order that changed since.
 */
export async function reopenCancelledOrder(merchantId: string, orderId: string): Promise<number | null> {
  const row = await one<{ order_number: number }>(
    `update orders o set status = 'new', updated_at = ?
      where o.id = ? and o.merchant_id = ? and o.status = 'cancelled' and o.reward_status is null and o.updated_at > ?
        and not exists (select 1 from transactions t where t.order_id = o.id)
      returning o.order_number`,
    [ts(), orderId, merchantId, new Date(Date.now() - REOPEN_HOURS * 3_600_000).toISOString()]
  );
  return row ? Number(row.order_number) : null;
}
