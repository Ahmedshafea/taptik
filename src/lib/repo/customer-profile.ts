import { all, one } from '../db';

/**
 * Customers as the shop meets them: every phone number that ordered from the
 * menu, joined (by its phone key, see db/postgres/0033) with the loyalty member
 * of the same number. One row per person, whichever of the two they are.
 */
export interface CustomerListRow {
  key: string;
  name: string | null;
  phone: string | null;
  customer_id: string | null;
  orders: number;
  spent: number;
  last_order: string | null;
  member_since: string | null;
}

export async function listAllCustomers(merchantId: string, term: string, limit = 300): Promise<CustomerListRow[]> {
  const clean = term.trim();
  const like = `%${clean}%`;
  const digits = clean.replace(/[^\d]/g, '');
  const rows = await all<Record<string, unknown>>(
    `with o as (
       select customer_key as key,
              (array_agg(customer_name order by created_at desc) filter (where coalesce(customer_name, '') <> ''))[1] as name,
              (array_agg(customer_phone order by created_at desc))[1] as phone,
              count(*) filter (where status <> 'cancelled') as orders,
              coalesce(sum(total) filter (where status = 'served'), 0) as spent,
              max(created_at) as last_order
         from orders
        where merchant_id = ? and customer_key is not null
        group by customer_key
     ),
     c as (select id, full_name, phone, phone_key, created_at from customers where merchant_id = ?)
     select coalesce(o.key, c.phone_key) as key,
            coalesce(c.full_name, o.name) as name,
            coalesce(c.phone, o.phone) as phone,
            c.id as customer_id,
            coalesce(o.orders, 0) as orders,
            coalesce(o.spent, 0) as spent,
            o.last_order,
            c.created_at as member_since
       from o full join c on c.phone_key = o.key
      where coalesce(o.key, c.phone_key) is not null
        and (? = '' or coalesce(c.full_name, o.name, '') ilike ? or coalesce(c.phone, o.phone, '') ilike ?
             or (? <> '' and coalesce(o.key, c.phone_key) like ?))
      order by coalesce(o.last_order, c.created_at) desc
      limit ${Number(limit)}`,
    [merchantId, merchantId, clean, like, like, digits, `%${digits}%`]
  );
  return rows.map((row) => ({
    key: String(row.key),
    name: (row.name as string) ?? null,
    phone: (row.phone as string) ?? null,
    customer_id: (row.customer_id as string) ?? null,
    orders: Number(row.orders ?? 0),
    spent: Number(row.spent ?? 0),
    last_order: (row.last_order as string) ?? null,
    member_since: (row.member_since as string) ?? null,
  }));
}

export interface CustomerProfile {
  key: string;
  name: string | null;
  phone: string | null;
  member: { id: string; full_name: string; phone: string; email: string | null; created_at: string; marketing_opt_in: boolean } | null;
  stats: {
    orders: number;
    served: number;
    cancelled: number;
    spent: number;
    average: number;
    first_order: string | null;
    last_order: string | null;
    cashier_visits: number;
  };
  cards: {
    id: string;
    card_code: string;
    card_number: string;
    status: string;
    points: number;
    stamps: number;
    program_name: string;
    program_type: string;
    stamps_required: number | null;
    reward_title: string | null;
  }[];
  orders: {
    id: string;
    order_number: number;
    created_at: string;
    mode: string;
    table_label: string | null;
    branch_name: string | null;
    status: string;
    total: number;
    order_discount: number;
    items: number;
  }[];
  activity: {
    id: string;
    created_at: string;
    type: string;
    points: number;
    stamps: number;
    amount: number;
    note: string | null;
    invoice_number: string | null;
    staff_name: string | null;
    branch_name: string | null;
    points_after: number | null;
    stamps_after: number | null;
    program_type: string;
    reversible: boolean;
  }[];
}

/** Everything the shop knows about one phone number: orders, loyalty cards and their activity. */
export async function getCustomerProfile(merchantId: string, key: string): Promise<CustomerProfile | null> {
  if (!/^\d{3,20}$/.test(key)) return null;
  const member = await one<Record<string, unknown>>(
    'select id, full_name, phone, email, created_at, marketing_opt_in from customers where merchant_id = ? and phone_key = ? limit 1',
    [merchantId, key]
  );
  const stats = await one<Record<string, unknown>>(
    `select count(*) as orders,
            count(*) filter (where status = 'served') as served,
            count(*) filter (where status = 'cancelled') as cancelled,
            coalesce(sum(total) filter (where status = 'served'), 0) as spent,
            min(created_at) as first_order,
            max(created_at) as last_order,
            (array_agg(customer_name order by created_at desc) filter (where coalesce(customer_name, '') <> ''))[1] as name,
            (array_agg(customer_phone order by created_at desc))[1] as phone
       from orders where merchant_id = ? and customer_key = ?`,
    [merchantId, key]
  );
  const orderCount = Number(stats?.orders ?? 0);
  if (!member && orderCount === 0) return null;

  const orders = await all<Record<string, unknown>>(
    `select o.id, o.order_number, o.created_at, o.mode, o.table_label, o.status, o.total,
            coalesce(o.order_discount, 0) as order_discount, b.name as branch_name,
            (select coalesce(sum(qty), 0) from order_items i where i.order_id = o.id and i.merchant_id = o.merchant_id) as items
       from orders o left join branches b on b.id = o.branch_id and b.merchant_id = o.merchant_id
      where o.merchant_id = ? and o.customer_key = ?
      order by o.created_at desc limit 100`,
    [merchantId, key]
  );

  const memberId = member ? String(member.id) : null;
  const cards = memberId
    ? await all<Record<string, unknown>>(
        `select c.id, c.card_code, c.card_number, c.status, c.points, c.stamps,
                p.name as program_name, p.type as program_type, p.stamps_required, p.reward_title
           from cards c join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
          where c.merchant_id = ? and c.customer_id = ? order by c.created_at asc`,
        [merchantId, memberId]
      )
    : [];
  const activity = memberId
    ? await all<Record<string, unknown>>(
        `select t.id, t.created_at, t.type, t.points, t.stamps, t.amount, t.note, t.invoice_number,
                t.points_after, t.stamps_after,
                (t.type = 'earn' and not exists (select 1 from transactions r where r.reverses_id = t.id)) as reversible,
                s.full_name as staff_name, b.name as branch_name, p.type as program_type
           from transactions t
           join cards c on c.id = t.card_id and c.merchant_id = t.merchant_id
           left join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
           left join staff s on s.id = t.staff_id
           left join branches b on b.id = t.branch_id and b.merchant_id = t.merchant_id
          where t.merchant_id = ? and c.customer_id = ?
          order by t.created_at desc limit 100`,
        [merchantId, memberId]
      )
    : [];
  const cashierVisits = activity.filter((row) => row.type === 'earn').length;

  const served = Number(stats?.served ?? 0);
  const spent = Number(stats?.spent ?? 0);
  return {
    key,
    name: member ? String(member.full_name) : ((stats?.name as string) ?? null),
    phone: member ? String(member.phone) : ((stats?.phone as string) ?? null),
    member: member
      ? {
          id: String(member.id),
          full_name: String(member.full_name),
          phone: String(member.phone),
          email: (member.email as string) ?? null,
          created_at: String(member.created_at),
          marketing_opt_in: Number(member.marketing_opt_in ?? 0) === 1,
        }
      : null,
    stats: {
      orders: orderCount,
      served,
      cancelled: Number(stats?.cancelled ?? 0),
      spent,
      average: served ? Math.round((spent / served) * 100) / 100 : 0,
      first_order: (stats?.first_order as string) ?? null,
      last_order: (stats?.last_order as string) ?? null,
      cashier_visits: cashierVisits,
    },
    cards: cards.map((row) => ({
      id: String(row.id),
      card_code: String(row.card_code),
      card_number: String(row.card_number),
      status: String(row.status),
      points: Number(row.points ?? 0),
      stamps: Number(row.stamps ?? 0),
      program_name: String(row.program_name ?? ''),
      program_type: String(row.program_type ?? 'points'),
      stamps_required: row.stamps_required === null || row.stamps_required === undefined ? null : Number(row.stamps_required),
      reward_title: (row.reward_title as string) ?? null,
    })),
    orders: orders.map((row) => ({
      id: String(row.id),
      order_number: Number(row.order_number),
      created_at: String(row.created_at),
      mode: String(row.mode),
      table_label: (row.table_label as string) ?? null,
      branch_name: (row.branch_name as string) ?? null,
      status: String(row.status),
      total: Number(row.total ?? 0),
      order_discount: Number(row.order_discount ?? 0),
      items: Number(row.items ?? 0),
    })),
    activity: activity.map((row) => ({
      id: String(row.id),
      created_at: String(row.created_at),
      type: String(row.type),
      points: Number(row.points ?? 0),
      stamps: Number(row.stamps ?? 0),
      amount: Number(row.amount ?? 0),
      note: (row.note as string) ?? null,
      invoice_number: (row.invoice_number as string) ?? null,
      staff_name: (row.staff_name as string) ?? null,
      branch_name: (row.branch_name as string) ?? null,
      points_after: row.points_after === null || row.points_after === undefined ? null : Number(row.points_after),
      stamps_after: row.stamps_after === null || row.stamps_after === undefined ? null : Number(row.stamps_after),
      program_type: String(row.program_type ?? 'points'),
      reversible: row.reversible === true || row.reversible === 1,
    })),
  };
}
