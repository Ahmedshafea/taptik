import { all } from './db';

export interface OrderKpis {
  todayOrders: number;
  todayRevenue: number;
  avgTicket: number;
  openOrders: number;
  /** Same weekday one week earlier, for the "vs last week" line. */
  lastWeekOrders: number;
  lastWeekRevenue: number;
  topItems: { name: string; qty: number }[];
  byHour: { hour: number; orders: number }[];
}

interface Row {
  id: string;
  status: string;
  total: number;
  created_at: string;
  branch_id: string;
}

function dayKey(value: Date | string, timeZone: string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function hourIn(value: Date | string, timeZone: string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hour12: false }).format(date));
}

/**
 * The numbers a shop owner opens the dashboard for: how many orders and how
 * much money today, how that compares with the same day last week, and what is
 * still open right now. Everything is bucketed in the merchant's own timezone.
 */
export async function orderKpis(merchantId: string, timeZone: string, branchId?: string | null): Promise<OrderKpis> {
  const since = new Date(Date.now() - 9 * 864e5).toISOString();
  const params: string[] = [merchantId, since];
  let where = 'merchant_id = ? and created_at >= ?';
  if (branchId) {
    where += ' and branch_id = ?';
    params.push(branchId);
  }
  const orders = await all<Row>(`select id, status, total, created_at, branch_id from orders where ${where}`, params);

  const now = new Date();
  const today = dayKey(now, timeZone);
  const weekAgo = dayKey(new Date(now.getTime() - 7 * 864e5), timeZone);

  let todayOrders = 0;
  let todayRevenue = 0;
  let lastWeekOrders = 0;
  let lastWeekRevenue = 0;
  let openOrders = 0;
  const hours = new Array(24).fill(0) as number[];

  for (const order of orders) {
    const key = dayKey(order.created_at, timeZone);
    const cancelled = order.status === 'cancelled';
    if (key === today && !cancelled) {
      todayOrders += 1;
      todayRevenue += Number(order.total) || 0;
      hours[hourIn(order.created_at, timeZone)] += 1;
    }
    if (key === weekAgo && !cancelled) {
      lastWeekOrders += 1;
      lastWeekRevenue += Number(order.total) || 0;
    }
    if (['new', 'preparing', 'ready'].includes(order.status)) openOrders += 1;
  }

  const todayIds = orders.filter((order) => dayKey(order.created_at, timeZone) === today && order.status !== 'cancelled').map((order) => order.id);
  let topItems: { name: string; qty: number }[] = [];
  if (todayIds.length > 0) {
    const placeholders = todayIds.map(() => '?').join(',');
    const rows = await all<{ name_ar: string; qty: number }>(
      `select name_ar, sum(qty) as qty from order_items where order_id in (${placeholders}) group by name_ar order by qty desc limit 5`,
      todayIds
    );
    topItems = rows.map((row) => ({ name: row.name_ar, qty: Number(row.qty) || 0 }));
  }

  return {
    todayOrders,
    todayRevenue,
    avgTicket: todayOrders > 0 ? todayRevenue / todayOrders : 0,
    openOrders,
    lastWeekOrders,
    lastWeekRevenue,
    topItems,
    byHour: hours.map((orders, hour) => ({ hour, orders })),
  };
}
