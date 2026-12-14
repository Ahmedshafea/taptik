import { all, one, type SqlValue } from './db';

/**
 * The shop's reports: what sold, when, how, where and to whom, over a chosen period,
 * all in the shop's own time zone. Cancelled orders never count.
 */

export const REPORT_PERIODS = ['7', '30', '90', 'month', 'lastMonth'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export function parseReportPeriod(raw: string | undefined): ReportPeriod {
  return (REPORT_PERIODS as readonly string[]).includes(raw ?? '') ? (raw as ReportPeriod) : '30';
}

const DAY = 86_400_000;
const localDay = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const addDays = (day: string, n: number) => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / DAY) + 1;

/** The period's first and last local day, and the period of the same length just before it. */
export function reportRange(period: ReportPeriod, timeZone: string, now = new Date()) {
  const today = localDay(now, timeZone);
  let from: string;
  let to = today;
  if (period === 'month') from = `${today.slice(0, 8)}01`;
  else if (period === 'lastMonth') {
    const firstThis = `${today.slice(0, 8)}01`;
    to = addDays(firstThis, -1);
    from = `${to.slice(0, 8)}01`;
  } else from = addDays(today, -(Number(period) - 1));
  const length = daysBetween(from, to);
  return { from, to, days: length, prevFrom: addDays(from, -length), prevTo: addDays(from, -1) };
}

export interface ShopReport {
  range: ReturnType<typeof reportRange>;
  totals: { orders: number; sales: number; avg: number; prevOrders: number; prevSales: number };
  byDay: { day: string; orders: number; sales: number }[];
  bestDay: { day: string; sales: number; orders: number } | null;
  bestWeek: { week: string; sales: number; orders: number } | null;
  bestMonth: { month: string; sales: number; orders: number } | null;
  heat: number[][]; // [weekday 0=Sunday][hour] orders
  modes: { mode: string; orders: number; sales: number }[];
  topByQty: { name: string; qty: number; sales: number }[];
  topBySales: { name: string; qty: number; sales: number }[];
  slowest: { name: string; qty: number }[];
  offers: { name: string; kind: 'item' | 'order'; uses: number; discount: number }[];
  zones: { zone: string; orders: number; sales: number }[];
  customers: { identified: number; newGuests: number; returning: number; newCards: number };
}

export async function shopReport(merchantId: string, timeZone: string, period: ReportPeriod, branchId: string | null, now = new Date()): Promise<ShopReport> {
  const range = reportRange(period, timeZone, now);
  const local = `(o.created_at::timestamptz at time zone '${timeZone.replace(/'/g, '')}')`;
  const dayExpr = `to_char(${local}, 'YYYY-MM-DD')`;
  // created_at bounds a day wider than the local ones, so the index narrows the rows first
  const loose = (from: string, to: string) => [new Date(`${from}T00:00:00Z`).getTime() - DAY, new Date(`${to}T00:00:00Z`).getTime() + 2 * DAY].map((ms) => new Date(ms).toISOString());
  const scope = (from: string, to: string): { sql: string; params: SqlValue[] } => {
    const [lo, hi] = loose(from, to);
    return {
      sql: `o.merchant_id = ? and o.status <> 'cancelled' and o.created_at >= ? and o.created_at < ? and ${dayExpr} between ? and ?${branchId ? ' and o.branch_id = ?' : ''}`,
      params: [merchantId, lo, hi, from, to, ...(branchId ? [branchId] : [])],
    };
  };
  const cur = scope(range.from, range.to);
  const prev = scope(range.prevFrom, range.prevTo);

  const [totals, prevTotals, byDayRows, heatRows, modes, items, slowRows, itemOffers, orderOffers, zones, guests, cards] = await Promise.all([
    one<{ orders: number; sales: number }>(`select count(*) as orders, coalesce(sum(o.total), 0) as sales from orders o where ${cur.sql}`, cur.params),
    one<{ orders: number; sales: number }>(`select count(*) as orders, coalesce(sum(o.total), 0) as sales from orders o where ${prev.sql}`, prev.params),
    all<{ day: string; orders: number; sales: number }>(
      `select ${dayExpr} as day, count(*) as orders, coalesce(sum(o.total), 0) as sales from orders o where ${cur.sql} group by 1 order by 1`,
      cur.params
    ),
    all<{ dow: number; hour: number; orders: number }>(
      `select extract(dow from ${local})::int as dow, extract(hour from ${local})::int as hour, count(*) as orders
         from orders o where ${cur.sql} group by 1, 2`,
      cur.params
    ),
    all<{ mode: string; orders: number; sales: number }>(
      `select o.mode, count(*) as orders, coalesce(sum(o.total), 0) as sales from orders o where ${cur.sql} group by 1 order by 2 desc`,
      cur.params
    ),
    all<{ name: string; qty: number; sales: number }>(
      `select i.name_ar as name, sum(i.qty) as qty, coalesce(sum(i.unit_price * i.qty), 0) as sales
         from order_items i join orders o on o.id = i.order_id
        where ${cur.sql} and coalesce(i.is_gift, 0) = 0
        group by 1`,
      cur.params
    ),
    // the menu's items that sold least in the period (none at all first)
    all<{ name: string; qty: number }>(
      `select m.name_ar as name, coalesce(s.qty, 0) as qty
         from menu_items m
         left join (select i.item_id, sum(i.qty) as qty from order_items i join orders o on o.id = i.order_id where ${cur.sql} group by 1) s on s.item_id = m.id
        where m.merchant_id = ? and coalesce(m.is_available, 1) = 1
        order by qty asc, m.name_ar asc limit 5`,
      [...cur.params, merchantId]
    ),
    all<{ name: string; uses: number; discount: number }>(
      `select i.offer_name as name, count(distinct o.id) as uses, coalesce(sum(greatest(coalesce(i.original_price, i.unit_price) - i.unit_price, 0) * i.qty), 0) as discount
         from order_items i join orders o on o.id = i.order_id
        where ${cur.sql} and i.offer_name is not null and i.offer_name <> ''
        group by 1`,
      cur.params
    ),
    all<{ name: string; uses: number; discount: number }>(
      `select o.order_offer_name as name, count(*) as uses, coalesce(sum(o.order_discount), 0) as discount
         from orders o where ${cur.sql} and o.order_offer_name is not null and o.order_offer_name <> '' group by 1`,
      cur.params
    ),
    all<{ zone: string; orders: number; sales: number }>(
      `select o.delivery_zone as zone, count(*) as orders, coalesce(sum(o.total), 0) as sales
         from orders o where ${cur.sql} and o.mode = 'delivery' and o.delivery_zone is not null and o.delivery_zone <> '' group by 1 order by 2 desc`,
      cur.params
    ),
    // a guest is known by phone; new = their first order with the shop falls in the period
    one<{ identified: number; new_guests: number }>(
      `select count(*) as identified,
              count(*) filter (where first_at >= ?) as new_guests
         from (select o.customer_phone, (select min(x.created_at) from orders x where x.merchant_id = o.merchant_id and x.customer_phone = o.customer_phone) as first_at
                 from orders o where ${cur.sql} and coalesce(o.customer_phone, '') <> '' group by o.merchant_id, o.customer_phone) g`,
      [loose(range.from, range.to)[0], ...cur.params]
    ),
    one<{ n: number }>(
      `select count(*) as n from cards c where c.merchant_id = ? and coalesce(c.issued_at, c.created_at) >= ? and coalesce(c.issued_at, c.created_at) < ?`,
      [merchantId, new Date(`${range.from}T00:00:00Z`).toISOString(), new Date(`${addDays(range.to, 1)}T00:00:00Z`).toISOString()]
    ),
  ]);

  // best week and month look back a whole year, so there is something to beat
  const yearFrom = addDays(range.to, -364);
  const year = scope(yearFrom, range.to);
  const [weeks, months] = await Promise.all([
    all<{ week: string; orders: number; sales: number }>(
      `select to_char(date_trunc('week', ${local}), 'YYYY-MM-DD') as week, count(*) as orders, coalesce(sum(o.total), 0) as sales
         from orders o where ${year.sql} group by 1 order by sales desc limit 1`,
      year.params
    ),
    all<{ month: string; orders: number; sales: number }>(
      `select to_char(${local}, 'YYYY-MM') as month, count(*) as orders, coalesce(sum(o.total), 0) as sales
         from orders o where ${year.sql} group by 1 order by sales desc limit 1`,
      year.params
    ),
  ]);

  const byDayMap = new Map(byDayRows.map((row) => [row.day, { orders: Number(row.orders), sales: Number(row.sales) }]));
  const byDay: ShopReport['byDay'] = [];
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) byDay.push({ day, ...(byDayMap.get(day) ?? { orders: 0, sales: 0 }) });
  const bestDayRow = byDay.reduce<ShopReport['bestDay']>((best, row) => (row.sales > 0 && (!best || row.sales > best.sales) ? row : best), null);

  const heat = Array.from({ length: 7 }, () => new Array(24).fill(0) as number[]);
  for (const row of heatRows) heat[Number(row.dow)]![Number(row.hour)] = Number(row.orders);

  const itemRows = items.map((row) => ({ name: row.name, qty: Number(row.qty), sales: Number(row.sales) }));
  const orders = Number(totals?.orders ?? 0);
  const sales = Number(totals?.sales ?? 0);
  const identified = Number(guests?.identified ?? 0);
  const newGuests = Number(guests?.new_guests ?? 0);

  return {
    range,
    totals: { orders, sales, avg: orders ? sales / orders : 0, prevOrders: Number(prevTotals?.orders ?? 0), prevSales: Number(prevTotals?.sales ?? 0) },
    byDay,
    bestDay: bestDayRow,
    bestWeek: weeks[0] && Number(weeks[0].sales) > 0 ? { week: weeks[0].week, orders: Number(weeks[0].orders), sales: Number(weeks[0].sales) } : null,
    bestMonth: months[0] && Number(months[0].sales) > 0 ? { month: months[0].month, orders: Number(months[0].orders), sales: Number(months[0].sales) } : null,
    heat,
    modes: modes.map((row) => ({ mode: row.mode, orders: Number(row.orders), sales: Number(row.sales) })),
    topByQty: [...itemRows].sort((a, b) => b.qty - a.qty).slice(0, 8),
    topBySales: [...itemRows].sort((a, b) => b.sales - a.sales).slice(0, 8),
    slowest: slowRows.map((row) => ({ name: row.name, qty: Number(row.qty) })),
    offers: [
      ...orderOffers.map((row) => ({ name: row.name, kind: 'order' as const, uses: Number(row.uses), discount: Number(row.discount) })),
      ...itemOffers.map((row) => ({ name: row.name, kind: 'item' as const, uses: Number(row.uses), discount: Number(row.discount) })),
    ].sort((a, b) => b.uses - a.uses),
    zones: zones.map((row) => ({ zone: row.zone, orders: Number(row.orders), sales: Number(row.sales) })),
    customers: { identified, newGuests, returning: identified - newGuests, newCards: Number(cards?.n ?? 0) },
  };
}
