import { cronAllowed } from '@/lib/cron-auth';
import { runRenewals } from '@/lib/billing/renewals';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Same access rule as the digest route: CRON_SECRET bearer, or localhost when no secret is set. */
function allowed(request: Request): boolean {
  return cronAllowed(request);
}

async function handle(request: Request) {
  if (!allowed(request)) return Response.json({ error: 'forbidden' }, { status: 403 });
  return Response.json({ ok: true, results: await runRenewals() });
}
export const GET = handle;
export const POST = handle;
