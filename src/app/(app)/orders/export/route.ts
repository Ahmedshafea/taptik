import { appContextOrNull } from '@/lib/auth';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { csvResponse } from '@/lib/csv';
import { listOrdersForExport } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Every order as a spreadsheet: the shop's own sales history, out of our database and into theirs. */
export async function GET(request: Request) {
  const context = await appContextOrNull();
  if (!context) return new Response('unauthorized', { status: 401 });
  if (context.staff.role !== 'owner' && context.staff.role !== 'manager') return new Response('forbidden', { status: 403 });

  const blocked = await featureBlockReason(context.merchant.id, 'orders');
  // never a bare status page: back to the orders screen with a message in words
  if (blocked) return Response.redirect(new URL(`/orders?msg=${blocked}`, request.url), 303);

  const orders = await listOrdersForExport(context.merchant.id);
  const header = ['order_number', 'created_at', 'status', 'mode', 'branch', 'table', 'customer_name', 'customer_phone', 'address', 'items', 'subtotal', 'service', 'vat', 'prices_include_charges', 'delivery_fee', 'total', 'note'];
  const body = orders.map((order) => [
    order.order_number,
    order.created_at,
    order.status,
    order.mode,
    order.branch_name,
    order.table_label,
    order.customer_name,
    order.customer_phone,
    order.delivery_address,
    order.items
      .map((line) => `${line.qty}x ${line.name_ar}${line.options && line.options.length > 0 ? ` (${line.options.map((option) => option.option_name).join(', ')})` : ''}`)
      .join(' | '),
    order.items.reduce((sum, line) => sum + line.unit_price * line.qty, 0),
    order.service_amount,
    order.tax_amount,
    order.charges_included ? 'yes' : 'no',
    order.delivery_fee,
    order.total,
    order.note,
  ]);

  return csvResponse('orders', header, body);
}
