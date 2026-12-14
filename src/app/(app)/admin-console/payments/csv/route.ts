import { requirePlatformAdmin } from '@/lib/auth';
import { cleanLedgerFilter, listLedger } from '@/lib/repo/admin-payments';

export const dynamic = 'force-dynamic';

/** The payments statement as a spreadsheet (CSV, opens in Excel with Arabic intact). */
export async function GET(request: Request) {
  await requirePlatformAdmin();
  const params = Object.fromEntries(new URL(request.url).searchParams.entries());
  const rows = await listLedger(cleanLedgerFilter(params), 5000);
  const header = ['date', 'shop', 'plan', 'kind', 'amount', 'currency', 'status', 'provider', 'method', 'invoice_no', 'paymob_txn', 'reference', 'error', 'recorded_by', 'created_at', 'paid_at'];
  const lines = rows.map((row) =>
    [
      row.paid_at ?? row.created_at,
      row.shop_deleted ? `${row.merchant_name ?? ''} (deleted)` : row.merchant_name ?? '',
      row.plan_id,
      row.kind,
      (Number(row.amount_cents) / 100).toFixed(2),
      row.currency,
      row.status,
      row.provider,
      row.method ?? '',
      row.invoice_no ?? '',
      row.provider_txn_id ?? '',
      row.special_reference,
      row.error ?? '',
      row.recorded_by_email ?? '',
      row.created_at,
      row.paid_at ?? '',
    ]
      .map(cell)
      .join(',')
  );
  // the BOM makes Excel read the file as UTF-8, so shop names stay Arabic
  const body = `﻿${[header.join(','), ...lines].join('\r\n')}\r\n`;
  const day = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="taptik-payments-${day}.csv"`,
      'cache-control': 'no-store',
    },
  });
}

/** One CSV cell: quoted, and a leading = + - @ neutralised so a spreadsheet never runs it as a formula. */
function cell(value: unknown): string {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
