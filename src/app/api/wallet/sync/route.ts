import { requireRole } from '@/lib/auth';
import { cronAllowed, sameSecret } from '@/lib/cron-auth';
import { drainWalletQueue } from '@/lib/wallet/sync';
import { drainMessageDeliveries } from '@/lib/wallet/messages';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Drain the retry queue. Allowed for a signed-in owner/manager, for the same
 * callers as the other scheduled routes (CRON_SECRET, see cron-auth.ts), or for
 * a script that sends WALLET_CRON_SECRET (npm run wallet:sync).
 */
export async function POST(request: Request) {
  const secret = process.env.WALLET_CRON_SECRET;
  const sent = request.headers.get('x-cron-secret');
  const scheduled = (secret && sameSecret(sent, secret)) || cronAllowed(request);
  if (!scheduled) await requireRole(['owner', 'manager']);
  const result = await drainWalletQueue(25);
  const messages = await drainMessageDeliveries(25);
  return Response.json({ ...result, messages });
}
