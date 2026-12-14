import { one, run } from './db';

/**
 * Rate limiting for the public entry points, kept in Postgres so every server
 * instance (and every cold start on Vercel) sees the same counts. Each check is
 * one atomic upsert. Counts are per key (IP, IP+email, IP+shop...).
 *
 * If the database can't be reached:
 * - sign-in, password reset, sign-up and anything that sends email are refused
 *   for a minute (fail closed), so an outage is never a window for guessing
 *   passwords or flooding mail;
 * - everything else (orders, waiter calls, QR, icons...) is counted in this
 *   server's memory with the same limits, instead of being let through.
 */

/** Buckets that refuse when the counts can't be read. */
const FAIL_CLOSED = new Set(['login-account', 'login-ip', 'login-2fa', 'reset', 'signup', 'invite', 'booking-email', 'booking-email-shop', 'booking-email-all']);
const OUTAGE_RETRY_S = 60;

type MemoryRow = { windowStart: number; windowCount: number; dayStart: number; dayCount: number; failures: number; failureStart: number; blockedUntil: number };
const MEMORY_MAX_KEYS = 5000;
const memoryStore = globalThis as typeof globalThis & { __rateLimitMemory?: Map<string, MemoryRow> };

function memoryRow(id: string, now: number): MemoryRow {
  const map = (memoryStore.__rateLimitMemory ??= new Map());
  let row = map.get(id);
  if (!row) {
    if (map.size >= MEMORY_MAX_KEYS) map.delete(map.keys().next().value as string); // oldest first
    row = { windowStart: now, windowCount: 0, dayStart: now, dayCount: 0, failures: 0, failureStart: now, blockedUntil: 0 };
    map.set(id, row);
  }
  return row;
}

/** The same counting as the database, in this server's memory, while the database is down. */
function memoryHit(id: string, options: LimitOptions, now: number): LimitResult {
  const row = memoryRow(id, now);
  if (now - row.windowStart >= options.windowMs) {
    row.windowStart = now;
    row.windowCount = 0;
  }
  if (now - row.dayStart >= DAY_MS) {
    row.dayStart = now;
    row.dayCount = 0;
  }
  row.windowCount += 1;
  row.dayCount += 1;
  if (row.blockedUntil > now) return { ok: false, retryAfter: seconds(row.blockedUntil - now) };
  if (row.windowCount > options.max) return { ok: false, retryAfter: seconds(row.windowStart + options.windowMs - now) };
  if (options.dayMax && row.dayCount > options.dayMax) return { ok: false, retryAfter: seconds(row.dayStart + DAY_MS - now) };
  return { ok: true };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export type LimitOptions = {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Allowed hits per window. */
  max: number;
  /** Optional cap per rolling 24h from the first hit. */
  dayMax?: number;
};

export type LimitResult = { ok: true } | { ok: false; retryAfter: number };

type Row = { window_start: number; window_count: number; day_start: number; day_count: number; blocked_until: number };

function seconds(ms: number) {
  return Math.max(1, Math.ceil(ms / 1000));
}

/** Now and then, drop counters nobody has touched for two days. */
function sweep(now: number) {
  if (Math.random() > 0.01) return;
  void run('delete from rate_limits where updated_at < ? and blocked_until < ?', [now - 2 * DAY_MS, now]).catch(() => undefined);
}

/** Counts one hit and says whether it is allowed. */
export async function hit(bucket: string, key: string, options: LimitOptions): Promise<LimitResult> {
  const now = Date.now();
  let row: Row | null;
  try {
    row = await one<Row>(
      `insert into rate_limits as r (key, window_start, window_count, day_start, day_count, failure_start, updated_at)
       values (?, ?, 1, ?, 1, ?, ?)
       on conflict (key) do update set
         window_count = case when ? - r.window_start >= ? then 1 else r.window_count + 1 end,
         window_start = case when ? - r.window_start >= ? then ? else r.window_start end,
         day_count    = case when ? - r.day_start >= ? then 1 else r.day_count + 1 end,
         day_start    = case when ? - r.day_start >= ? then ? else r.day_start end,
         updated_at   = ?
       returning window_start, window_count, day_start, day_count, blocked_until`,
      [
        `${bucket}:${key}`, now, now, now, now,
        now, options.windowMs,
        now, options.windowMs, now,
        now, DAY_MS,
        now, DAY_MS, now,
        now,
      ]
    );
  } catch (error) {
    console.error('rate limit unavailable', bucket, (error as Error).message);
    if (FAIL_CLOSED.has(bucket)) return { ok: false, retryAfter: OUTAGE_RETRY_S };
    return memoryHit(`${bucket}:${key}`, options, now);
  }
  sweep(now);
  if (!row) return { ok: true };
  if (row.blocked_until > now) return { ok: false, retryAfter: seconds(row.blocked_until - now) };
  if (row.window_count > options.max) return { ok: false, retryAfter: seconds(row.window_start + options.windowMs - now) };
  if (options.dayMax && row.day_count > options.dayMax) return { ok: false, retryAfter: seconds(row.day_start + DAY_MS - now) };
  return { ok: true };
}

/** Seconds left while the key is serving a temporary block (checked before doing work). */
export async function blockedFor(bucket: string, key: string): Promise<number> {
  try {
    const row = await one<{ blocked_until: number }>('select blocked_until from rate_limits where key = ?', [`${bucket}:${key}`]);
    const left = (row?.blocked_until ?? 0) - Date.now();
    return left > 0 ? Math.ceil(left / 1000) : 0;
  } catch (error) {
    console.error('rate limit unavailable', bucket, (error as Error).message);
    // a block recorded in memory during an outage still holds; a sign-in bucket refuses
    const left = (memoryStore.__rateLimitMemory?.get(`${bucket}:${key}`)?.blockedUntil ?? 0) - Date.now();
    if (left > 0) return Math.ceil(left / 1000);
    return FAIL_CLOSED.has(bucket) ? OUTAGE_RETRY_S : 0;
  }
}

/**
 * Records a failed attempt. After `threshold` failures inside `spanMs` the key
 * is blocked for `blockMs`, and every failure returns a growing delay.
 */
export async function registerFailure(
  bucket: string,
  key: string,
  options: { threshold: number; spanMs: number; blockMs: number }
): Promise<{ delayMs: number; blocked: boolean }> {
  const now = Date.now();
  try {
    // counting and blocking happen in the same statement, so parallel failures can't slip past the threshold
    const row = await one<{ failures: number; blocked_until: number }>(
      `insert into rate_limits as r (key, window_start, day_start, failures, failure_start, updated_at)
       values (?, ?, ?, 1, ?, ?)
       on conflict (key) do update set
         failures      = case when ? - r.failure_start >= ? then 1 else r.failures + 1 end,
         failure_start = case when ? - r.failure_start >= ? then ? else r.failure_start end,
         updated_at    = ?
       returning failures, blocked_until`,
      [`${bucket}:${key}`, now, now, now, now, now, options.spanMs, now, options.spanMs, now, now]
    );
    const failures = row?.failures ?? 1;
    if (failures >= options.threshold) {
      await run('update rate_limits set blocked_until = ?, failures = 0, failure_start = ?, updated_at = ? where key = ?', [
        now + options.blockMs,
        now,
        now,
        `${bucket}:${key}`,
      ]);
      return { delayMs: 0, blocked: true };
    }
    return { delayMs: Math.min(1500, 150 * 2 ** (failures - 1)), blocked: false };
  } catch (error) {
    console.error('rate limit unavailable', bucket, (error as Error).message);
    // count the failure in memory, so repeated wrong passwords still lead to a block
    const row = memoryRow(`${bucket}:${key}`, now);
    if (now - row.failureStart >= options.spanMs) {
      row.failureStart = now;
      row.failures = 0;
    }
    row.failures += 1;
    if (row.failures >= options.threshold) {
      row.blockedUntil = now + options.blockMs;
      row.failures = 0;
      row.failureStart = now;
      return { delayMs: 0, blocked: true };
    }
    return { delayMs: Math.min(1500, 150 * 2 ** (row.failures - 1)), blocked: false };
  }
}

export async function clearFailures(bucket: string, key: string): Promise<void> {
  await run('update rate_limits set failures = 0, failure_start = ?, updated_at = ? where key = ?', [
    Date.now(),
    Date.now(),
    `${bucket}:${key}`,
  ]).catch((error) => console.warn('[rate-limit] could not record', (error as Error).message));
}

/** Arabic reply for a throttled public request. */
export const RATE_MESSAGE_AR = 'محاولات كتير في وقت قصير. استنى شوية وحاول تاني.';

/** Lifts a block early (a support admin unlocking an account that was guessed at by mistake). */
export async function releaseBlock(bucket: string, key: string): Promise<boolean> {
  const row = await one<{ key: string }>(
    'update rate_limits set blocked_until = 0, failures = 0, failure_start = ?, updated_at = ? where key = ? and blocked_until > ? returning key',
    [Date.now(), Date.now(), `${bucket}:${key}`, Date.now()]
  );
  memoryStore.__rateLimitMemory?.delete(`${bucket}:${key}`);
  return Boolean(row);
}
