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
 * on Cloudflare Workers (CF-Connecting-IP, set by Cloudflare on every request and
 * not passed through from the client), on Vercel (which overwrites X-Forwarded-For
 * and X-Real-IP on every request), or when TRUST_PROXY=1 says a reverse proxy does
 * the same. Anywhere else the headers are ignored and every caller shares one bucket.
 */
export function clientIp(headers: Headers): string {
  if (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers') {
    const cf = headers.get('cf-connecting-ip');
    if (cf) return cf.trim();
  }
  const behindTrustedProxy = process.env.VERCEL === '1' || process.env.TRUST_PROXY === '1';
  if (!behindTrustedProxy) return 'direct';
  const real = headers.get('x-vercel-forwarded-for') ?? headers.get('x-real-ip') ?? headers.get('x-forwarded-for');
  if (real) return real.split(',')[0]!.trim();
  return 'unknown';
}

/**
 * A guest's email, checked the way the phone is: shape, length and no control
 * characters, because the address ends up in a mail header. Lower-cased so the
 * same person cannot be counted twice, and a second address cannot be spelled
 * out of the first.
 */
const EMAIL_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function normalizeEmail(value: string | null | undefined): string {
  return String(value ?? '').trim().toLowerCase().slice(0, 254);
}

export function isValidEmail(value: string | null | undefined): boolean {
  const email = normalizeEmail(value);
  if (!email || email.length > 254) return false;
  if (/[\r\n\u0000-\u001f\u007f]/.test(email)) return false;
  if (email.includes('..')) return false;
  return EMAIL_RE.test(email);
}
