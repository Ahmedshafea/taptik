import { cronAllowed } from '@/lib/cron-auth';
import { runDigestForAll } from '@/lib/digest';
import { runWinbackForAll } from '@/lib/wallet/messages';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The digest at the hour each shop chose (settings → emails). vercel.json calls
 * this 24 times a day, once per hour (one path per hour, /0 … /23, so every
 * cron entry is its own job; the slot itself is not used): a free Vercel plan runs each cron entry once
 * a day, within its hour. Each run sends yesterday's digest to the shops whose hour
 * has come and that have not had it yet.
 */
async function handle(request: Request) {
  if (!cronAllowed(request)) return Response.json({ error: 'forbidden' }, { status: 403 });
  const results = await runDigestForAll({ scheduled: true });
  // the same hourly runs send the «we miss you» wallet message, from 11 o'clock shop time
  const winback = await runWinbackForAll();
  return Response.json({ ok: true, results, winback });
}

export const GET = handle;
export const POST = handle;
