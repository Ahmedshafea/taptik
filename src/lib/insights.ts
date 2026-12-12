import { all, one } from './db';
import { zonedDayStart } from './day';

/**
 * Everything the merchant dashboard, customers page and log page read.
 * One rule runs through it: every query starts from the merchant id of the
 * signed-in staff row, never from form input.
 *
 * Definitions (the same ones are written in the UI and the README):
 *  - visit            = one "earn" transaction
 *  - came back        = a customer with visits on 2 or more different shop days in the period
 *  - return rate      = came back / customers who visited in the period
 *  - new customers    = customers created in the period (with a branch filter: created in the
 *                       period and visited that branch at least once)
 */

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

export function parsePeriod(raw: string | undefined): Period {
  const n = Number(raw);
  return (PERIODS as readonly number[]).includes(n) ? (n as Period) : 30;
}

export function dayKeyOf(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      new Date(iso)
    );
  } catch {
    return iso.slice(0, 10);
  }
}

/** UTC instant of local midnight at the start of a YYYY-MM-DD shop day. */
export function dayStartIso(key: string, timeZone: string): string {
  return zonedDayStart(timeZone, new Date(`${key}T12:00:00Z`)).startIso;
}

export function addDays(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayKey(timeZone: string, now = new Date()): string {
  return zonedDayStart(timeZone, now).key;
}

export interface Metrics {
  days: Period;
  branchId: string;
  sinceIso: string;
  newCustomers: number;
  visitors: number;
  returning: number;
  returnRate: number; // 0..100
  stampsIssued: number;
  pointsIssued: number;
  rewardsRedeemed: number;
  amountTotal: number;
  visits: number;
  series: { day: string; visits: number }[];
}

export async function loadMetrics(
  merchantId: string,
  timeZone: string,
  days: Period,
  branchId: string,
  now = new Date()
): Promise<Metrics> {
  const today = todayKey(timeZone, now);
  const firstDay = addDays(today, -(days - 1));
  const sinceIso = dayStartIso(firstDay, timeZone);
  const branchSql = branchId ? 'and t.branch_id = ?' : '';
  const branchParams = branchId ? [branchId] : [];

  const earns = await all<{ customer_id: string; created_at: string; amount: number; stamps: number; points: number }>(
    `select c.customer_id as customer_id, t.created_at as created_at, t.amount as amount,
            t.stamps as stamps, t.points as points
     from transactions t
     join cards c on c.id = t.card_id and c.merchant_id = t.merchant_id
     where t.merchant_id = ? and t.type = 'earn' and t.created_at >= ? ${branchSql}`,
    [merchantId, sinceIso, ...branchParams]
  );

  const perDay = new Map<string, number>();
  for (let i = 0; i < days; i += 1) perDay.set(addDays(firstDay, i), 0);

  const daysByCustomer = new Map<string, Set<string>>();
  let stamps = 0;
  let points = 0;
  let amount = 0;
  for (const row of earns) {
    const key = dayKeyOf(row.created_at, timeZone);
    if (perDay.has(key)) perDay.set(key, (perDay.get(key) ?? 0) + 1);
    if (!daysByCustomer.has(row.customer_id)) daysByCustomer.set(row.customer_id, new Set());
    daysByCustomer.get(row.customer_id)!.add(key);
    stamps += Number(row.stamps ?? 0);
    points += Number(row.points ?? 0);
    amount += Number(row.amount ?? 0);
  }

  const visitors = daysByCustomer.size;
  let returning = 0;
  for (const set of daysByCustomer.values()) if (set.size >= 2) returning += 1;

  const redeemed = await one<{ total: number }>(
    `select count(*) as total from transactions t
     where t.merchant_id = ? and t.type = 'redeem' and t.created_at >= ? ${branchSql}`,
    [merchantId, sinceIso, ...branchParams]
  );

  const created = branchId
    ? await one<{ total: number }>(
        `select count(*) as total from customers cu
         where cu.merchant_id = ? and cu.created_at >= ?
           and exists (select 1 from cards c join transactions t on t.card_id = c.id and t.merchant_id = c.merchant_id
                       where c.customer_id = cu.id and c.merchant_id = cu.merchant_id
                         and t.type = 'earn' and t.branch_id = ?)`,
        [merchantId, sinceIso, branchId]
      )
    : await one<{ total: number }>('select count(*) as total from customers where merchant_id = ? and created_at >= ?', [
        merchantId,
        sinceIso,
      ]);

  return {
    days,
    branchId,
    sinceIso,
    newCustomers: Number(created?.total ?? 0),
    visitors,
    returning,
    returnRate: visitors > 0 ? Math.round((returning / visitors) * 1000) / 10 : 0,
    stampsIssued: stamps,
    pointsIssued: points,
    rewardsRedeemed: Number(redeemed?.total ?? 0),
    amountTotal: Math.round(amount * 100) / 100,
    visits: earns.length,
    series: [...perDay.entries()].map(([day, visits]) => ({ day, visits })),
  };
}

/* ---------------------------------------------------------------- customers */

export type CustomerFilter = 'all' | 'inactive30' | 'active30' | 'never';
export type CustomerSort = 'last' | 'visits' | 'name' | 'balance';

export interface CustomerRow {
  id: string;
  full_name: string;
  phone: string;
  phone_key: string | null;
  created_at: string;
  visits: number;
  last_visit: string | null;
  card_number: string | null;
  program_type: string | null;
  stamps: number;
  points: number;
  stamps_required: number | null;
}

export async function listCustomerRows(
  merchantId: string,
  opts: { term: string; filter: CustomerFilter; sort: CustomerSort; now?: Date }
): Promise<CustomerRow[]> {
  const cutoff = new Date((opts.now ?? new Date()).getTime() - 30 * 86400000).toISOString();
  const like = `%${opts.term.trim()}%`;
  const rows = await all<Record<string, unknown>>(
    `select cu.id, cu.full_name, cu.phone, cu.phone_key, cu.created_at,
            (select count(*) from transactions t join cards c on c.id = t.card_id and c.merchant_id = t.merchant_id
              where c.customer_id = cu.id and c.merchant_id = cu.merchant_id and t.type = 'earn') as visits,
            (select max(t.created_at) from transactions t join cards c on c.id = t.card_id and c.merchant_id = t.merchant_id
              where c.customer_id = cu.id and c.merchant_id = cu.merchant_id and t.type = 'earn') as last_visit,
            (select card_number from cards c where c.customer_id = cu.id and c.merchant_id = cu.merchant_id
              order by c.created_at asc limit 1) as card_number,
            (select p.type from cards c join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
              where c.customer_id = cu.id and c.merchant_id = cu.merchant_id order by c.created_at asc limit 1) as program_type,
            (select p.stamps_required from cards c join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
              where c.customer_id = cu.id and c.merchant_id = cu.merchant_id order by c.created_at asc limit 1) as stamps_required,
            (select coalesce(sum(c.stamps),0) from cards c where c.customer_id = cu.id and c.merchant_id = cu.merchant_id) as stamps,
            (select coalesce(sum(c.points),0) from cards c where c.customer_id = cu.id and c.merchant_id = cu.merchant_id) as points
     from customers cu
     where cu.merchant_id = ? and (? = '' or cu.full_name ilike ? or cu.phone ilike ?)`,
    [merchantId, opts.term.trim(), like, like]
  );

  let list: CustomerRow[] = rows.map((r) => ({
    id: String(r.id),
    full_name: String(r.full_name),
    phone: String(r.phone),
    phone_key: (r.phone_key as string) ?? null,
    created_at: String(r.created_at),
    visits: Number(r.visits ?? 0),
    last_visit: (r.last_visit as string) ?? null,
    card_number: (r.card_number as string) ?? null,
    program_type: (r.program_type as string) ?? null,
    stamps: Number(r.stamps ?? 0),
    points: Number(r.points ?? 0),
    stamps_required: r.stamps_required === null || r.stamps_required === undefined ? null : Number(r.stamps_required),
  }));

  // "last activity" for a customer who never visited is the day they joined
  const activity = (c: CustomerRow) => c.last_visit ?? c.created_at;
  if (opts.filter === 'inactive30') list = list.filter((c) => activity(c) < cutoff);
  if (opts.filter === 'active30') list = list.filter((c) => c.last_visit !== null && c.last_visit >= cutoff);
  if (opts.filter === 'never') list = list.filter((c) => c.visits === 0);

  const balance = (c: CustomerRow) => (c.program_type === 'stamps' ? c.stamps : c.points);
  list.sort((a, b) => {
    if (opts.sort === 'visits') return b.visits - a.visits;
    if (opts.sort === 'name') return a.full_name.localeCompare(b.full_name, 'ar');
    if (opts.sort === 'balance') return balance(b) - balance(a);
    return activity(b).localeCompare(activity(a));
  });
  return list.slice(0, 500);
}

/* ---------------------------------------------------------------------- log */

export interface LogFilters {
  staffId: string;
  branchId: string;
  from: string; // YYYY-MM-DD or ''
  to: string; // YYYY-MM-DD or ''
  result: '' | 'ok' | 'rejected';
}

export interface LogRow {
  id: string;
  at: string;
  result: 'ok' | 'rejected';
  type: string;
  staff_name: string | null;
  branch_name: string | null;
  customer_name: string | null;
  card_number: string | null;
  amount: number;
  points: number;
  stamps: number;
  invoice: string | null;
  reason: string | null;
  /** The operation's own note, e.g. "طلب #12". */
  note?: string | null;
  /** An earn that has not been taken back yet. */
  reversible?: boolean;
}

export function parseLogFilters(sp: Record<string, string | undefined>): LogFilters {
  const dateOk = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  const result = sp.result === 'ok' || sp.result === 'rejected' ? sp.result : '';
  return {
    staffId: sp.staff ?? '',
    branchId: sp.branch ?? '',
    from: dateOk(sp.from),
    to: dateOk(sp.to),
    result,
  };
}

export async function listLog(merchantId: string, timeZone: string, f: LogFilters): Promise<LogRow[]> {
  const fromIso = f.from ? dayStartIso(f.from, timeZone) : '';
  const toIso = f.to ? dayStartIso(addDays(f.to, 1), timeZone) : '';

  const rows: LogRow[] = [];

  if (f.result !== 'rejected') {
    const tx = await all<Record<string, unknown>>(
      `select t.id, t.created_at, t.type, t.amount, t.points, t.stamps, t.invoice_number, t.note,
              (t.type = 'earn' and not exists (select 1 from transactions r where r.reverses_id = t.id)) as reversible,
              s.full_name as staff_name, s.email as staff_email, b.name as branch_name,
              cu.full_name as customer_name, c.card_number
       from transactions t
       left join staff s on s.id = t.staff_id and s.merchant_id = t.merchant_id
       left join branches b on b.id = t.branch_id and b.merchant_id = t.merchant_id
       left join cards c on c.id = t.card_id and c.merchant_id = t.merchant_id
       left join customers cu on cu.id = c.customer_id and cu.merchant_id = t.merchant_id
       where t.merchant_id = ?
         and (? = '' or t.staff_id = ?) and (? = '' or t.branch_id = ?)
         and (? = '' or t.created_at >= ?) and (? = '' or t.created_at < ?)`,
      [merchantId, f.staffId, f.staffId, f.branchId, f.branchId, fromIso, fromIso, toIso, toIso]
    );
    for (const r of tx) {
      rows.push({
        id: String(r.id),
        at: String(r.created_at),
        result: 'ok',
        type: String(r.type),
        staff_name: (r.staff_name as string) ?? (r.staff_email as string) ?? null,
        branch_name: (r.branch_name as string) ?? null,
        customer_name: (r.customer_name as string) ?? null,
        card_number: (r.card_number as string) ?? null,
        amount: Number(r.amount ?? 0),
        points: Number(r.points ?? 0),
        stamps: Number(r.stamps ?? 0),
        invoice: (r.invoice_number as string) ?? null,
        reason: null,
        note: (r.note as string) ?? null,
        reversible: r.reversible === true || r.reversible === 1,
      });
    }
  }

  if (f.result !== 'ok') {
    const att = await all<Record<string, unknown>>(
      `select a.id, a.created_at, a.kind, a.amount, a.invoice_number, a.reason,
              s.full_name as staff_name, s.email as staff_email, b.name as branch_name,
              cu.full_name as customer_name, c.card_number
       from cashier_attempts a
       left join staff s on s.id = a.staff_id and s.merchant_id = a.merchant_id
       left join branches b on b.id = a.branch_id and b.merchant_id = a.merchant_id
       left join cards c on c.id = a.card_id and c.merchant_id = a.merchant_id
       left join customers cu on cu.id = c.customer_id and cu.merchant_id = a.merchant_id
       where a.merchant_id = ?
         and (? = '' or a.staff_id = ?) and (? = '' or a.branch_id = ?)
         and (? = '' or a.created_at >= ?) and (? = '' or a.created_at < ?)`,
      [merchantId, f.staffId, f.staffId, f.branchId, f.branchId, fromIso, fromIso, toIso, toIso]
    );
    for (const r of att) {
      rows.push({
        id: String(r.id),
        at: String(r.created_at),
        result: 'rejected',
        type: String(r.kind),
        staff_name: (r.staff_name as string) ?? (r.staff_email as string) ?? null,
        branch_name: (r.branch_name as string) ?? null,
        customer_name: (r.customer_name as string) ?? null,
        card_number: (r.card_number as string) ?? null,
        amount: Number(r.amount ?? 0),
        points: 0,
        stamps: 0,
        invoice: (r.invoice_number as string) ?? null,
        reason: String(r.reason),
      });
    }
  }

  rows.sort((a, b) => b.at.localeCompare(a.at));
  return rows;
}

export function logTotals(rows: LogRow[]) {
  const ok = rows.filter((r) => r.result === 'ok');
  return {
    rows: rows.length,
    ok: ok.length,
    rejected: rows.length - ok.length,
    amount: Math.round(ok.reduce((s, r) => s + r.amount, 0) * 100) / 100,
    stamps: ok.reduce((s, r) => s + r.stamps, 0),
    points: ok.reduce((s, r) => s + r.points, 0),
  };
}

export async function listStaffOptions(merchantId: string) {
  return all<{ id: string; name: string }>(
    `select id, coalesce(full_name, email) as name from staff where merchant_id = ? order by name asc`,
    [merchantId]
  );
}

export async function listBranchOptions(merchantId: string) {
  return all<{ id: string; name: string }>('select id, name from branches where merchant_id = ? order by name asc', [
    merchantId,
  ]);
}

/* ------------------------------------------------------------------- alerts */

export interface OpenAlert {
  id: string;
  type: string;
  title: string;
  body: string | null;
  params: string | null;
  severity: string;
  created_at: string;
  closed_at: string | null;
}

export async function listAlertsByState(merchantId: string, open: boolean, limit = 100): Promise<OpenAlert[]> {
  return all<OpenAlert>(
    `select id, type, title, body, params, severity, created_at, closed_at from alerts
     where merchant_id = ? and is_read = ? order by created_at desc limit ?`,
    [merchantId, open ? 0 : 1, limit]
  );
}

export async function closeAlert(merchantId: string, alertId: string, staffId: string): Promise<boolean> {
  const { run } = await import('./db');
  const found = await one<{ id: string }>('select id from alerts where id = ? and merchant_id = ? and is_read = 0', [
    alertId,
    merchantId,
  ]);
  if (!found) return false;
  await run('update alerts set is_read = 1, closed_at = ?, closed_by = ? where id = ? and merchant_id = ?', [
    new Date().toISOString(),
    staffId,
    alertId,
    merchantId,
  ]);
  return true;
}
