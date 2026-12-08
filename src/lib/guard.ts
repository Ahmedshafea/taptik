import { headers } from 'next/headers';
import { clientIp } from './security';
import { hit, RATE_MESSAGE_AR, type LimitOptions } from './rate-limit';

export type GuardResult = { ok: true } | { ok: false; message: string };

/**
 * Throttles a public server action by client IP (optionally plus a second key
 * such as the merchant). Returns the Arabic message to show when it is too much.
 */
export async function limitPublic(bucket: string, options: LimitOptions, extraKey?: string): Promise<GuardResult> {
  const ip = clientIp(await headers());
  const key = extraKey ? `${ip}|${extraKey}` : ip;
  const result = await hit(bucket, key, options);
  return result.ok ? { ok: true } : { ok: false, message: RATE_MESSAGE_AR };
}
