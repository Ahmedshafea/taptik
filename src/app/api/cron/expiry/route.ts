import { cronAllowed } from '@/lib/cron-auth';
import { expirePointsForAll } from '@/lib/points-expiry';
import { deleteExpiredAuthRows } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Once a day: takes off loyalty balances that expired (programs that set months). */
async function handle(request: Request) {
  if (!cronAllowed(request)) return Response.json({ error: 'forbidden' }, { status: 403 });
  const expired = await expirePointsForAll();
  // the same daily run clears ended sessions and used or expired sign-in links
  const cleaned = await deleteExpiredAuthRows();
  return Response.json({ ok: true, expired, cleaned });
}

export const GET = handle;
export const POST = handle;
