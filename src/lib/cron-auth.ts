import { timingSafeEqual } from 'node:crypto';

export function sameSecret(given: string | null, secret: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Access rule for the scheduled routes (digest, billing).
 * With CRON_SECRET set: the bearer token or x-cron-secret must match it.
 * Without it: allowed only on a local dev or `next start` run on this machine
 * (NODE_ENV not production, or no Vercel), never on a public deployment,
 * because the Host header is chosen by the caller and proves nothing.
 */
export function cronAllowed(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const bearer = request.headers.get('authorization');
    const token = bearer?.startsWith('Bearer ') ? bearer.slice(7) : null;
    return sameSecret(token, secret) || sameSecret(request.headers.get('x-cron-secret'), secret);
  }
  if (process.env.VERCEL === '1') return false;
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_CRON !== '1') return false;
  const host = (request.headers.get('host') ?? '').split(':')[0];
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}
