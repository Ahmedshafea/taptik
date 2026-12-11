import { all, type SqlValue } from '../db';

/**
 * Every payment on the platform for the admin statement: online (Paymob), the
 * local test checkout and the ones the admin recorded by hand, whatever their
 * outcome. Newest first.
 */
export interface LedgerRow {
  id: string;
  merchant_id: string | null;
  merchant_name: string | null;
  /** the shop was deleted; the paid payment is kept with its name */
  shop_deleted: boolean;
  plan_id: string;
  amount_cents: number;
  currency: string;
  kind: string;
  provider: string;
  status: string;
  method: string | null;
  months: number | null;
  note: string | null;
  error: string | null;
  invoice_no: number | null;
  provider_txn_id: string | null;
  special_reference: string;
  recorded_by_email: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface LedgerFilter {
  status?: string;
  provider?: string;
  kind?: string;
  from?: string; // YYYY-MM-DD, inclusive
  to?: string; // YYYY-MM-DD, inclusive
  q?: string; // shop name, payment reference or Paymob transaction
}

export const LEDGER_STATUSES = ['paid', 'pending', 'failed'] as const;
export const LEDGER_PROVIDERS = ['paymob', 'manual', 'test'] as const;
export const LEDGER_KINDS = ['checkout', 'upgrade', 'renewal_link', 'renewal_card'] as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function cleanLedgerFilter(raw: Record<string, string | undefined>): LedgerFilter {
  const pick = <T extends readonly string[]>(value: string | undefined, allowed: T) =>
    value && (allowed as readonly string[]).includes(value) ? value : undefined;
  return {
    status: pick(raw.status, LEDGER_STATUSES),
    provider: pick(raw.provider, LEDGER_PROVIDERS),
    kind: pick(raw.kind, LEDGER_KINDS),
    from: raw.from && DAY.test(raw.from) ? raw.from : undefined,
    to: raw.to && DAY.test(raw.to) ? raw.to : undefined,
    q: raw.q?.trim().slice(0, 80) || undefined,
  };
}

export async function listLedger(filter: LedgerFilter, limit = 1000): Promise<LedgerRow[]> {
  const where: string[] = [];
  const params: SqlValue[] = [];
  if (filter.status) {
    where.push('p.status = ?');
    params.push(filter.status);
  }
  if (filter.provider) {
    where.push('p.provider = ?');
    params.push(filter.provider);
  }
  if (filter.kind) {
    where.push('p.kind = ?');
    params.push(filter.kind);
  }
  // a paid payment counts on the day it was paid, any other on the day it was made
  if (filter.from) {
    where.push('coalesce(p.paid_at, p.created_at) >= ?');
    params.push(`${filter.from}T00:00:00.000Z`);
  }
  if (filter.to) {
    where.push('coalesce(p.paid_at, p.created_at) <= ?');
    params.push(`${filter.to}T23:59:59.999Z`);
  }
  if (filter.q) {
    where.push('(coalesce(m.name, p.merchant_name) ilike ? or p.special_reference ilike ? or coalesce(p.provider_txn_id, \'\') ilike ?)');
    const like = `%${filter.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    params.push(like, like, like);
  }
  return all<LedgerRow>(
    `select p.id, p.merchant_id, coalesce(m.name, p.merchant_name) as merchant_name, (m.id is null) as shop_deleted, p.plan_id, p.amount_cents, p.currency, p.kind, p.provider,
            p.status, p.method, p.months, p.note, p.error, p.invoice_no, p.provider_txn_id, p.special_reference,
            u.email as recorded_by_email, p.paid_at, p.created_at
       from payments p
       left join merchants m on m.id = p.merchant_id
       left join users u on u.id = p.recorded_by
      ${where.length ? `where ${where.join(' and ')}` : ''}
      order by coalesce(p.paid_at, p.created_at) desc
      limit ${Math.max(1, Math.min(5000, Math.floor(limit)))}`,
    params
  );
}

/** Totals of a list: what was collected per currency, and how many of each outcome. */
export function ledgerTotals(rows: LedgerRow[]) {
  const collected = new Map<string, number>();
  const counts = { paid: 0, pending: 0, failed: 0 } as Record<string, number>;
  for (const row of rows) {
    counts[row.status] = (counts[row.status] ?? 0) + 1;
    if (row.status === 'paid' && row.provider !== 'test') {
      collected.set(row.currency, (collected.get(row.currency) ?? 0) + Number(row.amount_cents) / 100);
    }
  }
  return { collected: [...collected.entries()], counts };
}
