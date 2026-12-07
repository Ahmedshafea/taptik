import { runRenewals } from '@/lib/billing/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Same access rule as the digest route: CRON_SECRET bearer, or localhost when no secret is set. */
function allowed(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const bearer = request.headers.get('authorization');
  const header = request.headers.get('x-cron-secret');
  if (secret) return bearer === `Bearer ${secret}` || header === secret;
  const host = (request.headers.get('host') ?? '').split(':')[0];
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

async function handle(request: Request) {
  if (!allowed(request)) return Response.json({ error: 'forbidden' }, { status: 403 });
  return Response.json({ ok: true, results: await runRenewals() });
}
export const GET = handle;
export const POST = handle;
