import { cronAllowed } from '@/lib/cron-auth';
import { expirePointsForAll } from '@/lib/points-expiry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Once a day: takes off loyalty balances that expired (programs that set months). */
async function handle(request: Request) {
  if (!cronAllowed(request)) return Response.json({ error: 'forbidden' }, { status: 403 });
  const expired = await expirePointsForAll();
  return Response.json({ ok: true, expired });
}

export const GET = handle;
export const POST = handle;
