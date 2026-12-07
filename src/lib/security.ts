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

/** Client IP for rate limiting. Behind a proxy the first X-Forwarded-For entry wins. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return headers.get('x-real-ip') ?? 'local';
}
