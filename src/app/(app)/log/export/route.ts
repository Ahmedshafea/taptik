import { getTranslations } from 'next-intl/server';
import { appContextOrNull } from '@/lib/auth';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { csvResponse } from '@/lib/csv';
import { dayKeyOf, listLog, parseLogFilters } from '@/lib/insights';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Same filters as the log page, every matching row, UTF-8 with BOM so Excel reads Arabic. */
export async function GET(request: Request) {
  const context = await appContextOrNull();
  if (!context) return new Response('unauthorized', { status: 401 });
  if (context.staff.role !== 'owner' && context.staff.role !== 'manager') return new Response('forbidden', { status: 403 });

  const blocked = await featureBlockReason(context.merchant.id, 'csv_export');
  // never a bare status page: back to the log with a message in words
  if (blocked) return Response.redirect(new URL(`/log?msg=${blocked}`, request.url), 303);

  const params = Object.fromEntries(new URL(request.url).searchParams.entries());
  const filters = parseLogFilters(params);
  const tz = context.merchant.timezone;
  const rows = await listLog(context.merchant.id, tz, filters);
  const tErrors = await getTranslations('errors');
  const tLog = await getTranslations('log');

  const header = ['time', 'date', 'result', 'type', 'cashier', 'branch', 'customer', 'card', 'amount', 'stamps', 'points', 'invoice', 'reason'];
  const body = rows.map((r) => {
    const known = ['earn', 'redeem', 'adjust', 'refund', 'expire'];
    return [
      r.at,
      dayKeyOf(r.at, tz),
      r.result === 'ok' ? 'ok' : 'rejected',
      known.includes(r.type) ? tLog(`types.${r.type}` as never) : r.type,
      r.staff_name,
      r.branch_name,
      r.customer_name,
      r.card_number,
      r.amount,
      r.stamps,
      r.points,
      r.invoice,
      r.reason ? tErrors(r.reason as never) : '',
    ];
  });

  return csvResponse('operations-log', header, body);
}
