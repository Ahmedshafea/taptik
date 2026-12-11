import { all, nowIso, one, run } from '../db';
import { parseSettings, type AppSettings } from '../app-settings';

/* ------------------------------------------------------------- alerts */

export interface AlertRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  params: string | null;
  severity: 'info' | 'warning' | 'critical';
  is_read: boolean;
  created_at: string;
  related_card_id: string | null;
  related_customer_id: string | null;
}

export async function listAlerts(merchantId: string, limit = 20): Promise<AlertRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select id, type, title, body, params, severity, is_read, created_at, related_card_id, related_customer_id
     from alerts where merchant_id = ? order by created_at desc limit ?`,
    [merchantId, limit]
  );
  return rows.map((row) => ({
    id: String(row.id),
    type: String(row.type),
    title: String(row.title),
    body: (row.body as string) ?? null,
    params: (row.params as string) ?? null,
    severity: (row.severity as AlertRow['severity']) ?? 'info',
    is_read: Number(row.is_read) === 1,
    created_at: String(row.created_at),
    related_card_id: (row.related_card_id as string) ?? null,
    related_customer_id: (row.related_customer_id as string) ?? null,
  }));
}

export async function countOpenOrders(merchantId: string, branchId?: string | null): Promise<number> {
  const params: string[] = [merchantId];
  let where = "merchant_id = ? and status in ('new','preparing','ready')";
  if (branchId) {
    where += ' and branch_id = ?';
    params.push(branchId);
  }
  const row = await one<{ total: number }>(`select count(*) as total from orders where ${where}`, params);
  return Number(row?.total ?? 0);
}

export async function countUnreadAlerts(merchantId: string): Promise<number> {
  const row = await one<{ total: number }>('select count(*) as total from alerts where merchant_id = ? and is_read = 0', [
    merchantId,
  ]);
  return Number(row?.total ?? 0);
}

export async function markAlertsRead(merchantId: string): Promise<void> {
  await run('update alerts set is_read = 1, closed_at = ? where merchant_id = ? and is_read = 0', [new Date().toISOString(), merchantId]);
}

export interface AttemptRow {
  id: string;
  kind: string;
  amount: number;
  invoice_number: string | null;
  reason: string;
  created_at: string;
  staff_name: string | null;
  card_number: string | null;
}

export async function listCashierAttempts(merchantId: string, limit = 20): Promise<AttemptRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select a.id, a.kind, a.amount, a.invoice_number, a.reason, a.created_at,
            s.full_name as staff_name, c.card_number as card_number
     from cashier_attempts a
     left join staff s on s.id = a.staff_id and s.merchant_id = a.merchant_id
     left join cards c on c.id = a.card_id and c.merchant_id = a.merchant_id
     where a.merchant_id = ?
     order by a.created_at desc limit ?`,
    [merchantId, limit]
  );
  return rows.map((row) => ({
    id: String(row.id),
    kind: String(row.kind),
    amount: Number(row.amount ?? 0),
    invoice_number: (row.invoice_number as string) ?? null,
    reason: String(row.reason),
    created_at: String(row.created_at),
    staff_name: (row.staff_name as string) ?? null,
    card_number: (row.card_number as string) ?? null,
  }));
}

/* ---- theme library + menu/cashier settings ---- */

export async function getMerchantTheme(merchantId: string): Promise<string> {
  const row = await one<{ theme: string | null }>('select theme from merchants where id = ?', [merchantId]);
  return row?.theme ?? '';
}

export async function setMerchantTheme(merchantId: string, theme: string): Promise<void> {
  await run('update merchants set theme = ?, updated_at = ? where id = ?', [theme, nowIso(), merchantId]);
}

export async function getAppSettings(merchantId: string): Promise<AppSettings> {
  const row = await one<{ app_settings: string | null }>('select app_settings from merchants where id = ?', [merchantId]);
  return parseSettings(row?.app_settings);
}

export async function saveAppSettings(merchantId: string, settings: AppSettings): Promise<void> {
  await run('update merchants set app_settings = ?, updated_at = ? where id = ?', [
    JSON.stringify(settings),
    nowIso(),
    merchantId,
  ]);
}

/** The orders nobody has started yet, newest first: what the bell lists. */
export async function listNewOrdersBrief(
  merchantId: string,
  branchId?: string | null,
  limit = 8
): Promise<{ id: string; order_number: number; mode: string; table_label: string | null; created_at: string; total: number }[]> {
  const rows = await all<Record<string, unknown>>(
    `select id, order_number, mode, table_label, created_at, total from orders
      where merchant_id = ? and status = 'new' ${branchId ? 'and branch_id = ?' : ''}
      order by created_at desc limit ?`,
    branchId ? [merchantId, branchId, limit] : [merchantId, limit]
  );
  return rows.map((row) => ({
    id: String(row.id),
    order_number: Number(row.order_number),
    mode: String(row.mode ?? 'dine_in'),
    table_label: (row.table_label as string) ?? null,
    created_at: String(row.created_at),
    total: Number(row.total ?? 0),
  }));
}

export async function countNewOrders(merchantId: string, branchId?: string | null): Promise<number> {
  const row = await one<{ total: number }>(
    `select count(*) as total from orders where merchant_id = ? and status = 'new' ${branchId ? 'and branch_id = ?' : ''}`,
    branchId ? [merchantId, branchId] : [merchantId]
  );
  return Number(row?.total ?? 0);
}
