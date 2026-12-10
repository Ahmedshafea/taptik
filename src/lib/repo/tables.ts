import { all, newId, one, run, write } from '../db';
import type { Staff } from '../types';
import { overLimit } from '../billing/entitlements';
import { RepoError, mapStaff, ts } from './core';

/* ------------------------------------------------- tables and waiter calls */

export async function listBranchTables(merchantId: string, branchId: string): Promise<{ id: string; label: string }[]> {
  const rows = await all<Record<string, unknown>>(
    'select id, label from branch_tables where merchant_id = ? and branch_id = ? and is_active = 1 order by sort_order asc, label asc',
    [merchantId, branchId]
  );
  return rows.map((row) => ({ id: String(row.id), label: String(row.label) }));
}

/** Replaces the branch's table list with the labels the owner typed. */
export async function saveBranchTables(merchantId: string, branchId: string, labels: string[]): Promise<void> {
  // the branch comes from a form: it must be one of this shop's
  if (!(await one('select id from branches where id = ? and merchant_id = ?', [branchId, merchantId]))) return;
  // the plan's cap counts every branch's tables; this branch's list is replaced
  const current = await one<{ total: number }>(
    'select count(*) as total from branch_tables where merchant_id = ? and branch_id = ? and is_active = 1',
    [merchantId, branchId]
  );
  // going down is always allowed; going up stops at the cap
  if (labels.length > Number(current?.total ?? 0) && (await overLimit(merchantId, 'tables', labels.length - Number(current?.total ?? 0)))) {
    throw new RepoError('plan_table_limit');
  }
  // replace the whole list at once: a failure halfway keeps the old tables
  const time = ts();
  await write([
    { sql: 'delete from branch_tables where merchant_id = ? and branch_id = ?', params: [merchantId, branchId] },
    ...labels.map((label, index) => ({
      sql: 'insert into branch_tables (id, merchant_id, branch_id, label, sort_order, is_active, created_at) values (?, ?, ?, ?, ?, 1, ?)',
      params: [newId(), merchantId, branchId, label, index + 1, time],
    })),
  ]);
}

/** 'waiter': come to the table; 'bill': bring the bill. */
export type WaiterCallKind = 'waiter' | 'bill';

export async function createWaiterCall(
  merchantId: string,
  branchId: string,
  tableLabel: string | null,
  kind: WaiterCallKind = 'waiter'
): Promise<void> {
  // one open call of each kind per table, and no more than one every two minutes
  const recent = await one<{ id: string }>(
    `select id from waiter_calls
      where merchant_id = ? and branch_id = ? and status = 'open' and kind = ?
        and coalesce(table_label, '') = coalesce(?, '')
        and created_at >= ?
      limit 1`,
    [merchantId, branchId, kind, tableLabel, new Date(Date.now() - 120_000).toISOString()]
  );
  if (recent) return;
  await run(
    'insert into waiter_calls (id, merchant_id, branch_id, table_label, status, kind, created_at) values (?, ?, ?, ?, ?, ?, ?)',
    [newId(), merchantId, branchId, tableLabel, 'open', kind, ts()]
  );
}

export async function listOpenWaiterCalls(
  merchantId: string,
  branchId?: string | null
): Promise<{ id: string; table_label: string | null; created_at: string; branch_name: string; branch_id: string; kind: WaiterCallKind }[]> {
  const rows = await all<Record<string, unknown>>(
    `select w.id, w.table_label, w.created_at, w.kind, w.branch_id, b.name as branch_name
       from waiter_calls w join branches b on b.id = w.branch_id
      where w.merchant_id = ? and w.status = 'open' and w.created_at >= ? ${branchId ? 'and w.branch_id = ?' : ''}
      order by w.created_at desc limit 20`,
    // a call nobody closed for an hour is stale: it no longer shows
    branchId ? [merchantId, new Date(Date.now() - 3_600_000).toISOString(), branchId] : [merchantId, new Date(Date.now() - 3_600_000).toISOString()]
  );
  return rows.map((row) => ({
    id: String(row.id),
    table_label: (row.table_label as string) ?? null,
    created_at: String(row.created_at),
    branch_name: String(row.branch_name),
    branch_id: String(row.branch_id),
    kind: row.kind === 'bill' ? 'bill' : 'waiter',
  }));
}

export async function resolveWaiterCall(
  merchantId: string,
  id: string,
  branchScope: string | null = null
): Promise<boolean> {
  if (branchScope) {
    const row = await one<{ id: string }>(
      'select id from waiter_calls where id = ? and merchant_id = ? and branch_id = ?',
      [id, merchantId, branchScope]
    );
    if (!row) return false;
  }
  await run('update waiter_calls set status = ?, done_at = ? where id = ? and merchant_id = ?', ['done', ts(), id, merchantId]);
  return true;
}

/** The staff row for one id inside the merchant, used by the permission checks. */
export async function getStaffById(merchantId: string, staffId: string): Promise<Staff | null> {
  const row = await one<Record<string, unknown>>('select * from staff where id = ? and merchant_id = ?', [staffId, merchantId]);
  return row ? mapStaff(row) : null;
}
