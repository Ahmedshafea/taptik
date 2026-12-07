import { requireRole } from '@/lib/auth';
import { sameSecret } from '@/lib/cron-auth';
import { drainWalletQueue } from '@/lib/wallet/sync';
import { drainMessageDeliveries } from '@/lib/wallet/messages';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Drain the retry queue. Allowed for a signed-in owner/manager, or for a script
 * that sends the WALLET_CRON_SECRET header (npm run wallet:sync, or a cron job).
 */
export async function POST(request: Request) {
  const secret = process.env.WALLET_CRON_SECRET;
  const sent = request.headers.get('x-cron-secret');
  if (!(secret && sameSecret(sent, secret))) await requireRole(['owner', 'manager']);
  const result = await drainWalletQueue(25);
  const messages = await drainMessageDeliveries(25);
  return Response.json({ ...result, messages });
}
