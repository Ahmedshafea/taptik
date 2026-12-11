import { requireRole } from '@/lib/auth';
import { countNewOrders, listNewOrdersBrief, listOpenWaiterCalls } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** What the bell shows: open waiter and bill calls, and orders not started yet. */
export async function GET() {
  const { staff } = await requireRole(['owner', 'manager', 'cashier']);
  const branchId = staff.role === 'cashier' ? staff.branch_id : null;
  const [calls, orders, newCount] = await Promise.all([
    listOpenWaiterCalls(staff.merchant_id, branchId),
    listNewOrdersBrief(staff.merchant_id, branchId),
    countNewOrders(staff.merchant_id, branchId),
  ]);
  return Response.json(
    { calls, orders, count: calls.length + newCount, more: Math.max(0, newCount - orders.length) },
    { headers: { 'cache-control': 'no-store' } }
  );
}
