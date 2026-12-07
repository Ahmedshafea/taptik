/**
 * Small helpers for values that arrive from the browser and end up in a
 * redirect or in HTML. Nothing here trusts the input.
 */

const UNSAFE_NEXT = /[\\"'<>\s\x00-\x1f\x7f]/;

/**
 * A post-login `next` target: an internal path only. Rejects protocol-relative
 * URLs ("//host"), backslashes, quotes, angle brackets, whitespace and control
 * characters, so the value is safe in a Location header and in markup.
 */
export function safeNextPath(value: string | null | undefined, fallback: string): string {
  const raw = (value ?? '').trim();
  if (!raw) return fallback;
  if (!raw.startsWith('/')) return fallback;
  if (raw.startsWith('//')) return fallback;
  if (UNSAFE_NEXT.test(raw)) return fallback;
  return raw;
}

/** Only the last three digits of a phone number are ever shown on a public page. */
export function maskPhone(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 3) return '•••';
  return `•••••${digits.slice(-3)}`;
}

/**
 * Client IP for rate limiting. Forwarding headers can be typed by anyone, so
 * they are only read where a proxy in front of the app sets them itself:
 * on Vercel (which overwrites X-Forwarded-For and X-Real-IP on every request),
 * or when TRUST_PROXY=1 says a reverse proxy does the same. Anywhere else the
 * headers are ignored and every caller shares one bucket.
 */
export function clientIp(headers: Headers): string {
  const behindTrustedProxy = process.env.VERCEL === '1' || process.env.TRUST_PROXY === '1';
  if (!behindTrustedProxy) return 'direct';
  const real = headers.get('x-real-ip') ?? headers.get('x-vercel-forwarded-for') ?? headers.get('x-forwarded-for');
  if (real) return real.split(',')[0]!.trim();
  return 'unknown';
}
