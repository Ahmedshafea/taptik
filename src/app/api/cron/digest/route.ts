import { cronAllowed } from '@/lib/cron-auth';
import { runDigestForAll } from '@/lib/digest';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Runs yesterday's digest for every merchant. Called by:
 *   - `npm run digest` on the owner's machine,
 *   - Vercel Cron after a deploy (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
 * Without CRON_SECRET only a request addressed to localhost is accepted.
 */
function allowed(request: Request): boolean {
  return cronAllowed(request);
}

async function handle(request: Request) {
  if (!allowed(request)) return Response.json({ error: 'forbidden' }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const day = params.get('day') ?? undefined;
  const results = await runDigestForAll({
    dayKey: day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined,
    force: params.get('force') === '1',
  });
  return Response.json({ ok: true, results });
}

export const GET = handle;
export const POST = handle;
