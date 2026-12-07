/**
 * In-process rate limiting for the public entry points. The app runs as one
 * Node process on one machine with a local SQLite file, so a Map is enough and
 * needs no extra service. Counts are per key (IP, IP+email, merchant...).
 */

type Entry = {
  windowStart: number;
  windowCount: number;
  dayStart: number;
  dayCount: number;
  blockedUntil: number;
  failures: number;
  failureStart: number;
};

const store = new Map<string, Entry>();
const MAX_KEYS = 5000;

export type LimitOptions = {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Allowed hits per window. */
  max: number;
  /** Optional cap per calendar day (rolling 24h from first hit). */
  dayMax?: number;
};

export type LimitResult = { ok: true } | { ok: false; retryAfter: number };

function fresh(now: number): Entry {
  return { windowStart: now, windowCount: 0, dayStart: now, dayCount: 0, blockedUntil: 0, failures: 0, failureStart: now };
}

function entryFor(key: string, now: number): Entry {
  let entry = store.get(key);
  if (!entry) {
    if (store.size >= MAX_KEYS) {
      // Drop the oldest tenth. Never wipe everything: that would lift every
      // active lockout for anyone able to send 5,000 distinct keys.
      let drop = Math.ceil(MAX_KEYS / 10);
      for (const [oldKey, oldEntry] of store) {
        if (drop <= 0) break;
        if (oldEntry.blockedUntil > now) continue;
        store.delete(oldKey);
        drop -= 1;
      }
    }
    entry = fresh(now);
    store.set(key, entry);
  }
  if (now - entry.dayStart >= 24 * 60 * 60 * 1000) {
    entry.dayStart = now;
    entry.dayCount = 0;
  }
  if (now - entry.windowStart >= 0 && entry.windowStart > now) entry.windowStart = now;
  return entry;
}

/** Counts one hit and says whether it is allowed. */
export function hit(bucket: string, key: string, options: LimitOptions): LimitResult {
  const now = Date.now();
  const entry = entryFor(`${bucket}:${key}`, now);

  if (entry.blockedUntil > now) {
    return { ok: false, retryAfter: Math.ceil((entry.blockedUntil - now) / 1000) };
  }

  const windowMs = options.windowMs;
  if (now - entry.windowStart >= windowMs) {
    entry.windowStart = now;
    entry.windowCount = 0;
  }
  entry.windowCount += 1;
  entry.dayCount += 1;

  if (entry.windowCount > options.max) {
    return { ok: false, retryAfter: Math.ceil((entry.windowStart + windowMs - now) / 1000) };
  }
  if (options.dayMax && entry.dayCount > options.dayMax) {
    return { ok: false, retryAfter: Math.ceil((entry.dayStart + 24 * 60 * 60 * 1000 - now) / 1000) };
  }
  return { ok: true };
}

/** True while the key is serving a temporary block (checked before doing work). */
export function blockedFor(bucket: string, key: string): number {
  const entry = store.get(`${bucket}:${key}`);
  if (!entry) return 0;
  const left = entry.blockedUntil - Date.now();
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

/**
 * Records a failed attempt. After `threshold` failures inside `spanMs` the key
 * is blocked for `blockMs`, and every failure returns a growing delay.
 */
export function registerFailure(
  bucket: string,
  key: string,
  options: { threshold: number; spanMs: number; blockMs: number }
): { delayMs: number; blocked: boolean } {
  const now = Date.now();
  const entry = entryFor(`${bucket}:${key}`, now);
  if (now - entry.failureStart >= options.spanMs) {
    entry.failureStart = now;
    entry.failures = 0;
  }
  entry.failures += 1;
  if (entry.failures >= options.threshold) {
    entry.blockedUntil = now + options.blockMs;
    entry.failures = 0;
    entry.failureStart = now;
    return { delayMs: 0, blocked: true };
  }
  return { delayMs: Math.min(1500, 150 * 2 ** (entry.failures - 1)), blocked: false };
}

export function clearFailures(bucket: string, key: string): void {
  const entry = store.get(`${bucket}:${key}`);
  if (!entry) return;
  entry.failures = 0;
  entry.failureStart = Date.now();
}

/** Arabic reply for a throttled public request. */
export const RATE_MESSAGE_AR = 'محاولات كتير في وقت قصير. استنى شوية وحاول تاني.';
