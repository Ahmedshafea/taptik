import { all, one, run } from './db';
import { newId } from './db';

/** One line in the admin's record: who did what to which shop, and why. */
export interface AuditRow {
  id: string;
  created_at: string;
  admin_email: string | null;
  merchant_id: string | null;
  merchant_name: string | null;
  action: string;
  detail: string | null;
  reason: string | null;
}

export async function logAdmin(input: {
  admin: { id: string; email: string } | null;
  merchantId?: string | null;
  action: string;
  detail?: string | null;
  reason?: string | null;
}): Promise<void> {
  let merchantName: string | null = null;
  if (input.merchantId) {
    merchantName = (await one<{ name: string }>('select name from merchants where id = ?', [input.merchantId]))?.name ?? null;
  }
  try {
    await run(
      `insert into admin_audit (id, created_at, admin_user_id, admin_email, merchant_id, merchant_name, action, detail, reason)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        new Date().toISOString(),
        input.admin?.id ?? null,
        input.admin?.email ?? null,
        input.merchantId ?? null,
        merchantName,
        input.action,
        input.detail?.slice(0, 2000) ?? null,
        input.reason?.slice(0, 1000) ?? null,
      ]
    );
  } catch (error) {
    // the record must never stop the action itself
    console.error('[audit] could not write', error);
  }
}

export async function listAudit(opts: { merchantId?: string; limit?: number } = {}): Promise<AuditRow[]> {
  const limit = Math.max(1, Math.min(500, opts.limit ?? 100));
  if (opts.merchantId) {
    return all<AuditRow>('select * from admin_audit where merchant_id = ? order by created_at desc limit ?', [opts.merchantId, limit]);
  }
  return all<AuditRow>('select * from admin_audit order by created_at desc limit ?', [limit]);
}
